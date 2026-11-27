let winWidth = window.innerWidth;
let winHeight = window.innerHeight;
window.addEventListener('resize', () => {
    winWidth = window.innerWidth;
    winHeight = window.innerHeight;
}, { passive: true });

function showNotification(message, type = 'success') {
    const toast = document.createElement('div');
    toast.className = `tg-saver-toast ${type}`;
    toast.textContent = message;
    document.body.appendChild(toast);
    requestAnimationFrame(() => toast.classList.add('show'));
    setTimeout(() => {
        toast.classList.remove('show');
        setTimeout(() => toast.remove(), 150);
    }, 3000);
}

const icons = {
    idle: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" style="flex-shrink:0"><line x1="22" y1="2" x2="11" y2="13"></line><polygon points="22 2 15 22 11 13 2 9 22 2"></polygon></svg>`,
    sending: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" style="flex-shrink:0; transform-origin: center center"><path d="M21 12a9 9 0 1 1-6.219-8.56"><animateTransform attributeName="transform" type="rotate" from="0 12 12" to="360 12 12" dur="1s" repeatCount="indefinite"/></path></svg>`,
    sent: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" style="flex-shrink:0"><polyline points="20 6 9 17 4 12"></polyline></svg>`,
    failed: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" style="flex-shrink:0"><circle cx="12" cy="12" r="10"></circle><line x1="15" y1="9" x2="9" y2="15"></line><line x1="9" y1="9" x2="15" y2="15"></line></svg>`
};

let saveBtn = null;
let currentImageElement = null;
const imageStates = new WeakMap();

let minImageSize = 100;
let savedChats = [];
let askBeforeSend = false;

chrome.storage.local.get(['minSize', 'chats', 'askBeforeSend'], (r) => {
    if (r.minSize) minImageSize = parseInt(r.minSize);
    if (r.chats) savedChats = r.chats;
    if (r.askBeforeSend !== undefined) askBeforeSend = r.askBeforeSend;
});
chrome.storage.onChanged.addListener((c) => {
    if (c.minSize) minImageSize = parseInt(c.minSize.newValue);
    if (c.chats) savedChats = c.chats.newValue;
    if (c.askBeforeSend) askBeforeSend = c.askBeforeSend.newValue;
});

let activeChatMenu = null;
function removeChatMenu() {
    if (activeChatMenu) {
        activeChatMenu.classList.remove('show');
        const m = activeChatMenu;
        activeChatMenu = null;
        setTimeout(() => m.remove(), 150);
    }
}

function handleSaveClick(e) {
    if (!currentImageElement) return;
    e.stopPropagation();

    if (askBeforeSend && savedChats.length > 1) {
        if (activeChatMenu) return;
        activeChatMenu = document.createElement('div');
        activeChatMenu.className = 'tg-saver-menu';

        const rect = saveBtn.getBoundingClientRect();
        let top = rect.bottom + 8;
        let left = rect.left;
        if (top + 200 > winHeight) top = rect.top - 204;
        if (left + 120 > winWidth) left = winWidth - 124;

        activeChatMenu.style.top = `${top}px`;
        activeChatMenu.style.left = `${left}px`;

        const frag = document.createDocumentFragment();
        for (let i = 0; i < savedChats.length; i++) {
            const chat = savedChats[i];
            const btn = document.createElement('button');
            btn.className = 'tg-saver-option';
            btn.innerText = chat.name || 'Default Chat';
            btn.style.transitionDelay = `${i * 0.05}s`;
            btn.onclick = (ev) => {
                ev.stopPropagation();
                removeChatMenu();
                sendImageToTelegram(currentImageElement, chat.id);
            };
            frag.appendChild(btn);
        }
        activeChatMenu.appendChild(frag);
        document.body.appendChild(activeChatMenu);
        requestAnimationFrame(() => activeChatMenu.classList.add('show'));
    } else {
        sendImageToTelegram(currentImageElement, savedChats.length > 0 ? savedChats[0].id : null);
    }
}

