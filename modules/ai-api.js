/* ============================================
   AI 语法老师 — AI API 调用模块
   OpenAI 兼容格式 · 流式输出 · 多模型支持
   ============================================ */

const AIApi = {
    /**
     * 默认系统提示词
     */
    DEFAULT_SYSTEM_PROMPT: `你是一位英语语法老师。直接讲解，不说开场白套话。

讲解一个英语句子时，按以下结构输出：

## 🔤 翻译
一句话准确的中文翻译。

## 🏷️ 句子标注
用 [[词或短语|中文注释|颜色]] 的格式对原句关键部分做行内注释。
颜色可选：yellow（主语/名词）、blue（动词/谓语）、green（状语/副词）、red（从句/特殊结构）、purple（惯用表达）
例如：[[Did you ever feel|你是否曾感受到|blue]] like [[you want to be someone else|你想成为另一个人|yellow]]

## 🌳 句式结构
简要拆解主谓宾，1-3行即可。

## 📝 语法亮点
1-2个最值得注意的语法点，每条2-3句话。

## 💡 地道用法
关键搭配或文化背景，简洁2-3行。

## 🔑 核心词汇
最多3个词，格式：词 /音标/ 词性 — 释义

要求：简洁，不啰嗦，直接给信息，无须客套。`,

    /**
     * 从 storage 加载配置
     */
    async getConfig() {
        const defaults = {
            apiEndpoint: 'https://api.deepseek.com',
            apiKey: '',
            model: 'deepseek-chat',
            systemPrompt: ''
        };

        return new Promise((resolve) => {
            chrome.storage.sync.get(defaults, (items) => {
                resolve(items);
            });
        });
    },

    /**
     * 获取有效的系统提示词
     */
    async getSystemPrompt() {
        const config = await this.getConfig();
        return config.systemPrompt && config.systemPrompt.trim()
            ? config.systemPrompt.trim()
            : this.DEFAULT_SYSTEM_PROMPT;
    },

    /**
     * 构建消息列表
     * @param {string} subtitle - 英文字幕
     * @param {string} videoTitle - 视频标题
     * @param {Array} history - 对话历史
     */
    async buildMessages(subtitle, videoTitle, history = []) {
        const systemPrompt = await this.getSystemPrompt();

        const messages = [
            { role: 'system', content: systemPrompt }
        ];

        // 添加历史对话
        if (history.length > 0) {
            messages.push(...history);
        }

        // 添加当前请求
        let userMessage = '';
        if (videoTitle) {
            userMessage += `【视频标题】${videoTitle}\n`;
        }
        userMessage += `【需要讲解的句子】\n${subtitle}`;

        messages.push({ role: 'user', content: userMessage });

        return messages;
    },

    /**
     * 构建提问消息
     * @param {string} question - 用户的问题
     * @param {Array} history - 完整对话历史
     */
    buildFollowUpMessages(question, history) {
        return [
            ...history,
            { role: 'user', content: question }
        ];
    },

    /**
     * 非流式调用 AI（通过 background proxy）
     */
    async call(messages) {
        const config = await this.getConfig();

        return new Promise((resolve, reject) => {
            chrome.runtime.sendMessage({
                type: 'ai-request',
                endpoint: config.apiEndpoint,
                apiKey: config.apiKey,
                model: config.model,
                messages: messages,
                stream: false
            }, (response) => {
                if (chrome.runtime.lastError) {
                    reject(new Error(chrome.runtime.lastError.message));
                } else if (response.error) {
                    reject(new Error(response.error));
                } else {
                    resolve(response.text);
                }
            });
        });
    },

    /**
     * 流式调用 AI（直接 fetch，在 side panel 中可以直接调用）
     * @param {Array} messages - 消息数组
     * @param {Function} onChunk - 每收到一段文本的回调
     * @param {Function} onDone - 完成回调
     * @param {Function} onError - 错误回调
     * @param {AbortSignal} signal - 取消信号
     */
    async stream(messages, onChunk, onDone, onError, signal) {
        const config = await this.getConfig();
        const url = config.apiEndpoint.replace(/\/+$/, '') + '/v1/chat/completions';

        try {
            const response = await fetch(url, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${config.apiKey}`
                },
                body: JSON.stringify({
                    model: config.model,
                    messages: messages,
                    stream: true,
                    temperature: 0.7,
                    max_tokens: 2048
                }),
                signal: signal
            });

            if (!response.ok) {
                const errorText = await response.text();
                throw new Error(`API 错误 (${response.status}): ${errorText}`);
            }

            const reader = response.body.getReader();
            const decoder = new TextDecoder();
            let buffer = '';
            let fullText = '';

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
                        if (content) {
                            fullText += content;
                            onChunk(content, fullText);
                        }
                    } catch (e) {
                        // 忽略解析错误
                    }
                }
            }

            onDone(fullText);
        } catch (err) {
            if (err.name === 'AbortError') {
                onDone(null); // 被取消
            } else {
                onError(err);
            }
        }
    }
};
