chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.action === "rebuildContextMenus") {
        buildContextMenus();
        sendResponse({ success: true });
        return true;
    }

    if (request.action === "sendToTelegram") {
        // Get the saved Bot Token and Chats
        chrome.storage.local.get(['botToken', 'chats'], async (settings) => {
            if (!settings.botToken || !settings.chats || settings.chats.length === 0) {
                sendResponse({ success: false, error: "Missing Bot Token or Chats" });
                return;
            }

            // Use requested chatId, or default to the first one saved
            const targetChatId = request.chatId || settings.chats[0].id;

            try {
                // 1. Download the image silently in the background
                const imageResponse = await fetch(request.imageUrl);
                const imageBlob = await imageResponse.blob();

                // 2. Package it up for Telegram
                const formData = new FormData();
                formData.append('chat_id', targetChatId);
                formData.append('photo', imageBlob, 'image.jpg');

                // 3. Send to Telegram API
                const telegramUrl = `https://api.telegram.org/bot${settings.botToken}/sendPhoto`;
                const tgResponse = await fetch(telegramUrl, {
                    method: 'POST',
                    body: formData
                });

                const tgResult = await tgResponse.json();

                if (tgResult.ok) {
                    sendResponse({ success: true });
                } else {
                    sendResponse({ success: false, error: tgResult.description });
                }

            } catch (error) {
                sendResponse({ success: false, error: error.toString() });
            }
        });

        // Return true to keep the message channel open for the async response
        return true;
    }
});

// Setting up dynamic context menus based on saved chats
function buildContextMenus() {
    chrome.contextMenus.removeAll(() => {
        chrome.storage.local.get(['chats'], (result) => {
            const chats = result.chats || [];
            if (chats.length === 0) return;

            if (chats.length === 1) {
                // Only one chat, no need for submenus
                chrome.contextMenus.create({
                    id: `save-text-tg_${chats[0].id}`,
                    title: "Send Selection to Telegram",
                    contexts: ["selection"]
                });
                chrome.contextMenus.create({
                    id: `save-page-tg_${chats[0].id}`,
                    title: "Send Page URL to Telegram",
                    contexts: ["page"]
                });
            } else {
                // Multiple chats, create parent menus and child chat menus
                chrome.contextMenus.create({ id: "save-text-tg-parent", title: "Send Selection to Telegram...", contexts: ["selection"] });
                chrome.contextMenus.create({ id: "save-page-tg-parent", title: "Send Page URL to Telegram...", contexts: ["page"] });

                chats.forEach(chat => {
                    chrome.contextMenus.create({
                        id: `save-text-tg_${chat.id}`,
                        parentId: "save-text-tg-parent",
                        title: chat.name,
                        contexts: ["selection"]
                    });
                    chrome.contextMenus.create({
                        id: `save-page-tg_${chat.id}`,
                        parentId: "save-page-tg-parent",
                        title: chat.name,
                        contexts: ["page"]
                    });
                });
            }
        });
    });
}

chrome.runtime.onInstalled.addListener(() => buildContextMenus());
chrome.runtime.onStartup.addListener(() => buildContextMenus());

// Helper function to send simple text messages via Telegram API
async function sendTextMessageToTelegram(text, specificChatId) {
    return new Promise((resolve) => {
        chrome.storage.local.get(['botToken', 'chats'], async (settings) => {
            // Determine which chat ID to use: the specific one passed, or the first one in the array
            const targetChatId = specificChatId || (settings.chats && settings.chats.length > 0 ? settings.chats[0].id : null);

            if (!settings.botToken || !targetChatId) {
                console.error("Missing Bot Token or Chat ID");
                return resolve(false);
            }

            try {
                const telegramUrl = `https://api.telegram.org/bot${settings.botToken}/sendMessage`;
                const tgResponse = await fetch(telegramUrl, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        chat_id: targetChatId,
                        text: text,
                        disable_web_page_preview: false
                    })
                });

                const tgResult = await tgResponse.json();
                resolve(tgResult.ok);
            } catch (error) {
                console.error("Failed to send text:", error);
                resolve(false);
            }
        });
    });
}

// Listen for Context Menu Clicks
chrome.contextMenus.onClicked.addListener(async (info, tab) => {
    let action = info.menuItemId;
    let chatId = null;

    if (action.includes('_')) {
        const separatorIndex = action.indexOf('_');
        chatId = action.substring(separatorIndex + 1);
        action = action.substring(0, separatorIndex);
    } else if (action.endsWith("-parent")) {
        return; // Ignore clicks on the parent folder itself
    }

    if (action === "save-text-tg") {
        const message = `"${info.selectionText}"\n\nSource: ${info.pageUrl}`;
        await sendTextMessageToTelegram(message, chatId);
    } else if (action === "save-page-tg") {
        const message = `${tab.title}\n${info.pageUrl}`;
        await sendTextMessageToTelegram(message, chatId);
    }
});
