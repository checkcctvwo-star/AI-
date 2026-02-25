/* ============================================
   AI 语法老师 — Content Script
   YouTube 字幕抓取 · 视频控制 · 静默捕获 Toast
   ============================================ */

(function () {
    'use strict';

    if (window.__aiGrammarTutorInjected) return;
    window.__aiGrammarTutorInjected = true;

    // ====== 消息监听 ======
    chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
        switch (message.type) {
            case 'capture-subtitle': {
                const result = captureCurrentSubtitle();
                chrome.runtime.sendMessage({ type: 'subtitle-captured', data: result });
                sendResponse({ success: true });
                break;
            }

            case 'capture-subtitle-silent': {
                // 静默捕获 → 发回 background 做队列处理
                const result = captureCurrentSubtitle();
                chrome.runtime.sendMessage({ type: 'subtitle-captured-silent', data: result });
                sendResponse({ success: true });
                break;
            }

            case 'show-toast': {
                showDynamicToast(message.success, message.subtitle || '', message.timestamp || '');
                sendResponse({ success: true });
                break;
            }

            case 'pause-video':
                pauseVideo();
                sendResponse({ success: true });
                break;

            case 'resume-video':
                resumeVideo();
                sendResponse({ success: true });
                break;
        }
    });

    // ====== 字幕抓取 ======
    function captureCurrentSubtitle() {
        const subtitleSegments = document.querySelectorAll('.ytp-caption-segment');
        let subtitleText = '';

        if (subtitleSegments.length > 0) {
            subtitleText = Array.from(subtitleSegments)
                .map(seg => seg.textContent.trim())
                .filter(t => t.length > 0)
                .join(' ');
        }

        if (!subtitleText) {
            const captionWindow = document.querySelector('.caption-window');
            if (captionWindow) subtitleText = captionWindow.textContent.trim();
        }

        if (!subtitleText) {
            const container = document.querySelector('.ytp-caption-window-container');
            if (container) subtitleText = container.textContent.trim();
        }

        const titleEl = document.querySelector('h1.ytd-watch-metadata yt-formatted-string, h1.title');
        const videoTitle = titleEl ? titleEl.textContent.trim() : '';

        const video = document.querySelector('video');
        const currentTime = video ? formatTime(video.currentTime) : '';

        return {
            subtitle: subtitleText,
            videoTitle: videoTitle,
            timestamp: currentTime,
            capturedAt: Date.now(),
            hasSubtitle: subtitleText.length > 0
        };
    }

    // ====== 视频控制 ======
    function pauseVideo() {
        const video = document.querySelector('video');
        if (video && !video.paused) video.pause();
    }

    function resumeVideo() {
        const video = document.querySelector('video');
        if (video && video.paused) video.play();
    }

    function formatTime(seconds) {
        const m = Math.floor(seconds / 60);
        const s = Math.floor(seconds % 60);
        return `${m}:${s.toString().padStart(2, '0')}`;
    }

    // ====================================================
    //  Dynamic Island Toast — 右边框向左弹出
    //  iOS 灵动岛同款弹性曲线
    // ====================================================

    let toastEl = null;
    let toastHideTimer = null;
    let toastCollapseTimer = null;

    function injectToastStyles() {
        if (document.getElementById('__ai-toast-styles')) return;
        const style = document.createElement('style');
        style.id = '__ai-toast-styles';
        style.textContent = `
            #__ai-grammar-toast {
                position: fixed;
                top: 20px;
                right: 0;
                z-index: 2147483647;
                pointer-events: none;
                font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', 'Microsoft YaHei', 'PingFang SC', sans-serif;
                -webkit-font-smoothing: antialiased;
            }

            #__ai-grammar-toast .toast-inner {
                position: relative;
                right: 0;
                background: rgba(22, 22, 24, 0.92);
                backdrop-filter: blur(28px) saturate(180%);
                -webkit-backdrop-filter: blur(28px) saturate(180%);
                border-radius: 20px 0 0 20px;
                padding: 10px 18px 10px 14px;
                display: flex;
                align-items: center;
                gap: 10px;
                min-width: 52px;
                max-width: 260px;
                overflow: hidden;
                box-shadow:
                    -4px 0 24px rgba(0,0,0,0.35),
                    inset 0 0 0 0.5px rgba(255,255,255,0.1);
                /* 初始：收缩成小胶囊，隐藏在右边 */
                transform: translateX(110%);
                transition: none;
                will-change: transform, max-width, border-radius;
            }

            /* 阶段1：弹入 —— 弹性弹出 */
            #__ai-grammar-toast.toast-enter .toast-inner {
                transform: translateX(0);
                transition:
                    transform 0.52s cubic-bezier(0.34, 1.56, 0.64, 1);
            }

            /* 阶段2：展开 —— 展开全宽显示内容 */
            #__ai-grammar-toast.toast-expand .toast-inner {
                transform: translateX(0);
                transition:
                    max-width 0.36s cubic-bezier(0.34, 1.4, 0.64, 1),
                    border-radius 0.36s ease;
            }

            /* 阶段3：收起 —— 先收缩再滑走 */
            #__ai-grammar-toast.toast-collapse .toast-inner {
                max-width: 52px !important;
                border-radius: 20px 0 0 20px;
                transition:
                    max-width 0.3s cubic-bezier(0.4, 0, 0.2, 1),
                    border-radius 0.3s ease;
            }
            #__ai-grammar-toast.toast-exit .toast-inner {
                transform: translateX(110%);
                transition:
                    transform 0.38s cubic-bezier(0.4, 0, 1, 1);
            }

            /* 图标圆 */
            .toast-icon {
                width: 28px;
                height: 28px;
                border-radius: 50%;
                display: flex;
                align-items: center;
                justify-content: center;
                font-size: 14px;
                flex-shrink: 0;
            }
            .toast-icon-ok  { background: linear-gradient(135deg, #7c5cfc, #6366f1); }
            .toast-icon-err { background: linear-gradient(135deg, #ef4444, #f97316); }

            /* 文字区 */
            .toast-text {
                display: flex;
                flex-direction: column;
                gap: 1px;
                overflow: hidden;
                opacity: 0;
                transform: translateX(6px);
                transition: opacity 0.22s ease 0.2s, transform 0.22s ease 0.2s;
                white-space: nowrap;
            }
            #__ai-grammar-toast.toast-expand .toast-text,
            #__ai-grammar-toast.toast-visible .toast-text {
                opacity: 1;
                transform: translateX(0);
            }

            .toast-label {
                font-size: 11px;
                font-weight: 700;
                color: rgba(255,255,255,0.5);
                letter-spacing: 0.5px;
                text-transform: uppercase;
            }
            .toast-subtitle {
                font-size: 13px;
                font-weight: 600;
                color: #ffffff;
                letter-spacing: -0.2px;
                overflow: hidden;
                text-overflow: ellipsis;
                max-width: 200px;
            }
            .toast-err-label {
                font-size: 11px;
                font-weight: 700;
                color: rgba(255,255,255,0.5);
                letter-spacing: 0.5px;
            }
            .toast-err-msg {
                font-size: 13px;
                font-weight: 600;
                color: #fca5a5;
            }
        `;
        document.head.appendChild(style);
    }

    function showDynamicToast(success, subtitle, timestamp) {
        injectToastStyles();

        // 清除之前的定时器
        clearTimeout(toastHideTimer);
        clearTimeout(toastCollapseTimer);

        // 移除旧 toast
        if (toastEl) {
            toastEl.remove();
            toastEl = null;
        }

        // 构建内容
        const iconHtml = success
            ? `<div class="toast-icon toast-icon-ok">🎓</div>`
            : `<div class="toast-icon toast-icon-err">⚠️</div>`;

        const truncated = success && subtitle
            ? (subtitle.length > 36 ? subtitle.slice(0, 36) + '…' : subtitle)
            : '';

        const textHtml = success
            ? `<div class="toast-text">
                 <span class="toast-label">✓ 已添加解析${timestamp ? ' · ' + timestamp : ''}</span>
                 <span class="toast-subtitle">${escapeHtml(truncated)}</span>
               </div>`
            : `<div class="toast-text">
                 <span class="toast-err-label">未检测到字幕</span>
                 <span class="toast-err-msg">请先开启 CC 字幕</span>
               </div>`;

        // 创建 toast 容器
        toastEl = document.createElement('div');
        toastEl.id = '__ai-grammar-toast';
        toastEl.innerHTML = `
            <div class="toast-inner" style="max-width:52px; border-radius:20px 0 0 20px;">
                ${iconHtml}
                ${textHtml}
            </div>
        `;
        document.documentElement.appendChild(toastEl);

        const inner = toastEl.querySelector('.toast-inner');

        // 动画时间线：
        // T+0ms:    translateX(110%) → 设为初始隐藏
        // T+20ms:   添加 toast-enter → 弹性弹入（0.52s）
        // T+600ms:  展开 max-width 显示文字
        // T+3800ms: 收起 max-width
        // T+4200ms: 滑出到右边

        requestAnimationFrame(() => {
            // 阶段1：弹入
            requestAnimationFrame(() => {
                toastEl.classList.add('toast-enter');

                // 阶段2：展开
                setTimeout(() => {
                    toastEl.classList.remove('toast-enter');
                    toastEl.classList.add('toast-expand');
                    inner.style.maxWidth = success ? '280px' : '220px';

                    // 阶段3：保持可见
                    setTimeout(() => {
                        toastEl.classList.add('toast-visible');
                    }, 50);

                    // 阶段4：收缩
                    toastCollapseTimer = setTimeout(() => {
                        toastEl.classList.remove('toast-expand', 'toast-visible');
                        toastEl.classList.add('toast-collapse');
                        inner.style.maxWidth = '52px';

                        // 阶段5：滑出
                        setTimeout(() => {
                            toastEl.classList.remove('toast-collapse');
                            toastEl.classList.add('toast-exit');

                            setTimeout(() => {
                                if (toastEl) { toastEl.remove(); toastEl = null; }
                            }, 420);
                        }, 320);

                    }, 3000);

                }, 480);
            });
        });
    }

    function escapeHtml(text) {
        return text
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    console.log('[AI语法老师] Content script 已注入 YouTube');
})();
