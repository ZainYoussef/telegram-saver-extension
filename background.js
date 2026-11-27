let cachedBotToken = null;
let cachedChats = null;

async function getSettings() {
    if (cachedBotToken !== null && cachedChats !== null) {
        return { botToken: cachedBotToken, chats: cachedChats };
    }
    const r = await chrome.storage.local.get(['botToken', 'chats']);
    cachedBotToken = r.botToken || null;
    cachedChats = r.chats || [];
    return { botToken: cachedBotToken, chats: cachedChats };
}

chrome.storage.onChanged.addListener((changes) => {
    if (changes.botToken) cachedBotToken = changes.botToken.newValue || null;
    if (changes.chats) {
        cachedChats = changes.chats.newValue || [];
        buildContextMenus();
    }
});

let creatingOffscreen;
async function setupOffscreenDocument() {
    if (await chrome.offscreen.hasDocument()) return;
    if (creatingOffscreen) {
        await creatingOffscreen;
    } else {
        creatingOffscreen = chrome.offscreen.createDocument({
            url: 'offscreen.html',
            reasons: ['DOM_PARSER'],
            justification: 'Fetch images that require DOM/Canvas or have CORS issues'
        });
        await creatingOffscreen;
        creatingOffscreen = null;
    }
}

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.action === "rebuildContextMenus") {
        buildContextMenus();
        sendResponse({ success: true });
        return true;
    }

    if (request.action === "sendToTelegram") {
        (async () => {
            const { botToken, chats } = await getSettings();
            
            if (!botToken || !chats || chats.length === 0) {
                sendResponse({ success: false, error: "Missing Bot Token or Chats" });
                return;
            }

            const targetChatId = request.chatId || chats[0].id;

            // Handle Base64 payload directly (e.g., from generated blob urls in content.js)
            if (request.mediaData) {
                try {
                    const fetchRes = await fetch(request.mediaData);
                    const blob = await fetchRes.blob();
                    const formData = new FormData();
                    formData.append('chat_id', targetChatId);
                    if (request.mediaType === 'video') formData.append('document', blob, 'video.mp4');
                    else formData.append('photo', blob, 'image.jpg');

                    const tgUrl = `https://api.telegram.org/bot${botToken}/${request.mediaType === 'video' ? 'sendDocument' : 'sendPhoto'}`;
                    const tgRes = await fetch(tgUrl, { method: 'POST', body: formData, keepalive: true });
                    const tgJson = await tgRes.json();
                    
                    if (tgJson.ok) {
                        notifyActiveTab(request.mediaType === 'video' ? "Video sent successfully!" : "Image sent successfully!", "success");
                        sendResponse({ success: true });
                    } else {
                        throw new Error(tgJson.description);
                    }
                } catch(e) {
                    notifyActiveTab(`Failed: ${e.message}`, "error");
                    sendResponse({ success: false, error: e.message });
                }
                return;
            }

            if (!request.imageUrl) {
                sendResponse({ success: false, error: "No media provided" });
                return;
            }

            // PHASE 1: Zero-Bandwidth Direct URL Upload
            try {
                const endpoint = request.mediaType === 'video' ? 'sendDocument' : 'sendPhoto';
                const fieldName = request.mediaType === 'video' ? 'document' : 'photo';
                
                const fastPayload = {
                    chat_id: targetChatId,
                    [fieldName]: request.imageUrl
                };

                const tgResponse = await fetch(`https://api.telegram.org/bot${botToken}/${endpoint}`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(fastPayload),
                    keepalive: true
                });

                const tgResult = await tgResponse.json();

                if (tgResult.ok) {
                    notifyActiveTab(request.mediaType === 'video' ? "Video sent (Direct)!" : "Image sent (Direct)!", "success");
                    sendResponse({ success: true });
                    return;
                }
                
                // If direct URL fails, fall through to offscreen fallback
                console.log("Direct URL upload failed, falling back to Offscreen", tgResult.description);
            } catch (err) {
                console.log("Direct URL upload network error, falling back to Offscreen", err);
            }

            // PHASE 3: Offscreen Document Fallback
            try {
                await setupOffscreenDocument();
                const offscreenRes = await chrome.runtime.sendMessage({
                    action: "offscreenUpload",
                    url: request.imageUrl,
                    chatId: targetChatId,
                    mediaType: request.mediaType,
                    botToken: botToken
                });

                if (offscreenRes && offscreenRes.success) {
                    notifyActiveTab(request.mediaType === 'video' ? "Video sent (Fallback)!" : "Image sent (Fallback)!", "success");
                    sendResponse({ success: true });
                } else {
                    throw new Error(offscreenRes ? offscreenRes.error : "Unknown offscreen error");
                }
            } catch(e) {
                notifyActiveTab(`Failed: ${e.message}`, "error");
                sendResponse({ success: false, error: e.message });
            }
        })();
        return true;
    }
});

