/* ============================================
   AI 语法老师 — 设置页面逻辑 v2
   模型预设 · 批注主题 · UI主题 · 分段提示词
   ============================================ */

(function () {
    'use strict';

    // ====== 默认提示词（分两段）======
    const DEFAULT_PERSONA = `你是一位英语语法老师。直接讲解，不说开场白套话。`;

    const DEFAULT_FORMAT = `讲解一个英语句子时，按以下结构输出：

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

要求：简洁，不啰嗦，直接给信息，无须客套。`;

    // ====== 模型厂商预设 ======
    const PRESETS = {
        deepseek: {
            apiEndpoint: 'https://api.deepseek.com',
            models: ['deepseek-chat', 'deepseek-reasoner'],
            defaultModel: 'deepseek-chat',
            hint: '使用 DeepSeek 官方 API，只需填入你的 API Key'
        },
        openai: {
            apiEndpoint: 'https://api.openai.com',
            models: ['gpt-4o-mini', 'gpt-4o', 'gpt-4-turbo', 'gpt-3.5-turbo'],
            defaultModel: 'gpt-4o-mini',
            hint: '使用 OpenAI 官方 API'
        },
        gemini: {
            apiEndpoint: 'https://generativelanguage.googleapis.com/v1beta/openai',
            models: ['gemini-2.0-flash', 'gemini-2.0-flash-lite', 'gemini-1.5-pro', 'gemini-1.5-flash'],
            defaultModel: 'gemini-2.0-flash',
            hint: '通过 OpenAI 兼容层使用 Gemini，填入 Google AI Studio 的 Key'
        },
        moonshot: {
            apiEndpoint: 'https://api.moonshot.cn',
            models: ['moonshot-v1-8k', 'moonshot-v1-32k', 'moonshot-v1-128k'],
            defaultModel: 'moonshot-v1-8k',
            hint: '使用 Kimi (Moonshot) API'
        },
        groq: {
            apiEndpoint: 'https://api.groq.com/openai',
            models: ['llama-3.3-70b-versatile', 'llama3-70b-8192', 'mixtral-8x7b-32768'],
            defaultModel: 'llama-3.3-70b-versatile',
            hint: 'Groq 提供极快的推理速度，有免费额度'
        },
        custom: {
            apiEndpoint: '',
            models: [],
            defaultModel: '',
            hint: '自定义 OpenAI 兼容 API，填入完整地址、Key 和模型名'
        }
    };

    // ====== 批注颜色主题 ======
    const ANNO_THEMES = {
        default: { yellow: '#f59e0b', blue: '#3b82f6', green: '#22c55e', red: '#ef4444', purple: '#a855f7' },
        pastel: { yellow: '#f6c90e', blue: '#60a5fa', green: '#4ade80', red: '#f87171', purple: '#c084fc' },
        vivid: { yellow: '#b45309', blue: '#1d4ed8', green: '#15803d', red: '#b91c1c', purple: '#6d28d9' },
        darkopt: { yellow: '#fbbf24', blue: '#93c5fd', green: '#86efac', red: '#fca5a5', purple: '#d8b4fe' },
        mono: { yellow: '#6b7280', blue: '#6b7280', green: '#6b7280', red: '#6b7280', purple: '#6b7280' }
    };

    // ====== DOM 引用 ======
    const $ = (sel) => document.querySelector(sel);

    const elements = {
        apiPreset: $('#apiPreset'),
        apiEndpoint: $('#apiEndpoint'),
        customEndpointGroup: $('#customEndpointGroup'),
        presetHint: $('#presetHint'),
        apiKey: $('#apiKey'),
        modelSelect: $('#modelSelect'),
        modelCustomInput: $('#modelCustomInput'),
        promptPersona: $('#promptPersona'),
        promptFormat: $('#promptFormat'),
        promptMergePreview: $('#promptMergePreview'),
        ttsEngine: $('#ttsEngine'),
        ttsBrowserVoice: $('#ttsBrowserVoice'),
        ttsRate: $('#ttsRate'),
        ttsPitch: $('#ttsPitch'),
        ttsRateValue: $('#ttsRateValue'),
        ttsPitchValue: $('#ttsPitchValue'),
        ttsApiEndpoint: $('#ttsApiEndpoint'),
        ttsApiKey: $('#ttsApiKey'),
        ttsApiModel: $('#ttsApiModel'),
        ttsApiVoice: $('#ttsApiVoice'),
        browserTtsOptions: $('#browserTtsOptions'),
        apiTtsOptions: $('#apiTtsOptions'),
        toggleApiKey: $('#toggleApiKey'),
        testBrowserTts: $('#testBrowserTts'),
        customizeShortcut: $('#customizeShortcut'),
        progressMode: $('#progressMode'),
        saveBtn: $('#saveBtn'),
        saveStatus: $('#saveStatus')
    };

    // ====== 主题应用 ======
    function applyUITheme(mode) {
        const root = document.documentElement;
        if (mode === 'system') {
            root.removeAttribute('data-theme');
            // 跟随系统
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
        root.setAttribute('data-ui-theme', mode);
    }

    function applyAnnoTheme(themeName) {
        const colors = ANNO_THEMES[themeName] || ANNO_THEMES.default;
        const root = document.documentElement;
        root.style.setProperty('--anno-yellow', colors.yellow);
        root.style.setProperty('--anno-blue', colors.blue);
        root.style.setProperty('--anno-green', colors.green);
        root.style.setProperty('--anno-red', colors.red);
        root.style.setProperty('--anno-purple', colors.purple);
    }

    // ====== 模型下拉更新 ======
    function updateModelSelect(presetKey, savedModel) {
        const preset = PRESETS[presetKey];
        const select = elements.modelSelect;
        const customInput = elements.modelCustomInput;
        select.innerHTML = '';

        if (!preset || preset.models.length === 0) {
            // custom preset — show text input only
            select.style.display = 'none';
            customInput.style.display = 'block';
            customInput.value = savedModel || '';
            return;
        }

        select.style.display = '';
        customInput.style.display = 'none';

        preset.models.forEach(m => {
            const opt = document.createElement('option');
            opt.value = m;
            opt.textContent = m;
            if (m === savedModel) opt.selected = true;
            select.appendChild(opt);
        });

        // If saved model not in list, add it + select
        if (savedModel && !preset.models.includes(savedModel)) {
            const opt = document.createElement('option');
            opt.value = savedModel;
            opt.textContent = savedModel + ' (已保存)';
            opt.selected = true;
            select.insertBefore(opt, select.firstChild);
        }
    }

    // ====== 初始化 ======
    async function init() {
        await loadSettings();
        loadBrowserVoices();
        bindEvents();
    }

    // ====== 加载设置 ======
    async function loadSettings() {
        const defaults = {
            apiEndpoint: 'https://api.deepseek.com',
            apiKey: '',
            model: 'deepseek-chat',
            promptPersona: '',
            promptFormat: '',
            systemPrompt: '',        // legacy
            ttsEngine: 'browser',
            ttsBrowserVoice: '',
            ttsRate: 1.0,
            ttsPitch: 1.0,
            ttsApiEndpoint: '',
            ttsApiKey: '',
            ttsApiModel: 'tts-1',
            ttsApiVoice: 'alloy',
            progressMode: 'streaming',
            readPreset: 'standard',
            readFontSize: 15,
            readLineHeight: 1.62,
            uiTheme: 'system',
            annoTheme: 'default'
        };

        return new Promise((resolve) => {
            chrome.storage.sync.get(defaults, (items) => {
                // —— 模型区域 ——
                elements.apiKey.value = items.apiKey;

                // 检测厂商预设
                let detectedPreset = 'custom';
                for (const [key, p] of Object.entries(PRESETS)) {
                    if (key !== 'custom' && items.apiEndpoint === p.apiEndpoint) {
                        detectedPreset = key;
                        break;
                    }
                }
                elements.apiPreset.value = detectedPreset;
                onPresetChange(detectedPreset, items.model);

                // —— 提示词（支持旧版迁移）——
                let persona = items.promptPersona;
                let format = items.promptFormat;

                if (!persona && !format) {
                    // 首次或旧版升级：使用默认拆分值
                    persona = DEFAULT_PERSONA;
                    format = DEFAULT_FORMAT;
                }

                elements.promptPersona.value = persona;
                elements.promptFormat.value = format;

                // —— TTS ——
                elements.ttsEngine.value = items.ttsEngine;
                elements.ttsRate.value = items.ttsRate;
                elements.ttsPitch.value = items.ttsPitch;
                elements.ttsRateValue.textContent = items.ttsRate;
                elements.ttsPitchValue.textContent = items.ttsPitch;
                elements.ttsApiEndpoint.value = items.ttsApiEndpoint;
                elements.ttsApiKey.value = items.ttsApiKey;
                elements.ttsApiModel.value = items.ttsApiModel;
                elements.ttsApiVoice.value = items.ttsApiVoice;
                if (elements.progressMode) elements.progressMode.value = items.progressMode;
                toggleTtsOptions(items.ttsEngine);

                // —— 阅读样式 ——
                applyReadPresetUI(items.readPreset, items.readFontSize, items.readLineHeight);

                // —— UI 主题 ——
                applyUITheme(items.uiTheme);
                document.querySelectorAll('.theme-card').forEach(c => {
                    c.classList.toggle('active', c.dataset.theme === items.uiTheme);
                });

                // —— 批注主题 ——
                applyAnnoTheme(items.annoTheme);
                document.querySelectorAll('.anno-theme-card').forEach(c => {
                    c.classList.toggle('active', c.dataset.annoTheme === items.annoTheme);
                });

                resolve();
            });
        });
    }

    function onPresetChange(presetKey, savedModel) {
        const preset = PRESETS[presetKey];
        // 更新 hint
        if (elements.presetHint) {
            elements.presetHint.textContent = preset ? preset.hint : '';
        }
        // 显隐自定义端点
        const isCustom = presetKey === 'custom';
        elements.customEndpointGroup.style.display = isCustom ? 'block' : 'none';
        if (!isCustom && preset) {
            elements.apiEndpoint.value = preset.apiEndpoint;
        }
        // 更新型号下拉
        updateModelSelect(presetKey, savedModel || (preset && preset.defaultModel) || '');
    }

    // ====== 阅读样式预设 ======
    const READ_PRESETS_MAP = {
        compact: { fontSize: 13, lineHeight: 1.52 },
        standard: { fontSize: 15, lineHeight: 1.62 },
        comfort: { fontSize: 16, lineHeight: 1.70 },
        large: { fontSize: 18, lineHeight: 1.75 }
    };

    function applyReadPresetUI(preset, customSize, customLH) {
        document.querySelectorAll('.read-preset-card').forEach(c => {
            c.classList.toggle('active', c.dataset.preset === preset);
        });
        const customArea = document.getElementById('readCustomOptions');
        if (customArea) customArea.style.display = preset === 'custom' ? 'block' : 'none';
        const fsEl = document.getElementById('readFontSize');
        const lhEl = document.getElementById('readLineHeight');
        const fvEl = document.getElementById('readFontSizeValue');
        const lvEl = document.getElementById('readLineHeightValue');
        if (fsEl) fsEl.value = customSize || 15;
        if (lhEl) lhEl.value = customLH || 1.62;
        if (fvEl) fvEl.textContent = customSize || 15;
        if (lvEl) lvEl.textContent = customLH || 1.62;
    }

    // ====== 切换 TTS 选项显示 ======
    function toggleTtsOptions(engine) {
        elements.browserTtsOptions.style.display = engine === 'browser' ? 'block' : 'none';
        elements.apiTtsOptions.style.display = engine === 'api' ? 'block' : 'none';
    }

    // ====== 加载浏览器语音列表 ======
    function loadBrowserVoices() {
        const loadVoices = () => {
            const voices = speechSynthesis.getVoices();
            const select = elements.ttsBrowserVoice;
            const currentValue = select.value;

            while (select.options.length > 1) select.remove(1);

            const zhVoices = voices.filter(v => v.lang.startsWith('zh') || v.lang.startsWith('cmn'));
            const enVoices = voices.filter(v => v.lang.startsWith('en'));

            if (zhVoices.length > 0) {
                const group = document.createElement('optgroup');
                group.label = '🇨🇳 中文';
                zhVoices.forEach(v => {
                    const opt = document.createElement('option');
                    opt.value = v.name;
                    opt.textContent = `${v.name} (${v.lang})`;
                    group.appendChild(opt);
                });
                select.appendChild(group);
            }

            if (enVoices.length > 0) {
                const group = document.createElement('optgroup');
                group.label = '🇺🇸 English';
                enVoices.forEach(v => {
                    const opt = document.createElement('option');
                    opt.value = v.name;
                    opt.textContent = `${v.name} (${v.lang})`;
                    group.appendChild(opt);
                });
                select.appendChild(group);
            }

            if (currentValue) select.value = currentValue;
        };

        loadVoices();
        speechSynthesis.onvoiceschanged = loadVoices;

        chrome.storage.sync.get({ ttsBrowserVoice: '' }, (items) => {
            if (items.ttsBrowserVoice) elements.ttsBrowserVoice.value = items.ttsBrowserVoice;
        });
    }

    // ====== 合并预览 ======
    function updateMergePreview() {
        const persona = elements.promptPersona.value.trim();
        const format = elements.promptFormat.value.trim();
        const merged = persona + (persona && format ? '\n\n' : '') + format;
        if (elements.promptMergePreview) {
            elements.promptMergePreview.textContent = merged || '（空）';
        }
    }

    // ====== 绑定事件 ======
    function bindEvents() {
        // 厂商预设切换
        elements.apiPreset.addEventListener('change', () => {
            const key = elements.apiPreset.value;
            const preset = PRESETS[key];
            onPresetChange(key, preset ? preset.defaultModel : '');
        });

        // TTS 引擎切换
        elements.ttsEngine.addEventListener('change', () => toggleTtsOptions(elements.ttsEngine.value));

        // 语速/音调值显示
        elements.ttsRate.addEventListener('input', () => {
            elements.ttsRateValue.textContent = elements.ttsRate.value;
        });
        elements.ttsPitch.addEventListener('input', () => {
            elements.ttsPitchValue.textContent = elements.ttsPitch.value;
        });

        // API Key 显隐
        elements.toggleApiKey.addEventListener('click', () => {
            const input = elements.apiKey;
            input.type = input.type === 'password' ? 'text' : 'password';
        });

        // TTS 试听
        elements.testBrowserTts.addEventListener('click', () => {
            speechSynthesis.cancel();
            const utterance = new SpeechSynthesisUtterance('你好！我是你的 AI 语法老师，很高兴认识你。');
            utterance.rate = parseFloat(elements.ttsRate.value);
            utterance.pitch = parseFloat(elements.ttsPitch.value);
            if (elements.ttsBrowserVoice.value) {
                const voices = speechSynthesis.getVoices();
                const voice = voices.find(v => v.name === elements.ttsBrowserVoice.value);
                if (voice) utterance.voice = voice;
            }
            speechSynthesis.speak(utterance);
        });

        // 阅读样式预设卡
        let currentReadPreset = 'standard';
        document.querySelectorAll('.read-preset-card').forEach(card => {
            card.addEventListener('click', () => {
                currentReadPreset = card.dataset.preset;
                const presetVals = READ_PRESETS_MAP[currentReadPreset];
                applyReadPresetUI(
                    currentReadPreset,
                    presetVals ? presetVals.fontSize : parseFloat(document.getElementById('readFontSize').value),
                    presetVals ? presetVals.lineHeight : parseFloat(document.getElementById('readLineHeight').value)
                );
            });
        });

        const fsInput = document.getElementById('readFontSize');
        const lhInput = document.getElementById('readLineHeight');
        if (fsInput) fsInput.addEventListener('input', () => {
            document.getElementById('readFontSizeValue').textContent = fsInput.value;
        });
        if (lhInput) lhInput.addEventListener('input', () => {
            document.getElementById('readLineHeightValue').textContent = parseFloat(lhInput.value).toFixed(2);
        });

        elements._getReadPreset = () => currentReadPreset;

        // UI 主题卡
        document.querySelectorAll('.theme-card').forEach(card => {
            card.addEventListener('click', () => {
                document.querySelectorAll('.theme-card').forEach(c => c.classList.remove('active'));
                card.classList.add('active');
                applyUITheme(card.dataset.theme);
            });
        });

        // 批注主题卡
        document.querySelectorAll('.anno-theme-card').forEach(card => {
            card.addEventListener('click', () => {
                document.querySelectorAll('.anno-theme-card').forEach(c => c.classList.remove('active'));
                card.classList.add('active');
                applyAnnoTheme(card.dataset.annoTheme);
            });
        });

        // 合并提示词预览
        elements.promptPersona.addEventListener('input', updateMergePreview);
        elements.promptFormat.addEventListener('input', updateMergePreview);
        // 初始化预览（details 展开时）
        document.querySelector('.prompt-preview-details')?.addEventListener('toggle', updateMergePreview);

        // 快捷键设置
        elements.customizeShortcut.addEventListener('click', () => {
            chrome.tabs.create({ url: 'chrome://extensions/shortcuts' });
        });

        // 保存
        elements.saveBtn.addEventListener('click', saveSettings);
    }

    // ====== 保存设置 ======
    function saveSettings() {
        const presetKey = elements.apiPreset.value;
        const preset = PRESETS[presetKey];

        // 合并端点
        const apiEndpoint = presetKey === 'custom'
            ? elements.apiEndpoint.value.trim()
            : (preset ? preset.apiEndpoint : elements.apiEndpoint.value.trim());

        // 合并模型
        const model = presetKey === 'custom'
            ? (elements.modelCustomInput.value.trim() || elements.modelSelect.value)
            : elements.modelSelect.value;

        // 合并提示词
        const persona = elements.promptPersona.value.trim();
        const format = elements.promptFormat.value.trim();
        const systemPrompt = persona + (persona && format ? '\n\n' : '') + format;

        // 读取预设
        const rp = elements._getReadPreset ? elements._getReadPreset() : 'standard';
        const rpVals = READ_PRESETS_MAP[rp];
        const fsVal = rpVals ? rpVals.fontSize : parseFloat(document.getElementById('readFontSize')?.value || 15);
        const lhVal = rpVals ? rpVals.lineHeight : parseFloat(document.getElementById('readLineHeight')?.value || 1.62);

        // 当前主题
        const uiThemeEl = document.querySelector('.theme-card.active');
        const annoThemeEl = document.querySelector('.anno-theme-card.active');
        const uiTheme = uiThemeEl ? uiThemeEl.dataset.theme : 'system';
        const annoTheme = annoThemeEl ? annoThemeEl.dataset.annoTheme : 'default';

        const settings = {
            apiEndpoint,
            apiKey: elements.apiKey.value.trim(),
            model,
            promptPersona: persona,
            promptFormat: format,
            systemPrompt,
            ttsEngine: elements.ttsEngine.value,
            ttsBrowserVoice: elements.ttsBrowserVoice.value,
            ttsRate: parseFloat(elements.ttsRate.value),
            ttsPitch: parseFloat(elements.ttsPitch.value),
            ttsApiEndpoint: elements.ttsApiEndpoint.value.trim(),
            ttsApiKey: elements.ttsApiKey.value.trim(),
            ttsApiModel: elements.ttsApiModel.value.trim(),
            ttsApiVoice: elements.ttsApiVoice.value.trim(),
            progressMode: elements.progressMode ? elements.progressMode.value : 'streaming',
            readPreset: rp,
            readFontSize: fsVal,
            readLineHeight: lhVal,
            uiTheme,
            annoTheme
        };

        chrome.storage.sync.set(settings, () => {
            // 通知 sidepanel 刷新颜色和主题
            const colors = ANNO_THEMES[annoTheme] || ANNO_THEMES.default;
            chrome.runtime.sendMessage({
                type: 'anno-theme-changed',
                colors,
                uiTheme
            }).catch(() => { });

            elements.saveStatus.textContent = '✅ 已保存';
            elements.saveStatus.classList.add('show');
            setTimeout(() => elements.saveStatus.classList.remove('show'), 2000);
        });
    }

    // ====== 启动 ======
    init();
})();
