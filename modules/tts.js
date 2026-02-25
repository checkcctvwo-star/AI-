/* ============================================
   AI 语法老师 — TTS 语音合成模块
   多引擎切换 · 分段朗读 · 暂停/继续
   ============================================ */

const TTS = {
    /** 当前状态 */
    _state: 'idle', // idle | speaking | paused
    _queue: [],
    _currentIndex: 0,
    _audioElement: null,
    _currentUtterance: null,
    _onStateChange: null,

    /**
     * 初始化
     * @param {Function} onStateChange - 状态变化回调
     */
    init(onStateChange) {
        this._onStateChange = onStateChange;
        this._audioElement = new Audio();
        this._audioElement.addEventListener('ended', () => this._playNext());
        this._audioElement.addEventListener('error', () => this._playNext());
    },

    /**
     * 获取 TTS 配置
     */
    async getConfig() {
        const defaults = {
            ttsEngine: 'browser',       // 'browser' | 'api'
            ttsBrowserVoice: '',        // 浏览器语音名称
            ttsApiEndpoint: '',         // 自定义 TTS API 地址
            ttsApiKey: '',              // TTS API Key
            ttsApiModel: 'tts-1',      // TTS 模型
            ttsApiVoice: 'alloy',      // TTS 声音
            ttsRate: 1.0,              // 语速
            ttsPitch: 1.0              // 音调
        };

        return new Promise(resolve => {
            chrome.storage.sync.get(defaults, resolve);
        });
    },

    /**
     * 获取浏览器可用的中文语音列表
     */
    getBrowserVoices() {
        return new Promise(resolve => {
            const voices = speechSynthesis.getVoices();
            if (voices.length > 0) {
                resolve(this._filterChineseVoices(voices));
                return;
            }
            speechSynthesis.onvoiceschanged = () => {
                resolve(this._filterChineseVoices(speechSynthesis.getVoices()));
            };
        });
    },

    _filterChineseVoices(voices) {
        // 优先中文语音，也保留英文语音供选择
        const zhVoices = voices.filter(v =>
            v.lang.startsWith('zh') || v.lang.startsWith('cmn')
        );
        const enVoices = voices.filter(v =>
            v.lang.startsWith('en')
        );
        // 将 Microsoft 的高质量语音排在前面
        const sortByQuality = (a, b) => {
            const aMS = a.name.includes('Microsoft') ? 0 : 1;
            const bMS = b.name.includes('Microsoft') ? 0 : 1;
            return aMS - bMS;
        };
        zhVoices.sort(sortByQuality);
        enVoices.sort(sortByQuality);
        return { zh: zhVoices, en: enVoices, all: voices };
    },

    /**
     * 朗读文本
     * @param {string} text - 要朗读的文本
     */
    async speak(text) {
        this.stop(); // 停止之前的

        // 将文本按句号、换行分段
        this._queue = this._splitText(text);
        this._currentIndex = 0;

        if (this._queue.length === 0) return;

        this._setState('speaking');

        const config = await this.getConfig();

        if (config.ttsEngine === 'api' && config.ttsApiEndpoint) {
            await this._speakWithAPI(config);
        } else {
            await this._speakWithBrowser(config);
        }
    },

    /**
     * 分割文本为适合朗读的段落
     */
    _splitText(text) {
        // 去除 Markdown 标记
        const clean = text
            .replace(/#{1,6}\s*/g, '')
            .replace(/\*\*(.*?)\*\*/g, '$1')
            .replace(/\*(.*?)\*/g, '$1')
            .replace(/`(.*?)`/g, '$1')
            .replace(/- /g, '')
            .replace(/\[.*?\]/g, '');

        // 按句号、感叹号、问号、换行分割
        const segments = clean.split(/(?<=[。！？\.\!\?])\s*|\n+/)
            .map(s => s.trim())
            .filter(s => s.length > 1);

        return segments;
    },

    /**
     * 使用浏览器内置 TTS 朗读
     */
    async _speakWithBrowser(config) {
        if (this._currentIndex >= this._queue.length) {
            this._setState('idle');
            return;
        }

        const text = this._queue[this._currentIndex];
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.rate = config.ttsRate || 1.0;
        utterance.pitch = config.ttsPitch || 1.0;

        // 选择语音
        if (config.ttsBrowserVoice) {
            const voices = speechSynthesis.getVoices();
            const voice = voices.find(v => v.name === config.ttsBrowserVoice);
            if (voice) utterance.voice = voice;
        } else {
            // 自动选择中文语音
            const voices = speechSynthesis.getVoices();
            const zhVoice = voices.find(v =>
                v.name.includes('Xiaoxiao') ||
                v.name.includes('Yunxi') ||
                (v.lang.startsWith('zh') && v.name.includes('Microsoft'))
            ) || voices.find(v => v.lang.startsWith('zh'));
            if (zhVoice) utterance.voice = zhVoice;
        }

        utterance.onend = () => {
            this._currentIndex++;
            if (this._state === 'speaking') {
                this._speakWithBrowser(config);
            }
        };

        utterance.onerror = (e) => {
            if (e.error !== 'canceled') {
                this._currentIndex++;
                if (this._state === 'speaking') {
                    this._speakWithBrowser(config);
                }
            }
        };

        this._currentUtterance = utterance;
        speechSynthesis.speak(utterance);
    },

    /**
     * 使用自定义 API 朗读
     */
    async _speakWithAPI(config) {
        if (this._currentIndex >= this._queue.length) {
            this._setState('idle');
            return;
        }

        const text = this._queue.slice(this._currentIndex).join('。');

        try {
            const response = await new Promise((resolve, reject) => {
                chrome.runtime.sendMessage({
                    type: 'tts-api-request',
                    endpoint: config.ttsApiEndpoint,
                    apiKey: config.ttsApiKey,
                    text: text,
                    voice: config.ttsApiVoice,
                    model: config.ttsApiModel
                }, (resp) => {
                    if (resp.error) reject(new Error(resp.error));
                    else resolve(resp);
                });
            });

            if (response.audio) {
                this._audioElement.src = `data:audio/mp3;base64,${response.audio}`;
                this._audioElement.playbackRate = config.ttsRate || 1.0;
                await this._audioElement.play();
            }
        } catch (err) {
            console.error('[AI老师] TTS API 错误:', err);
            // 回退到浏览器 TTS
            await this._speakWithBrowser(config);
        }
    },

    _playNext() {
        this._currentIndex = this._queue.length; // API 模式一次性朗读
        this._setState('idle');
    },

    /**
     * 暂停
     */
    pause() {
        if (this._state !== 'speaking') return;

        const config_check = this._audioElement.src;
        if (config_check) {
            this._audioElement.pause();
        } else {
            speechSynthesis.pause();
        }
        this._setState('paused');
    },

    /**
     * 继续
     */
    resume() {
        if (this._state !== 'paused') return;

        const config_check = this._audioElement.src && !this._audioElement.ended;
        if (config_check) {
            this._audioElement.play();
        } else {
            speechSynthesis.resume();
        }
        this._setState('speaking');
    },

    /**
     * 停止
     */
    stop() {
        speechSynthesis.cancel();
        if (this._audioElement) {
            this._audioElement.pause();
            this._audioElement.src = '';
        }
        this._queue = [];
        this._currentIndex = 0;
        this._setState('idle');
    },

    /**
     * 切换暂停/继续
     */
    toggle() {
        if (this._state === 'speaking') {
            this.pause();
        } else if (this._state === 'paused') {
            this.resume();
        }
    },

    /**
     * 获取当前状态
     */
    getState() {
        return this._state;
    },

    _setState(state) {
        this._state = state;
        if (this._onStateChange) {
            this._onStateChange(state);
        }
    }
};