async function notifyActiveTab(message, type = 'success') {
    try {
        const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
        if (tabs && tabs.length > 0) {
            chrome.tabs.sendMessage(tabs[0].id, { action: "showToast", message, type }).catch(() => {});
        }
    } catch (e) {}
}

async function buildContextMenus() {
    const { chats } = await getSettings();
    chrome.contextMenus.removeAll(() => {
        if (!chats || chats.length === 0) return;

        if (chats.length === 1) {
            chrome.contextMenus.create({ id: `save-text-tg_${chats[0].id}`, title: "Send Selection", contexts: ["selection"] });
            chrome.contextMenus.create({ id: `save-page-tg_${chats[0].id}`, title: "Send Page URL", contexts: ["page"] });
            chrome.contextMenus.create({ id: `save-media-tg_${chats[0].id}`, title: "Send Media", contexts: ["image", "video"] });
        } else {
            chrome.contextMenus.create({ id: "save-text-tg-parent", title: "Send Selection...", contexts: ["selection"] });
            chrome.contextMenus.create({ id: "save-page-tg-parent", title: "Send Page URL...", contexts: ["page"] });
            chrome.contextMenus.create({ id: "save-media-tg-parent", title: "Send Media...", contexts: ["image", "video"] });

            chats.forEach(chat => {
                chrome.contextMenus.create({ id: `save-text-tg_${chat.id}`, parentId: "save-text-tg-parent", title: chat.name, contexts: ["selection"] });
                chrome.contextMenus.create({ id: `save-page-tg_${chat.id}`, parentId: "save-page-tg-parent", title: chat.name, contexts: ["page"] });
                chrome.contextMenus.create({ id: `save-media-tg_${chat.id}`, parentId: "save-media-tg-parent", title: chat.name, contexts: ["image", "video"] });
            });
        }
    });
}

chrome.runtime.onInstalled.addListener(() => buildContextMenus());
chrome.runtime.onStartup.addListener(() => buildContextMenus());

async function sendTextMessageToTelegram(text, specificChatId) {
    const { botToken, chats } = await getSettings();
    const targetChatId = specificChatId || (chats && chats.length > 0 ? chats[0].id : null);

    if (!botToken || !targetChatId) return false;

    try {
        const tgResponse = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ chat_id: targetChatId, text: text, disable_web_page_preview: false }),
            keepalive: true
        });
        const tgResult = await tgResponse.json();
        if (tgResult.ok) notifyActiveTab("Text sent successfully!", "success");
        else notifyActiveTab(`Failed: ${tgResult.description}`, "error");
        return tgResult.ok;
    } catch (error) {
        notifyActiveTab("Failed to send text", "error");
        return false;
    }
}

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
    let action = info.menuItemId;
    let chatId = null;

    if (action.includes('_')) {
        const separatorIndex = action.indexOf('_');
        chatId = action.substring(separatorIndex + 1);
        action = action.substring(0, separatorIndex);
    } else if (action.endsWith("-parent")) return;

    if (action === "save-text-tg") {
        await sendTextMessageToTelegram(`"${info.selectionText}"\n\nSource: ${info.pageUrl}`, chatId);
    } else if (action === "save-page-tg") {
        await sendTextMessageToTelegram(`${tab.title}\n${info.pageUrl}`, chatId);
    } else if (action === "save-media-tg") {
        chrome.tabs.sendMessage(tab.id, { action: "sendMediaUrl", url: info.srcUrl, mediaType: info.mediaType, chatId: chatId });
    }
});

chrome.commands.onCommand.addListener((command) => {
    if (command === "send_hovered_image") {
        chrome.tabs.query({active: true, currentWindow: true}, (tabs) => {
            if (tabs && tabs.length > 0) chrome.tabs.sendMessage(tabs[0].id, {action: "triggerSend"});
        });
    }
});
