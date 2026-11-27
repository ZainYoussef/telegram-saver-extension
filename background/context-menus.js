import { MEDIA_TYPES } from '../shared/constants.js';
import { ACTIONS } from '../shared/message-types.js';
import { sendMessage as sendTelegramText } from './telegram-api.js';
import { uploadMedia } from './image-upload.js';

function removeAllMenusAsync(chromeApi) {
    return new Promise((resolve) => {
        chromeApi.contextMenus.removeAll(() => resolve());
    });
}

function createMenuAsync(chromeApi, props) {
    return new Promise((resolve) => {
        chromeApi.contextMenus.create(props, () => resolve());
    });
}

export function createContextMenuManager({
    chromeApi = globalThis.chrome,
    settingsStore,
    proxyManager,
    notifyTab,
    fetchFn = fetch
}) {
    let rebuildQueue = Promise.resolve();

    function rebuildContextMenus(explicitSettings = null) {
        const task = rebuildQueue.then(async () => {
            const settings = explicitSettings || (await settingsStore.load());
            const chats = settings.chats || [];

            await removeAllMenusAsync(chromeApi);
            if (chats.length === 0) return;

            if (chats.length === 1) {
                const onlyId = chats[0].id;
                await createMenuAsync(chromeApi, { id: `save-text-tg_${onlyId}`, title: 'Send Selection', contexts: ['selection'] });
                await createMenuAsync(chromeApi, { id: `save-page-tg_${onlyId}`, title: 'Send Page URL', contexts: ['page'] });
                await createMenuAsync(chromeApi, { id: `save-media-tg_${onlyId}`, title: 'Send Media', contexts: ['image', 'video'] });
                return;
            }

            await createMenuAsync(chromeApi, { id: 'save-text-tg-parent', title: 'Send Selection...', contexts: ['selection'] });
            await createMenuAsync(chromeApi, { id: 'save-page-tg-parent', title: 'Send Page URL...', contexts: ['page'] });
            await createMenuAsync(chromeApi, { id: 'save-media-tg-parent', title: 'Send Media...', contexts: ['image', 'video'] });

            for (const chat of chats) {
                await createMenuAsync(chromeApi, { id: `save-text-tg_${chat.id}`, parentId: 'save-text-tg-parent', title: chat.name, contexts: ['selection'] });
                await createMenuAsync(chromeApi, { id: `save-page-tg_${chat.id}`, parentId: 'save-page-tg-parent', title: chat.name, contexts: ['page'] });
                await createMenuAsync(chromeApi, { id: `save-media-tg_${chat.id}`, parentId: 'save-media-tg-parent', title: chat.name, contexts: ['image', 'video'] });
            }
        });

        rebuildQueue = task.catch(() => {});
        return task;
    }

    async function sendTextMessage(text, specificChatId, tabId = null) {
        const settings = await settingsStore.load();
        const targetChatId = specificChatId || settings.defaultChatId || (settings.chats[0]?.id ?? null);
        if (!settings.botToken || !targetChatId) return false;

        const res = await sendTelegramText(
            settings.botToken,
            { chatId: targetChatId, text, disableWebPagePreview: false },
            { fetchFn }
        );

        if (res.ok) {
            await proxyManager.clearLastError();
            await notifyTab(tabId, 'Text sent successfully!', 'success');
        } else {
            await notifyTab(tabId, `Failed: ${res.description}`, 'error');
        }
        return res.ok;
    }

    async function handleClick(info, tab) {
        let action = String(info.menuItemId || '');
        let chatId = null;

        if (action.includes('_')) {
            const sep = action.indexOf('_');
            chatId = action.slice(sep + 1);
            action = action.slice(0, sep);
        } else if (action.endsWith('-parent')) {
            return;
        }

        const tabId = tab?.id ?? null;

        if (action === 'save-text-tg') {
            await sendTextMessage(`"${info.selectionText || ''}"\n\nSource: ${info.pageUrl || ''}`, chatId, tabId);
            return;
        }

        if (action === 'save-page-tg') {
            await sendTextMessage(`${tab?.title || ''}\n${info.pageUrl || ''}`, chatId, tabId);
            return;
        }

        if (action === 'save-media-tg') {
            const srcUrl = info.srcUrl || '';
            const mediaType = info.mediaType === MEDIA_TYPES.VIDEO ? MEDIA_TYPES.VIDEO : MEDIA_TYPES.IMAGE;

            if (srcUrl.startsWith('http://') || srcUrl.startsWith('https://')) {
                const settings = await settingsStore.load();
                const targetChatId = chatId || settings.defaultChatId || (settings.chats[0]?.id ?? null);
                const result = await uploadMedia({
                    botToken: settings.botToken,
                    chatId: targetChatId,
                    imageUrl: srcUrl,
                    mediaType,
                    savedChats: settings.chats,
                    fetchFn
                });
                if (result.success) {
                    await proxyManager.clearLastError();
                    await notifyTab(tabId, `${mediaType === 'video' ? 'Video' : 'Image'} sent!`, 'success');
                } else {
                    await notifyTab(tabId, `Failed: ${result.error}`, 'error');
                }
                return;
            }

            if (typeof tabId === 'number') {
                chromeApi.tabs.sendMessage(tabId, {
                    action: ACTIONS.SEND_MEDIA_URL,
                    url: srcUrl,
                    mediaType,
                    chatId
                }).catch(() => {});
            }
        }
    }

    return {
        rebuildContextMenus,
        handleClick
    };
}
