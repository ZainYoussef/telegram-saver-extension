((ns) => {
    const MAX_LOCAL_IMAGE_BYTES = 10 * 1024 * 1024;
    const MAX_LOCAL_VIDEO_BYTES = 50 * 1024 * 1024;

    const SHADOW_STYLES = `
        :host {
            all: initial;
        }
        .tg-root {
            --tg-bg: rgba(255, 255, 255, 0.96);
            --tg-surface: #ffffff;
            --tg-border: rgba(15, 23, 42, 0.12);
            --tg-text: #1c2127;
            --tg-muted: #5c6672;
            --tg-hover: #f1f5f9;
            --tg-accent: #0088cc;
            --tg-success: #1f883d;
            --tg-danger: #cf222e;
            --tg-shadow: 0 4px 14px rgba(0, 0, 0, 0.14);
            font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
            font-size: 13px;
            line-height: 1.3;
        }
        @media (prefers-color-scheme: dark) {
            .tg-root {
                --tg-bg: rgba(24, 28, 34, 0.96);
                --tg-surface: #181c22;
                --tg-border: rgba(255, 255, 255, 0.14);
                --tg-text: #e6edf3;
                --tg-muted: #919ba7;
                --tg-hover: #252b35;
                --tg-accent: #2aabee;
                --tg-success: #3fb950;
                --tg-danger: #f85149;
                --tg-shadow: 0 6px 18px rgba(0, 0, 0, 0.42);
            }
        }
        .tg-save-btn {
            position: fixed;
            top: 0;
            left: 0;
            z-index: 2147483646;
            height: 34px;
            padding: 0 11px;
            border-radius: 8px;
            border: 1px solid var(--tg-border);
            background: var(--tg-bg);
            color: var(--tg-text);
            box-shadow: var(--tg-shadow);
            display: inline-flex;
            align-items: center;
            gap: 6px;
            font-family: inherit;
            font-size: 12px;
            font-weight: 600;
            cursor: pointer;
            user-select: none;
            opacity: 0;
            pointer-events: none;
            transition: opacity 0.12s ease, background-color 0.12s ease;
        }
        .tg-save-btn.visible {
            opacity: 1;
            pointer-events: auto;
        }
        .tg-save-btn:hover {
            background: var(--tg-hover);
        }
        .tg-save-btn[data-state="sent"] {
            color: var(--tg-success);
        }
        .tg-save-btn[data-state="failed"],
        .tg-save-btn[data-state="unknown"] {
            color: var(--tg-danger);
        }
        .tg-spin {
            animation: tgSpin 0.9s linear infinite;
        }
        @keyframes tgSpin {
            to { transform: rotate(360deg); }
        }
        .tg-menu {
            position: fixed;
            top: 0;
            left: 0;
            z-index: 2147483647;
            min-width: 170px;
            max-width: 240px;
            padding: 6px;
            border-radius: 8px;
            border: 1px solid var(--tg-border);
            background: var(--tg-surface);
            color: var(--tg-text);
            box-shadow: var(--tg-shadow);
            display: flex;
            flex-direction: column;
            gap: 2px;
            opacity: 0;
            pointer-events: none;
            transition: opacity 0.1s ease;
        }
        .tg-menu.show {
            opacity: 1;
            pointer-events: auto;
        }
        .tg-menu-header {
            padding: 4px 8px 6px;
            font-size: 11px;
            font-weight: 700;
            letter-spacing: 0.04em;
            text-transform: uppercase;
            color: var(--tg-muted);
        }
        .tg-menu-item {
            width: 100%;
            text-align: left;
            padding: 7px 10px;
            border: none;
            border-radius: 6px;
            background: transparent;
            color: var(--tg-text);
            font-family: inherit;
            font-size: 13px;
            font-weight: 500;
            cursor: pointer;
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
        }
        .tg-menu-item:hover,
        .tg-menu-item:focus-visible {
            background: var(--tg-hover);
            outline: none;
        }
        .tg-toast {
            position: fixed;
            bottom: 20px;
            right: 20px;
            z-index: 2147483647;
            padding: 9px 14px;
            border-radius: 8px;
            color: #fff;
            font-size: 13px;
            font-weight: 500;
            box-shadow: var(--tg-shadow);
            opacity: 0;
            pointer-events: none;
            transition: opacity 0.15s ease;
        }
        .tg-toast.show {
            opacity: 1;
        }
        .tg-toast.success {
            background: var(--tg-success);
        }
        .tg-toast.error {
            background: var(--tg-danger);
        }
        @media (prefers-reduced-motion: reduce) {
            .tg-save-btn,
            .tg-menu,
            .tg-toast {
                transition-duration: 0.01ms !important;
            }
            .tg-spin {
                animation: none !important;
            }
        }
    `;

    let config = {
        minSize: 100,
        chats: [],
        defaultChatId: null,
        askBeforeSend: true
    };

    const host = document.createElement('div');
    host.setAttribute('data-tg-saver-host', '');
    const shadow = host.attachShadow({ mode: 'closed' });

    const styleEl = document.createElement('style');
    styleEl.textContent = SHADOW_STYLES;
    const rootEl = document.createElement('div');
    rootEl.className = 'tg-root';
    shadow.append(styleEl, rootEl);

    function mountHost() {
        const parent = document.documentElement || document.body;
        if (parent && !host.isConnected) {
            parent.appendChild(host);
        }
    }
    mountHost();

    const notifier = ns.notificationController.createNotificationController(rootEl);

    let menuController = null;
    const overlay = ns.overlayController.createOverlayController(rootEl, {
        isMenuOpen: () => Boolean(menuController && menuController.isOpen()),
        onActivate: (img, anchorRect) => {
            const state = overlay.getElementState(img);
            if (state === 'resolving' || state === 'sending') return;

            if (config.askBeforeSend && config.chats.length > 1) {
                const resolved = ns.imageResolver.resolveMedia(img);
                if (!resolved.ok) {
                    finalizeState(img, 'failed');
                    notifier.show(resolved.error || 'Could not resolve image URL', 'error');
                    return;
                }
                menuController.open({
                    anchorRect,
                    chats: config.chats,
                    context: { element: img, resolved }
                });
                return;
            }

            const targetChatId = config.defaultChatId || (config.chats[0]?.id ?? null);
            sendImage(img, targetChatId);
        }
    });

    menuController = ns.destinationMenu.createDestinationMenu(rootEl, {
        onSelect: (capturedContext, chatId) => {
            sendImage(capturedContext.element, chatId, capturedContext.resolved);
        }
    });

    const detector = ns.imageDetector.createImageDetector({
        getMinSize: () => config.minSize || 100,
        onHoverEligible: (el) => {
            if (!menuController.isOpen()) {
                overlay.showForElement(el);
            }
        },
        onHoverLeave: (el) => {
            if (menuController.isOpen()) return;
            if (overlay.getElementState(el) !== 'idle') return;
            overlay.hide();
        },
        isOverlayTarget: (target) => target === host || overlay.isButtonTarget(target) || menuController.containsTarget(target)
    });

    document.addEventListener('pointerdown', (e) => {
        if (!e.isTrusted) return;
        const path = e.composedPath ? e.composedPath() : [];
        if (path.includes(host)) return;
        if (menuController.isOpen()) {
            menuController.close();
        }
        const t = e.target;
        if (t && t.tagName !== 'IMG' && t.tagName !== 'VIDEO') {
            overlay.hide();
            detector.clearActive();
        }
    }, { capture: true, passive: true });

    document.addEventListener('keydown', (e) => {
        if (e.isTrusted && e.key === 'Escape' && menuController.isOpen()) {
            menuController.close();
        }
    });

    function finalizeState(img, state) {
        overlay.setElementState(img, state);
        setTimeout(() => {
            if (overlay.getElementState(img) === state) {
                overlay.setElementState(img, 'idle');
            }
        }, 2500);
    }

    async function readLocalMediaAsDataUrl(url, mediaType) {
        const maxBytes = mediaType === 'video' ? MAX_LOCAL_VIDEO_BYTES : MAX_LOCAL_IMAGE_BYTES;
        const res = await fetch(url);
        const blob = await res.blob();
        if (blob.size === 0) throw new Error('Local media is empty');
        if (blob.size > maxBytes) {
            throw new Error(`Local media exceeds ${Math.round(maxBytes / (1024 * 1024))} MB limit`);
        }
        return new Promise((resolve, reject) => {
            const r = new FileReader();
            r.onloadend = () => resolve(r.result);
            r.onerror = () => reject(new Error('Failed to read local media'));
            r.readAsDataURL(blob);
        });
    }

    async function sendImage(img, chatId, preResolved = null) {
        if (!img) return;
        const cur = overlay.getElementState(img);
        if (cur === 'resolving' || cur === 'sending') return;

        overlay.setElementState(img, 'resolving');
        try {
            const resolved = preResolved || ns.imageResolver.resolveMedia(img);
            if (!resolved || !resolved.ok) {
                finalizeState(img, 'failed');
                notifier.show(resolved?.error || 'Could not resolve media URL', 'error');
                return;
            }

            overlay.setElementState(img, 'sending');
            const requestId = (typeof crypto !== 'undefined' && crypto.randomUUID)
                ? crypto.randomUUID()
                : `${Date.now()}-${Math.random().toString(36).slice(2)}`;

            const payload = {
                chatId,
                mediaType: resolved.mediaType,
                width: resolved.naturalWidth || 0,
                height: resolved.naturalHeight || 0
            };

            if (resolved.isLocalData) {
                payload.mediaData = await readLocalMediaAsDataUrl(resolved.url, resolved.mediaType);
            } else {
                payload.imageUrl = resolved.url;
            }

            chrome.runtime.sendMessage(
                { action: 'sendImage', requestId, payload },
                (response) => {
                    payload.mediaData = null;
                    if (chrome.runtime.lastError) {
                        finalizeState(img, 'unknown');
                        notifier.show('Upload status unknown. Check Telegram before retrying.', 'error');
                        return;
                    }
                    finalizeState(img, response && response.success ? 'sent' : 'failed');
                }
            );
        } catch (err) {
            finalizeState(img, 'failed');
            notifier.show(err?.message || 'Failed to send media', 'error');
        }
    }

    // Load sanitized config via background (botToken is never exposed to content scripts)
    chrome.runtime.sendMessage({ action: 'getContentConfig' }, (res) => {
        if (!chrome.runtime.lastError && res && res.success && res.config) {
            config = res.config;
        }
    });

    chrome.runtime.onMessage.addListener((req) => {
        if (!req || typeof req.action !== 'string') return;
        if (req.action === 'contentConfigUpdated' && req.config) {
            config = req.config;
        } else if (req.action === 'triggerSend') {
            const el = overlay.getCurrentElement();
            if (el && overlay.isVisible()) {
                const targetChatId = config.defaultChatId || (config.chats[0]?.id ?? null);
                sendImage(el, targetChatId);
            }
        } else if (req.action === 'sendMediaUrl' && req.url) {
            const isVideo = req.mediaType === 'video';
            sendImage(
                { tagName: isVideo ? 'VIDEO' : 'IMG', currentSrc: req.url, src: req.url },
                req.chatId || config.defaultChatId || (config.chats[0]?.id ?? null),
                {
                    ok: true,
                    url: req.url,
                    mediaType: isVideo ? 'video' : 'image',
                    source: 'contextMenu',
                    isOriginal: false,
                    isLocalData: req.url.startsWith('blob:') || req.url.startsWith('data:'),
                    naturalWidth: 0,
                    naturalHeight: 0
                }
            );
        } else if (req.action === 'showToast' && req.message) {
            notifier.show(req.message, req.type);
        }
    });
})(globalThis.__tgSaver = globalThis.__tgSaver || {});

