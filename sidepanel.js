/* ============================================
   AI 语法老师 — Side Panel v3
   分级菜单 · 详情视图 · 注释高亮
   ============================================ */

(function () {
    'use strict';

    // 记录面板打开时间戳（防止 toggle 竞争：刚打开就被关闭）
    const PANEL_OPEN_TIME = Date.now();

    // ====== 状态 ======
    const state = {
        conversationHistory: [],
        currentSubtitle: '',
        isProcessing: false,
        currentAbort: null,
        tabId: null,
        progressMode: 'streaming',
        // 任务卡片数组 [{data, fullAnswer, highlight, cardEl}]
        taskCards: [],
        // 当前详情视图显示的 card index
        activeCardIndex: -1,
        // 当前视频 ID
        videoId: null,
        // 上一个视频的任务（只保留一个前一视频）
        prevVideo: null  // { videoId, videoTitle, tasks: [] }
    };

    // ====== DOM ======
    const $ = (sel) => document.querySelector(sel);
    const listView = $('#listView');
    const detailView = $('#detailView');
    const dvSentenceText = $('#dvSentenceText');
    const dvMeta = $('#dvMeta');
    const dvContent = $('#dvContent');
    const dvLoading = $('#dvLoading');
    const dvAnswer = $('#dvAnswer');
    const dvPeek = $('#dvPeek');
    const backBtn = $('#backBtn');
    const chatInput = $('#chatInput');
    const sendBtn = $('#sendBtn');
    const clearBtn = $('#clearBtn');
    const settingsBtn = $('#settingsBtn');
    const ttsToggleBtn = $('#ttsToggleBtn');
    const dvTtsBtn = $('#dvTtsBtn');

    // ====== 初始化 ======
    function init() {
        TTS.init(onTTSStateChange);

        backBtn.addEventListener('click', exitDetailView);
        sendBtn.addEventListener('click', handleSend);
        chatInput.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleSend(); }
        });
        clearBtn.addEventListener('click', handleClear);
        settingsBtn.addEventListener('click', () => chrome.runtime.openOptionsPage());
        ttsToggleBtn.addEventListener('click', () => TTS.toggle());

        // 详情视图手动 TTS
        dvTtsBtn.addEventListener('click', () => {
            if (TTS.getState() !== 'idle') {
                TTS.stop();
                return;
            }
            const taskObj = state.taskCards[state.activeCardIndex];
            if (taskObj && taskObj.fullAnswer) {
                TTS.speak(taskObj.fullAnswer);
            }
        });

        chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
            if (message.type === 'subtitle-captured') handleSubtitleCaptured(message.data);
            // 设置页实时推送颜色/主题变化
            if (message.type === 'anno-theme-changed') {
                if (message.colors) applyAnnoTheme(message.colors);
                if (message.uiTheme) applyUITheme(message.uiTheme);
            }
            // Edge 兼容：background 通知侧边栏自行关闭
            if (message.type === 'close-sidepanel') {
                window.close();
            }
            // Ping 探测：告诉 background 侧边栏活着
            if (message.type === 'sidepanel-ping') {
                const justOpened = (Date.now() - PANEL_OPEN_TIME) < 1500;
                sendResponse({ pong: true, justOpened });
                return;
            }
        });

        // 查询当前 tab 并提取 video ID，然后恢复历史
        chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
            if (tabs[0]) {
                state.tabId = tabs[0].id;
                state.videoId = extractVideoId(tabs[0].url);
            }
            // 恢复会话历史（必须在 videoId 确定后）
            restoreTaskHistory();
        });

        chrome.storage.sync.get(
            {
                progressMode: 'streaming', readPreset: 'standard', readFontSize: 15, readLineHeight: 1.62,
                uiTheme: 'system', annoTheme: 'default'
            },
            (items) => {
                state.progressMode = items.progressMode;
                applyReadingVars(items.readPreset, items.readFontSize, items.readLineHeight);
                applyUITheme(items.uiTheme);
                applyAnnoTheme(ANNO_THEMES[items.annoTheme] || ANNO_THEMES.default);
                drainSilentQueue();
            });

        // 侧边栏关闭时保存历史
        window.addEventListener('beforeunload', () => {
            saveTaskHistory();
        });
    }

    // 批注颜色主题数据
    const ANNO_THEMES = {
        default: { yellow: '#f59e0b', blue: '#3b82f6', green: '#22c55e', red: '#ef4444', purple: '#a855f7' },
        pastel: { yellow: '#f6c90e', blue: '#60a5fa', green: '#4ade80', red: '#f87171', purple: '#c084fc' },
        vivid: { yellow: '#b45309', blue: '#1d4ed8', green: '#15803d', red: '#b91c1c', purple: '#6d28d9' },
        darkopt: { yellow: '#fbbf24', blue: '#93c5fd', green: '#86efac', red: '#fca5a5', purple: '#d8b4fe' },
        mono: { yellow: '#6b7280', blue: '#6b7280', green: '#6b7280', red: '#6b7280', purple: '#6b7280' }
    };

    // 注入批注颜色 CSS 变量
    function applyAnnoTheme(colors) {
        const root = document.documentElement;
        root.style.setProperty('--anno-yellow', colors.yellow);
        root.style.setProperty('--anno-blue', colors.blue);
        root.style.setProperty('--anno-green', colors.green);
        root.style.setProperty('--anno-red', colors.red);
        root.style.setProperty('--anno-purple', colors.purple);
    }

    // 应用 UI 主题（light / dark / system）
    function applyUITheme(mode) {
        const root = document.documentElement;
        root.setAttribute('data-ui-theme', mode);
        if (mode === 'system') {
            const mq = window.matchMedia('(prefers-color-scheme: dark)');
            root.dataset.theme = mq.matches ? 'dark' : 'light';
            mq.addEventListener('change', (e) => {
                if (document.documentElement.getAttribute('data-ui-theme') === 'system') {
                    root.dataset.theme = e.matches ? 'dark' : 'light';
                }
            });
        } else {
            root.dataset.theme = mode;
        }
    }

    // 将阅读预设注入为 CSS 自定义属性
    function applyReadingVars(preset, fontSize, lineHeight) {
        const PRESETS = {
            compact: { fontSize: 13, lineHeight: 1.52, sectionGap: '7px', paraGap: '4px' },
            standard: { fontSize: 15, lineHeight: 1.62, sectionGap: '10px', paraGap: '5px' },
            comfort: { fontSize: 16, lineHeight: 1.70, sectionGap: '12px', paraGap: '6px' },
            large: { fontSize: 18, lineHeight: 1.75, sectionGap: '14px', paraGap: '7px' }
        };
        const p = PRESETS[preset] || PRESETS.standard;
        const fs = (preset === 'custom' ? fontSize : p.fontSize) + 'px';
        const lh = (preset === 'custom' ? lineHeight : p.lineHeight);
        const sg = (preset === 'custom' ? '10px' : p.sectionGap);
        const pg = (preset === 'custom' ? '5px' : p.paraGap);
        const root = document.documentElement;
        root.style.setProperty('--read-font-size', fs);
        root.style.setProperty('--read-line-height', lh);
        root.style.setProperty('--read-section-gap', sg);
        root.style.setProperty('--read-para-gap', pg);
    }

    // ====== Video ID 提取 ======
    function extractVideoId(url) {
        if (!url) return null;
        try {
            const u = new URL(url);
            return u.searchParams.get('v') || null;
        } catch { return null; }
    }

    // ====== 任务历史持久化 ======
    function saveTaskHistory() {
        if (!state.videoId) return;

        // 序列化当前视频的卡片（排除 DOM 引用）
        const currentTasks = state.taskCards
            .filter(t => t.fullAnswer !== null)  // 只保存已完成的
            .map(t => ({
                data: t.data,
                fullAnswer: t.fullAnswer,
                highlight: t.highlight
            }));

        const currentVideo = {
            videoId: state.videoId,
            videoTitle: currentTasks[0]?.data?.videoTitle || '',
            tasks: currentTasks,
            conversationHistory: state.conversationHistory
        };

        const storageData = {
            currentVideo: currentVideo,
            prevVideo: state.prevVideo || null
        };

        chrome.storage.session.set({ taskHistory: storageData });
    }

    function restoreTaskHistory() {
        chrome.storage.session.get({ taskHistory: null }, (items) => {
            if (!items.taskHistory) return;

            const { currentVideo, prevVideo } = items.taskHistory;

            if (currentVideo && currentVideo.videoId === state.videoId) {
                // 同一个视频 → 恢复任务
                state.prevVideo = prevVideo || null;
                restoreVideoTasks(currentVideo);
            } else if (currentVideo && currentVideo.videoId !== state.videoId) {
                // 切换了视频 → 旧的 currentVideo 变成 prevVideo
                if (currentVideo.tasks && currentVideo.tasks.length > 0) {
                    state.prevVideo = currentVideo;
                } else {
                    state.prevVideo = prevVideo || null;
                }
                // 渲染上一个视频的分组
                renderPrevVideoGroup();
            } else {
                state.prevVideo = prevVideo || null;
                renderPrevVideoGroup();
            }
        });
    }

    function restoreVideoTasks(videoData) {
        if (!videoData.tasks || videoData.tasks.length === 0) {
            renderPrevVideoGroup();
            return;
        }

        const welcomeCard = $('#welcomeCard');
        if (welcomeCard) welcomeCard.style.display = 'none';

        // 恢复对话历史
        if (videoData.conversationHistory) {
            state.conversationHistory = videoData.conversationHistory;
        }

        // 从旧到新恢复（先插入最旧的，最新的置顶）
        const tasks = [...videoData.tasks].reverse();
        for (const saved of tasks) {
            const taskObj = {
                data: saved.data,
                fullAnswer: saved.fullAnswer,
                highlight: saved.highlight,
                cardEl: null,
                answerEl: null
            };
            state.taskCards.unshift(taskObj);
            const cardEl = createRestoredCard(taskObj);
            taskObj.cardEl = cardEl;
        }

        // 在所有当前视频卡片之后渲染上一个视频的分组
        renderPrevVideoGroup();
    }

    // 渲染上一个视频的分组标题和卡片
    function renderPrevVideoGroup() {
        if (!state.prevVideo || !state.prevVideo.tasks || state.prevVideo.tasks.length === 0) return;

        const prev = state.prevVideo;
        // 插入分组标题
        const groupHeader = document.createElement('div');
        groupHeader.className = 'video-group-header prev-video-group';
        groupHeader.innerHTML = `
            <div class="video-group-label">
                <span class="video-group-icon">🎥</span>
                <span class="video-group-title" title="${escapeHtml(prev.videoTitle)}">上一个视频：${escapeHtml(prev.videoTitle || '未知视频')}</span>
            </div>
        `;
        listView.appendChild(groupHeader);

        // 插入任务卡片（不加入 state.taskCards，仅显示用）
        for (const saved of prev.tasks) {
            const taskObj = {
                data: saved.data,
                fullAnswer: saved.fullAnswer,
                highlight: saved.highlight,
                cardEl: null,
                answerEl: null,
                isPrevVideo: true  // 标记为上一个视频
            };
            const cardEl = createRestoredCard(taskObj);
            taskObj.cardEl = cardEl;
            // 点击上一个视频的卡片也可以进入详情
            // 但不加入 state.taskCards，单独处理
            cardEl.addEventListener('click', () => {
                enterDetailViewForTask(taskObj);
            });
            listView.appendChild(cardEl);
        }
    }

    // 创建已完成的恢复卡片（不触发 AI 分析）
    function createRestoredCard(taskObj) {
        const { data } = taskObj;
        const card = document.createElement('div');
        card.className = 'task-card';

        const timeChip = data.timestamp
            ? `<span class="tc-chip tc-chip-time">⏱ ${escapeHtml(data.timestamp)}</span>` : '';
        const videoChip = data.videoTitle
            ? `<span class="tc-chip tc-chip-video" title="${escapeHtml(data.videoTitle)}">📺 ${escapeHtml(data.videoTitle)}</span>` : '';

        const h = taskObj.highlight;
        const statusHtml = h
            ? `<div class="tc-highlight">${escapeHtml(h)}</div>`
            : `<div class="tc-highlight placeholder">—</div>`;

        card.innerHTML = `
          <div class="tc-body">
            <div class="tc-meta">
              ${timeChip}${videoChip}
              <span class="tc-chip tc-chip-status">✓ 已解析</span>
            </div>
            <div class="tc-subtitle">${escapeHtml(data.subtitle)}</div>
            <div class="tc-status-area">${statusHtml}</div>
          </div>
          <div class="tc-tap-hint">
            <span>点击进入详细解析</span>
            <svg class="tc-tap-arrow" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="9 18 15 12 9 6"/></svg>
          </div>
        `;

        if (!taskObj.isPrevVideo) {
            card.addEventListener('click', () => {
                const idx = state.taskCards.indexOf(taskObj);
                if (idx !== -1) enterDetailView(idx);
            });

            // 置顶插入
            const first = listView.firstChild;
            if (first) listView.insertBefore(card, first);
            else listView.appendChild(card);
        }

        return card;
    }

    // 为上一个视频的卡片进入详情视图
    function enterDetailViewForTask(taskObj) {
        if (!taskObj || !taskObj.fullAnswer) return;
        const { data, fullAnswer } = taskObj;

        dvSentenceText.textContent = data.subtitle;
        dvMeta.innerHTML = '';
        if (data.timestamp) {
            dvMeta.insertAdjacentHTML('beforeend',
                `<span class="tc-chip tc-chip-time">⏱ ${escapeHtml(data.timestamp)}</span>`);
        }
        if (data.videoTitle) {
            dvMeta.insertAdjacentHTML('beforeend',
                `<span class="tc-chip tc-chip-video" title="${escapeHtml(data.videoTitle)}">📺 ${escapeHtml(data.videoTitle)}</span>`);
        }
        dvLoading.style.display = 'none';
        dvAnswer.innerHTML = renderAnnotatedMarkdown(fullAnswer);
        dvPeek.style.display = 'none';
        detailView.scrollTop = 0;
        document.body.classList.add('detail-mode');
        // 不设置 activeCardIndex，因为这不是当前视频的卡片
        state.activeCardIndex = -2; // 特殊值表示“上一视频详情”
    }

    // 从 storage 读取静默捕获队列，依次处理
    function drainSilentQueue() {
        chrome.storage.local.get({ silentQueue: [] }, (items) => {
            const queue = items.silentQueue;
            if (!queue || queue.length === 0) return;

            // 清空队列
            chrome.storage.local.set({ silentQueue: [] });

            const welcomeCard = $('#welcomeCard');
            if (welcomeCard) welcomeCard.style.display = 'none';

            // 最后一条（最旧）先创建，最新的置顶
            [...queue].reverse().forEach((data, i) => {
                handleSubtitleCaptured(data);
            });
        });
    }

    // ====== 字幕捕获 ======
    function handleSubtitleCaptured(data) {
        if (!data.hasSubtitle) {
            showError('未检测到字幕', '请确保 YouTube 视频的字幕（CC）已开启，然后重试。');
            return;
        }

        const welcomeCard = $('#welcomeCard');
        if (welcomeCard) welcomeCard.style.display = 'none';

        state.currentSubtitle = data.subtitle;

        // 创建任务对象
        const taskObj = { data, fullAnswer: null, highlight: null, cardEl: null, answerEl: null };
        state.taskCards.unshift(taskObj);  // 最新置顶

        // 创建列表卡片，生成期间留在列表视图
        const cardEl = createListCard(taskObj, state.taskCards.length - 1);
        taskObj.cardEl = cardEl;

        // 开始 AI 分析
        startAIAnalysis(taskObj);
    }

    // ====== AI 分析 ======
    async function startAIAnalysis(taskObj) {
        if (state.isProcessing && state.currentAbort) state.currentAbort.abort();

        state.isProcessing = true;
        sendBtn.disabled = true;

        const { data } = taskObj;
        const messages = await AIApi.buildMessages(data.subtitle, data.videoTitle, state.conversationHistory);
        state.currentAbort = new AbortController();

        let progressValue = 5;
        let fullResponse = '';

        // 如果当前在这张卡的详情视图，更新 dvAnswer 实时
        const isActive = () => state.activeCardIndex === 0;

        await AIApi.stream(
            messages,
            // onChunk
            (chunk, fullText) => {
                fullResponse = fullText;

                // 列表卡预览更新（纯文本追加，不重渲染 DOM）
                updateListCardProgress(taskObj, fullText, progressValue);
                if (state.progressMode === 'progress-bar') {
                    progressValue = Math.min(95, progressValue + chunk.length * 0.18);
                    updateListCardBar(taskObj, progressValue);
                }

                // 生成期间不更新详情视图（避免每 chunk 重渲染导致闪烁）
            },
            // onDone
            (finalText) => {
                if (finalText !== null) {
                    fullResponse = finalText;
                    taskObj.fullAnswer = finalText;
                    taskObj.highlight = extractHighlight(finalText);

                    // 更新列表卡为完成态
                    finalizeListCard(taskObj);

                    // 更新详情视图
                    if (isActive()) {
                        dvLoading.style.display = 'none';
                        dvAnswer.innerHTML = renderAnnotatedMarkdown(finalText);
                        updatePeekSection();
                    }

                    state.conversationHistory.push(
                        { role: 'user', content: `【需要讲解的句子】\n${data.subtitle}` },
                        { role: 'assistant', content: finalText }
                    );

                    // TTS 改为手动点击，不在此处自动播放
                } else {
                    taskObj.highlight = '—';
                    finalizeListCard(taskObj);
                }

                state.isProcessing = false;
                sendBtn.disabled = false;
                // 保存历史到会话存储
                saveTaskHistory();
            },
            // onError
            (error) => {
                taskObj.cardEl?.remove();
                state.taskCards.shift();
                showError('AI 请求失败', error.message);
                if (isActive()) exitDetailView();
                state.isProcessing = false;
                sendBtn.disabled = false;
            },
            state.currentAbort.signal
        );
    }

    // ============================================
    //  详情视图管理
    // ============================================

    function enterDetailView(cardIndex) {
        state.activeCardIndex = cardIndex;
        const taskObj = state.taskCards[cardIndex];
        if (!taskObj) return;

        const { data, fullAnswer } = taskObj;

        // 填充原句
        dvSentenceText.textContent = data.subtitle;

        // chips
        dvMeta.innerHTML = '';
        if (data.timestamp) {
            dvMeta.insertAdjacentHTML('beforeend',
                `<span class="tc-chip tc-chip-time">⏱ ${escapeHtml(data.timestamp)}</span>`);
        }
        if (data.videoTitle) {
            dvMeta.insertAdjacentHTML('beforeend',
                `<span class="tc-chip tc-chip-video" title="${escapeHtml(data.videoTitle)}">📺 ${escapeHtml(data.videoTitle)}</span>`);
        }

        // 内容
        dvAnswer.innerHTML = '';
        if (fullAnswer) {
            dvLoading.style.display = 'none';
            dvAnswer.innerHTML = renderAnnotatedMarkdown(fullAnswer);
        } else {
            dvLoading.style.display = 'flex';
        }

        // peek 区
        updatePeekSection();

        // 滚回顶部
        detailView.scrollTop = 0;

        // 切换到详情模式
        document.body.classList.add('detail-mode');
    }

    function exitDetailView() {
        document.body.classList.remove('detail-mode');
        state.activeCardIndex = -1;
    }

    function updatePeekSection() {
        // 下一张（index+1，因为数组是最新在前）
        const nextIndex = state.activeCardIndex + 1;
        const nextTask = state.taskCards[nextIndex];

        if (!nextTask) {
            dvPeek.style.display = 'none';
            return;
        }

        dvPeek.style.display = 'block';
        const { data } = nextTask;

        dvPeek.innerHTML = `
          <div class="dv-peek-label">上一句</div>
          <div class="dv-peek-card" id="dvPeekCard">
            <div class="dv-peek-subtitle">${escapeHtml(data.subtitle)}</div>
            <div class="dv-peek-meta">
              ${data.timestamp ? `<span>⏱ ${escapeHtml(data.timestamp)}</span>` : ''}
              ${data.videoTitle ? `<span>📺 ${escapeHtml(data.videoTitle)}</span>` : ''}
              <svg class="dv-peek-arrow" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
                <polyline points="9 18 15 12 9 6"/>
              </svg>
            </div>
          </div>
        `;

        $('#dvPeekCard').addEventListener('click', () => {
            enterDetailView(nextIndex);
        });
    }

    // ============================================
    //  列表卡片管理
    // ============================================

    function createListCard(taskObj, _idx) {
        const { data } = taskObj;
        const card = document.createElement('div');
        card.className = 'task-card';

        const timeChip = data.timestamp
            ? `<span class="tc-chip tc-chip-time">⏱ ${escapeHtml(data.timestamp)}</span>` : '';
        const videoChip = data.videoTitle
            ? `<span class="tc-chip tc-chip-video" title="${escapeHtml(data.videoTitle)}">📺 ${escapeHtml(data.videoTitle)}</span>` : '';

        const statusArea = state.progressMode === 'progress-bar'
            ? `<div class="tc-progress-wrap"><div class="tc-progress-fill" style="width:5%"></div></div>
               <div class="tc-highlight placeholder" style="margin-top:5px;">正在分析中...</div>`
            : `<div class="tc-streaming">正在聆听<span class="tc-streaming-cursor"></span></div>`;

        card.innerHTML = `
          <div class="tc-body">
            <div class="tc-meta">
              ${timeChip}${videoChip}
              <span class="tc-chip tc-chip-status loading">⏳ 分析中</span>
            </div>
            <div class="tc-subtitle">${escapeHtml(data.subtitle)}</div>
            <div class="tc-status-area">${statusArea}</div>
          </div>
          <div class="tc-tap-hint">
            <span>点击进入详细解析</span>
            <svg class="tc-tap-arrow" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="9 18 15 12 9 6"/></svg>
          </div>
        `;

        card.addEventListener('click', () => {
            // 生成期间禁止进入详情（防止在 loading 状态下闪烁）
            if (taskObj.fullAnswer === null && state.isProcessing) return;
            const idx = state.taskCards.indexOf(taskObj);
            if (idx !== -1) enterDetailView(idx);
        });

        // 生成期间标记为 "generating"（锁定点击）
        card.classList.add('generating');

        // 置顶插入
        const first = listView.firstChild;
        if (first) listView.insertBefore(card, first);
        else listView.appendChild(card);

        listView.scrollTop = 0;

        return card;
    }

    function updateListCardProgress(taskObj, fullText, _progressValue) {
        if (state.progressMode !== 'streaming') return;
        const card = taskObj.cardEl;
        if (!card) return;
        const streamEl = card.querySelector('.tc-streaming');
        if (!streamEl) return;
        const preview = fullText.replace(/\n/g, ' ').slice(0, 100);
        streamEl.innerHTML = escapeHtml(preview) + '<span class="tc-streaming-cursor"></span>';
    }

    function updateListCardBar(taskObj, percent) {
        const card = taskObj.cardEl;
        if (!card) return;
        const fill = card.querySelector('.tc-progress-fill');
        if (fill) fill.style.width = Math.min(100, percent) + '%';
    }

    function finalizeListCard(taskObj) {
        const card = taskObj.cardEl;
        if (!card) return;

        // 解除生成锁，卡片可以被点击进入详情
        card.classList.remove('generating');

        const statusChip = card.querySelector('.tc-chip-status');
        if (statusChip) {
            statusChip.className = 'tc-chip tc-chip-status';
            statusChip.textContent = '✓ 已解析';
        }

        const statusArea = card.querySelector('.tc-status-area');
        if (statusArea) {
            const h = taskObj.highlight;
            statusArea.innerHTML = h
                ? `<div class="tc-highlight">${escapeHtml(h)}</div>`
                : `<div class="tc-highlight placeholder">—</div>`;
        }
    }

    // ====== 追问 ======
    async function handleSend() {
        const question = chatInput.value.trim();
        if (!question || state.isProcessing) return;

        chatInput.value = '';

        const welcomeCard = $('#welcomeCard');
        if (welcomeCard) welcomeCard.style.display = 'none';

        TTS.stop();
        addUserMessage(question);

        state.isProcessing = true;
        sendBtn.disabled = true;

        const systemPrompt = await AIApi.getSystemPrompt();
        const messages = [
            { role: 'system', content: systemPrompt },
            ...state.conversationHistory,
            { role: 'user', content: question }
        ];

        const typingEl = addTypingIndicator();
        const aiCard = addAICard();
        const contentEl = aiCard.querySelector('.ai-content');

        state.currentAbort = new AbortController();

        await AIApi.stream(
            messages,
            (chunk, fullText) => {
                if (typingEl.parentNode) typingEl.remove();
                contentEl.innerHTML = renderMarkdown(fullText);
                scrollToBottom();
            },
            (finalText) => {
                if (finalText !== null) {
                    contentEl.innerHTML = renderMarkdown(finalText);
                    state.conversationHistory.push(
                        { role: 'user', content: question },
                        { role: 'assistant', content: finalText }
                    );
                    TTS.speak(finalText);
                }
                if (typingEl.parentNode) typingEl.remove();
                state.isProcessing = false;
                sendBtn.disabled = false;
                scrollToBottom();
            },
            (error) => {
                if (typingEl.parentNode) typingEl.remove();
                aiCard.remove();
                showError('请求失败', error.message);
                state.isProcessing = false;
                sendBtn.disabled = false;
            },
            state.currentAbort.signal
        );
    }

    // ====== 清空 ======
    function handleClear() {
        TTS.stop();
        if (state.currentAbort) state.currentAbort.abort();
        exitDetailView();

        state.conversationHistory = [];
        state.currentSubtitle = '';
        state.isProcessing = false;
        state.taskCards = [];
        state.activeCardIndex = -1;
        state.prevVideo = null;
        sendBtn.disabled = false;

        // 清除会话存储
        chrome.storage.session.remove('taskHistory');

        listView.innerHTML = '';
        const welcome = document.createElement('div');
        welcome.className = 'welcome-card';
        welcome.id = 'welcomeCard';
        welcome.innerHTML = `
          <div class="welcome-emoji">👋</div>
          <h2>你好！我是你的 AI 语法老师</h2>
          <p>在 YouTube 上看到不懂的英文句子？</p>
          <p>按 <kbd>Alt</kbd> + <kbd>G</kbd> 抓取当前字幕</p>
          <p class="welcome-hint">我会为你拆解语法、翻译讲解 ✨</p>
        `;
        listView.appendChild(welcome);
    }

    function pauseVideo() {
        if (state.tabId) {
            chrome.tabs.sendMessage(state.tabId, { type: 'pause-video' }).catch(() => { });
        }
    }

    // ============================================
    //  UI helpers (for 追问)
    // ============================================

    function addAICard() {
        const div = document.createElement('div');
        div.className = 'ai-card';
        div.innerHTML = `
          <div class="ai-header">
            <div class="ai-avatar">🎓</div>
            <span class="ai-name">AI 语法老师</span>
          </div>
          <div class="ai-content"></div>
        `;
        listView.appendChild(div);
        scrollToBottom();
        return div;
    }

    function addUserMessage(text) {
        const div = document.createElement('div');
        div.className = 'user-message';
        div.innerHTML = `<div class="user-bubble">${escapeHtml(text)}</div>`;
        listView.appendChild(div);
        scrollToBottom();
        return div;
    }

    function addTypingIndicator() {
        const div = document.createElement('div');
        div.className = 'typing-indicator';
        div.innerHTML = '<span></span><span></span><span></span>';
        listView.appendChild(div);
        scrollToBottom();
        return div;
    }

    function showError(title, message) {
        const div = document.createElement('div');
        div.className = 'error-card';
        div.innerHTML = `<div class="error-title">❌ ${escapeHtml(title)}</div><div>${escapeHtml(message)}</div>`;
        listView.appendChild(div);
        scrollToBottom();
    }

    // ====== TTS 状态 ======
    function onTTSStateChange(ttsState) {
        const speaking = (ttsState === 'speaking');

        // 底部按钒
        const playIcon = ttsToggleBtn.querySelector('.tts-icon-play');
        const pauseIcon = ttsToggleBtn.querySelector('.tts-icon-pause');
        ttsToggleBtn.classList.toggle('speaking', speaking);
        playIcon.style.display = speaking ? 'none' : '';
        pauseIcon.style.display = speaking ? '' : 'none';

        // 详情视图按钒
        if (dvTtsBtn) {
            const dvPlay = dvTtsBtn.querySelector('.dv-tts-icon-play');
            const dvStop = dvTtsBtn.querySelector('.dv-tts-icon-stop');
            dvTtsBtn.classList.toggle('speaking', speaking);
            if (dvPlay) dvPlay.style.display = speaking ? 'none' : '';
            if (dvStop) dvStop.style.display = speaking ? '' : 'none';
        }
    }

    // ====== 工具 ======
    function scrollToBottom() {
        requestAnimationFrame(() => {
            listView.scrollTop = listView.scrollHeight;
        });
    }

    function escapeHtml(text) {
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    }

    function escapeAttr(s) {
        if (!s) return '';
        return String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/'/g, '&#39;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    }

    /**
     * 精华提取
     */
    function extractHighlight(text) {
        if (!text) return null;
        const lines = text.split('\n').map(l => l.trim()).filter(Boolean);
        const fillers = ['好的', '当然', '没问题', '这是', '以下是', '下面是', '我来', '让我', 'Sure', 'Of course', 'Here', '哈喽', '又见面', '大家好'];

        let candidate = null;
        for (const line of lines) {
            if (line.startsWith('#')) continue;
            if (fillers.some(f => line.startsWith(f))) continue;
            if (line.length < 12) continue;
            candidate = line;
            break;
        }
        if (!candidate) candidate = lines.find(l => l.length > 12) || null;
        if (!candidate) return null;

        candidate = candidate
            .replace(/\*\*(.+?)\*\*/g, '$1')
            .replace(/\*(.+?)\*/g, '$1')
            .replace(/^#+\s*/, '')
            .replace(/^-\s*/, '')
            // 去除注释标记
            .replace(/\[\[(.+?)\|(.+?)\]\]/g, '$1')
            .trim();

        return candidate.length > 85 ? candidate.slice(0, 85) + '…' : candidate;
    }

    // ============================================================
    //  带批注台账轨的 Markdown 渲染器
    //
    //  处理 ## 🏷️ 句子标注 章节：
    //    改为 token+ledger 布局（原句 + 台账批注轨）
    //
    //  其他章节：标准 Markdown 渲染
    // ============================================================

    function renderAnnotatedMarkdown(text) {
        if (!text) return '';

        // 拆分行，分段识别各 section
        const lines = text.split('\n');
        const sections = [];
        let current = { header: null, lines: [] };

        for (const line of lines) {
            const h2 = line.match(/^##\s+(.+)$/);
            if (h2) {
                if (current.lines.length > 0 || current.header) sections.push(current);
                current = { header: h2[1].trim(), lines: [] };
            } else {
                current.lines.push(line);
            }
        }
        sections.push(current);

        let html = '';
        for (const sec of sections) {
            const body = sec.lines.join('\n').trim();
            if (!body && !sec.header) continue;

            const isAnnotation = sec.header && /🏷/.test(sec.header);

            if (isAnnotation) {
                html += buildLedgerSection(body);
            } else {
                // 将其他章节包入 .anno-details
                let inner = '';
                if (sec.header) inner += `<h2>${escapeHtml(sec.header)}</h2>`;
                inner += markdownToHtml(body);
                html += `<div class="anno-details">${inner}</div>`;
            }
        }

        return html;
    }

    // 构建 token+ledger 结构
    function buildLedgerSection(body) {
        // 找出带 [[...]] 标注的行
        // 其余行也显示（例如原句多行）
        const annotations = []; // [ {word, tip, color, idx} ]
        let annoIdx = 0;

        // 将全文中的 [[...]] 提取为批注列表
        const pattern = /\[\[([^|\]]+)\|([^|\]]+)(?:\|(\w+))?\]\]/g;
        let match;
        const segments = []; // {type: 'text'|'anno', ...}
        let lastIndex = 0;

        while ((match = pattern.exec(body)) !== null) {
            if (match.index > lastIndex) {
                segments.push({ type: 'text', content: body.slice(lastIndex, match.index) });
            }
            const color = match[3] || 'yellow';
            const idx = annoIdx++;
            segments.push({ type: 'anno', word: match[1], tip: match[2], color, idx });
            annotations.push({ word: match[1], tip: match[2], color, idx });
            lastIndex = match.index + match[0].length;
        }
        if (lastIndex < body.length) {
            segments.push({ type: 'text', content: body.slice(lastIndex) });
        }

        // 如果没有 [[]] 标注， fallback 为普通 Markdown
        if (annotations.length === 0) {
            return `<div class="anno-details">${markdownToHtml(body)}</div>`;
        }

        // 构建原句行
        let sentenceHtml = '';
        for (const seg of segments) {
            if (seg.type === 'text') {
                // 清洁换行
                const t = escapeHtml(seg.content).replace(/\n/g, ' ').replace(/  +/g, ' ').trim();
                if (t) sentenceHtml += `<span class="anno-token">${t} </span>`;
            } else {
                sentenceHtml += `<span class="anno-token has-anno anno-${seg.color}" title="${escapeAttr(seg.tip)}">${escapeHtml(seg.word)}</span>\u200b`;
            }
        }

        // 构建台账轨
        const COLOR_ROLE = {
            yellow: '主语/名词',
            blue: '动词/谓语',
            green: '状语/副词',
            red: '从句/结构',
            purple: '惯用表达'
        };

        let ledgerHtml = '';
        for (const anno of annotations) {
            const tipHtml = markdownToHtml(anno.tip);
            const roleLabel = COLOR_ROLE[anno.color] || '';
            ledgerHtml += `
            <div class="anno-entry anno-${anno.color}">
              <div class="anno-entry-header">
                <span>${escapeHtml(anno.word)}</span>
                <span class="anno-entry-role">${roleLabel}</span>
              </div>
              <div class="anno-entry-body">${tipHtml}</div>
            </div>`;
        }


        const result = `
          <div class="anno-block">
            <div class="anno-sentence-line">${sentenceHtml}</div>
            <div class="anno-ledger">${ledgerHtml}</div>
          </div>`;

        return result;
    }

    // 简单 Markdown → HTML
    function markdownToHtml(text) {
        if (!text) return '';
        let h = escapeHtml(text);
        h = h.replace(/^###\s+(.+)$/gm, '<h3>$1</h3>');
        h = h.replace(/^##\s+(.+)$/gm, '<h2>$1</h2>');
        h = h.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
        h = h.replace(/\*(.+?)\*/g, '<em>$1</em>');
        h = h.replace(/`(.+?)`/g, '<code>$1</code>');
        h = h.replace(/^-\s+(.+)$/gm, '<li>$1</li>');
        h = h.replace(/((?:<li>.*<\/li>\n?)+)/g, '<ul>$1</ul>');
        h = h.replace(/^\d+\.\s+(.+)$/gm, '<li class="ol-li">$1</li>');
        h = h.replace(/((?:<li class="ol-li">.*<\/li>\n?)+)/g, '<ol>$1</ol>');
        h = h.replace(/^&gt;\s+(.+)$/gm, '<blockquote>$1</blockquote>');
        h = h.replace(/^---$/gm, '<hr>');
        h = h.replace(/\n\n/g, '</p><p>');
        h = h.replace(/\n/g, '<br>');
        if (!h.startsWith('<')) h = '<p>' + h + '</p>';
        return h;
    }

    function renderMarkdown(text) {
        return renderAnnotatedMarkdown(text);
    }

    // ====== 启动 ======
    init();
})();
