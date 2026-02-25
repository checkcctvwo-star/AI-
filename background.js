/* ============================================
   AI 语法老师 — Background Service Worker
   消息路由 · AI API 代理 · Side Panel 管理
   静默捕获 · 后台队列
   ============================================ */

// 让 Chrome 原生处理 Alt+G 的切换行为（开/关）
// openPanelOnActionClick: true → 点击图标 / 按下快捷键时自动 toggle 侧边栏
chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => { });

// 首次安装 → 打开引导页
chrome.runtime.onInstalled.addListener(({ reason }) => {
  if (reason === 'install') {
    chrome.tabs.create({ url: chrome.runtime.getURL('welcome.html') });
  }
});

// ====== 新增：静默捕获快捷键 Alt+Shift+G ======
chrome.commands.onCommand.addListener(async (command) => {
  if (command !== 'capture-silent') return;

  // 获取当前活跃 tab
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab || !tab.url || !tab.url.includes('youtube.com')) return;

  try {
    // 发送静默捕获指令给 content script
    await chrome.tabs.sendMessage(tab.id, { type: 'capture-subtitle-silent' });
  } catch (e) {
    console.log('[AI老师] 静默捕获失败:', e.message);
  }
});

// 监听来自 content script 和 side panel 的消息
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  switch (message.type) {
    case 'subtitle-captured':
      // 转发字幕给 side panel（普通模式）
      broadcastToSidePanel(message);
      break;

    case 'subtitle-captured-silent': {
      // 静默捕获：存入队列，不打开侧边栏，由 content script 弹 toast
      const { data } = message;

      if (!data.hasSubtitle) {
        // ── 无字幕 → 只发失败 toast，不入队列 ──
        if (sender.tab) {
          chrome.tabs.sendMessage(sender.tab.id, {
            type: 'show-toast',
            success: false,
            subtitle: ''
          });
        }
      } else {
        // ── 有字幕 → 入队列 + 成功 toast + 推送侧边栏 ──
        const queuedAt = Date.now();
        chrome.storage.local.get({ silentQueue: [] }, (items) => {
          const queue = items.silentQueue;
          queue.unshift({ ...data, queuedAt });
          if (queue.length > 20) queue.length = 20;
          chrome.storage.local.set({ silentQueue: queue });
        });

        // 通知 content script 显示成功 toast
        if (sender.tab) {
          chrome.tabs.sendMessage(sender.tab.id, {
            type: 'show-toast',
            success: true,
            subtitle: data.subtitle,
            timestamp: data.timestamp || ''
          });
        }

        // 同时尝试实时推送给已开启的侧边栏
        chrome.runtime.sendMessage({
          type: 'subtitle-captured',
          data: data
        }).then(() => {
          // 推送成功 → 移出队列避免重复
          chrome.storage.local.get({ silentQueue: [] }, (items) => {
            const q = items.silentQueue.filter(i => i.queuedAt !== queuedAt);
            chrome.storage.local.set({ silentQueue: q });
          });
        }).catch(() => { /* 侧边栏未开，保留队列，下次 drain */ });
      }
      break;
    }

    case 'ai-request':
      handleAIRequest(message, sendResponse);
      return true;

    case 'tts-api-request':
      handleTTSRequest(message, sendResponse);
      return true;

    case 'pause-video':
      if (message.tabId) {
        chrome.tabs.sendMessage(message.tabId, { type: 'pause-video' });
      }
      break;

    case 'open-sidepanel':
      if (sender.tab) {
        chrome.sidePanel.open({ tabId: sender.tab.id });
      }
      break;

    case 'get-tab-id':
      sendResponse({ tabId: sender.tab ? sender.tab.id : null });
      return false;
  }
});

function broadcastToSidePanel(data) {
  chrome.runtime.sendMessage(data).catch(() => { });
}

// 处理 AI API 请求
async function handleAIRequest(message, sendResponse) {
  const { endpoint, apiKey, model, messages, stream } = message;

  try {
    const url = endpoint.replace(/\/+$/, '') + '/v1/chat/completions';
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`
      },
      body: JSON.stringify({
        model: model,
        messages: messages,
        stream: stream !== false,
        temperature: 0.7,
        max_tokens: 2048
      })
    });

    if (!response.ok) {
      const errorText = await response.text();
      sendResponse({ error: `API 错误 (${response.status}): ${errorText}` });
      return;
    }

    if (stream !== false) {
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let fullText = '';
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';

        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed || trimmed === 'data: [DONE]') continue;
          if (!trimmed.startsWith('data: ')) continue;

          try {
            const json = JSON.parse(trimmed.slice(6));
            const content = json.choices?.[0]?.delta?.content || '';
            if (content) fullText += content;
          } catch (e) { }
        }
      }

      sendResponse({ text: fullText });
    } else {
      const data = await response.json();
      const text = data.choices?.[0]?.message?.content || '';
      sendResponse({ text });
    }
  } catch (err) {
    sendResponse({ error: `网络错误: ${err.message}` });
  }
}

// 处理 TTS API 请求
async function handleTTSRequest(message, sendResponse) {
  const { endpoint, apiKey, text, voice, model } = message;

  try {
    const url = endpoint.replace(/\/+$/, '') + '/v1/audio/speech';
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`
      },
      body: JSON.stringify({
        model: model || 'tts-1',
        input: text,
        voice: voice || 'alloy',
        response_format: 'mp3'
      })
    });

    if (!response.ok) {
      sendResponse({ error: `TTS API 错误 (${response.status})` });
      return;
    }

    const arrayBuffer = await response.arrayBuffer();
    const bytes = new Uint8Array(arrayBuffer);
    let binary = '';
    for (let i = 0; i < bytes.length; i++) {
      binary += String.fromCharCode(bytes[i]);
    }
    const base64 = btoa(binary);
    sendResponse({ audio: base64 });
  } catch (err) {
    sendResponse({ error: `TTS 网络错误: ${err.message}` });
  }
}

console.log('[AI语法老师] Service worker 已启动');