function initSaveBtn() {
    if (saveBtn) return;
    saveBtn = document.createElement('button');
    saveBtn.className = 'tg-saver-btn';
    saveBtn.innerHTML = `${icons.idle}<span>Save</span>`;
    saveBtn.addEventListener('click', handleSaveClick);
    document.body.appendChild(saveBtn);
}

function updateButtonTextForImage(img) {
    if (!img || !saveBtn) return;
    const state = imageStates.get(img) || 'idle';
    if (state === 'idle') saveBtn.innerHTML = `${icons.idle}<span>Save</span>`;
    else if (state === 'sending') saveBtn.innerHTML = `${icons.sending}`;
    else if (state === 'sent') saveBtn.innerHTML = `${icons.sent}<span>Sent!</span>`;
    else if (state === 'failed') saveBtn.innerHTML = `${icons.failed}<span>Failed</span>`;
}

// Zero-overhead scroll tracking
const io = new IntersectionObserver((entries) => {
    for (const entry of entries) {
        if (!entry.isIntersecting) {
            if (entry.target === currentImageElement && saveBtn && !activeChatMenu) {
                saveBtn.classList.remove('visible');
            }
        }
    }
}, { threshold: 0.1 });

let hoverRafId = null;
function handleMouseOver(e) {
    const t = e.target;
    if (t.tagName === 'IMG' || t.tagName === 'VIDEO') {
        const w = t.width || t.videoWidth || 0;
        const h = t.height || t.videoHeight || 0;
        if (w > 0 && (w < minImageSize || h < minImageSize)) return;

        if (hoverRafId) cancelAnimationFrame(hoverRafId);
        
        hoverRafId = requestAnimationFrame(() => {
            const rect = t.getBoundingClientRect();
            if (rect.width < minImageSize || rect.height < minImageSize) return;

            if (currentImageElement && currentImageElement !== t) {
                io.unobserve(currentImageElement);
            }
            
            currentImageElement = t;
            io.observe(currentImageElement);
            
            if (!saveBtn) initSaveBtn();
            updateButtonTextForImage(t);
            saveBtn.style.top = `${rect.top + 12}px`;
            saveBtn.style.left = `${rect.left + 12}px`;
            saveBtn.classList.add('visible');
        });
    }
}

function handleMouseOut(e) {
    if (!currentImageElement || !saveBtn || !saveBtn.classList.contains('visible') || activeChatMenu) return;
    if ((imageStates.get(currentImageElement) || 'idle') !== 'idle') return;

    const t = e.target;
    if (t === currentImageElement || t === saveBtn || saveBtn.contains(t)) {
        const entering = e.relatedTarget;
        if (!entering) { saveBtn.classList.remove('visible'); return; }
        if (entering !== currentImageElement && entering !== saveBtn && !saveBtn.contains(entering)) {
            saveBtn.classList.remove('visible');
        }
    }
}

function handleDocClick(e) {
    const t = e.target;
    const isBtn = saveBtn && (saveBtn.contains(t) || t === saveBtn);
    const isMenu = activeChatMenu && (activeChatMenu.contains(t) || t === activeChatMenu);
    if (!isBtn && !isMenu && t.tagName !== 'IMG' && t.tagName !== 'VIDEO') {
        if (saveBtn) saveBtn.classList.remove('visible');
        removeChatMenu();
    }
}

document.addEventListener('mouseover', handleMouseOver, { passive: true, capture: true });
document.addEventListener('mouseout', handleMouseOut, { passive: true, capture: true });
document.addEventListener('click', handleDocClick);

function getBestUrl(img) {
    let src = img.currentSrc || img.src;
    if (img.tagName === 'VIDEO') return src;

    const hostname = window.location.hostname;

    // 1. Twitter / X (Force true original resolution)
    if (hostname.includes('twitter.com') || hostname.includes('x.com')) {
        if (src.includes('name=')) return src.replace(/name=[^&]+/, 'name=orig');
    }
    // 2. Reddit (Bypass preview compressed formats)
    if (hostname.includes('reddit.com') && src.includes('preview.redd.it')) {
        return src.replace('preview.redd.it', 'i.redd.it').split('?')[0];
    }
    // 3. Shopify / E-commerce (Remove resize parameters)
    if (src.includes('_100x') || src.includes('_200x') || src.includes('_400x')) {
        return src.replace(/_\d+x\d+(?=\.(jpg|png|webp))/, '');
    }

    let best = src;
    let maxW = -1;
    function parseSrcset(srcset) {
        if (!srcset) return;
        const parts = srcset.split(',');
        for (let i = 0; i < parts.length; i++) {
            const p = parts[i].trim().split(/\s+/);
            const w = parseInt(p[1]) || 0;
            if (w > maxW) { maxW = w; best = p[0]; }
        }
    }

    const picture = img.closest('picture');
    if (picture) {
        const sources = picture.getElementsByTagName('source');
        for (let i = 0; i < sources.length; i++) {
            parseSrcset(sources[i].getAttribute('srcset'));
            parseSrcset(sources[i].getAttribute('data-srcset'));
        }
    }
    parseSrcset(img.getAttribute('srcset'));
    parseSrcset(img.getAttribute('data-srcset'));

    if (maxW < 1000) {
        const attrs = ['data-src', 'data-original', 'data-highres', 'data-large', 'data-zoom-src', 'data-full-url', 'data-url'];
        for (let i = 0; i < attrs.length; i++) {
            const val = img.getAttribute(attrs[i]);
            if (val && val.length > 5) {
                best = val;
                break;
            }
        }
    }
    return best;
}

async function getBase64Media(url) {
    const res = await fetch(url);
    const blob = await res.blob();
    return new Promise((resolve, reject) => {
        const r = new FileReader();
        r.onloadend = () => resolve(r.result);
        r.onerror = reject;
        r.readAsDataURL(blob);
    });
}

function handleSendResponse(img, response) {
    if (chrome.runtime.lastError) {
        imageStates.set(img, 'failed');
        showNotification("Extension communication error.", "error");
    } else if (response && response.success) {
        imageStates.set(img, 'sent');
    } else {
        imageStates.set(img, 'failed');
    }
    if (currentImageElement === img) updateButtonTextForImage(img);
    setTimeout(() => {
        imageStates.set(img, 'idle');
        if (currentImageElement === img) updateButtonTextForImage(img);
    }, 2500);
}

async function sendImageToTelegram(img, chatId) {
    if (!img) return;
    imageStates.set(img, 'sending');
    updateButtonTextForImage(img);

    let url = getBestUrl(img);
    if (!url) return;
    if (url.startsWith('/')) url = window.location.origin + url;

    try {
        if (chrome.runtime && !!chrome.runtime.sendMessage) {
            if (url.startsWith('blob:') || url.startsWith('data:')) {
                const b64 = await getBase64Media(url);
                chrome.runtime.sendMessage({ action: "sendToTelegram", mediaData: b64, mediaType: img.tagName === 'VIDEO' ? 'video' : 'image', chatId: chatId }, (r) => handleSendResponse(img, r));
                return;
            }

            chrome.runtime.sendMessage({ action: "sendToTelegram", imageUrl: url, mediaType: img.tagName === 'VIDEO' ? 'video' : 'image', chatId: chatId }, (res) => {
                handleSendResponse(img, res);
            });
        }
    } catch (e) {
        handleSendResponse(img, { success: false });
    }
}

chrome.runtime.onMessage.addListener((req) => {
    if (req.action === "triggerSend" && currentImageElement && saveBtn && saveBtn.classList.contains('visible')) {
        sendImageToTelegram(currentImageElement, savedChats.length > 0 ? savedChats[0].id : null);
    } else if (req.action === "sendMediaUrl") {
        const m = document.createElement(req.mediaType === 'video' ? 'video' : 'img');
        m.src = req.url;
        sendImageToTelegram(m, req.chatId);
    } else if (req.action === "showToast") {
        showNotification(req.message, req.type);
    }
});
