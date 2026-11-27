import { ACTIONS, CONTENT_ALLOWED_ACTIONS, TRUSTED_UI_ACTIONS } from '../shared/message-types.js';
import { ERROR_CODES, MEDIA_TYPES } from '../shared/constants.js';
import { getMe } from './telegram-api.js';
import { uploadMedia } from './image-upload.js';
import { getPublicContentConfig } from './settings-store.js';

const RATE_LIMIT_WINDOW_MS = 10_000;
const RATE_LIMIT_MAX_REQUESTS = 10;

export function isTrustedExtensionUiSender(sender, runtimeId) {
    if (!sender || sender.id !== runtimeId) return false;
    const prefix = `chrome-extension://${runtimeId}/`;
    const url = typeof sender.url === 'string' ? sender.url : '';
    if (sender.origin && sender.origin !== `chrome-extension://${runtimeId}`) return false;
    // Note: options_ui with open_in_tab: true runs inside a tab (sender.tab is set),
    // so we verify the chrome-extension://<id>/{popup,options}/ URL rather than rejecting sender.tab.
    return url.startsWith(`${prefix}popup/`) || url.startsWith(`${prefix}options/`);
}

export function isContentScriptSender(sender, runtimeId) {
    if (!sender || sender.id !== runtimeId) return false;
    return Boolean(sender.tab && typeof sender.tab.id === 'number');
}

export function createMessageHandler({
    chromeApi = globalThis.chrome,
    settingsStore,
    proxyManager,
    contextMenuManager,
    notifyTab,
    fetchFn = fetch
}) {
    const inFlightRequestIds = new Set();
    const tabRateBuckets = new Map();

    function checkTabRateLimit(tabId) {
        if (typeof tabId !== 'number') return true;
        const now = Date.now();
        const timestamps = (tabRateBuckets.get(tabId) || []).filter((t) => now - t < RATE_LIMIT_WINDOW_MS);
        if (timestamps.length >= RATE_LIMIT_MAX_REQUESTS) {
            tabRateBuckets.set(tabId, timestamps);
            return false;
        }
        timestamps.push(now);
        tabRateBuckets.set(tabId, timestamps);
        return true;
    }

    async function handleMessage(request, sender) {
        const runtimeId = chromeApi.runtime.id;
        if (!sender || sender.id !== runtimeId) {
            return { success: false, errorCode: ERROR_CODES.AUTH_ERROR, error: 'Untrusted sender' };
        }

        if (!request || typeof request.action !== 'string') {
            return { success: false, errorCode: ERROR_CODES.BAD_REQUEST, error: 'Malformed message' };
        }

        const { action } = request;
        const isTrustedUi = isTrustedExtensionUiSender(sender, runtimeId);
        const isContent = isContentScriptSender(sender, runtimeId);

        if (TRUSTED_UI_ACTIONS.has(action)) {
            if (!isTrustedUi) {
                return { success: false, errorCode: ERROR_CODES.AUTH_ERROR, error: 'Privileged action rejected for non-UI sender' };
            }
        } else if (CONTENT_ALLOWED_ACTIONS.has(action)) {
            if (!isContent && !isTrustedUi) {
                return { success: false, errorCode: ERROR_CODES.AUTH_ERROR, error: 'Unauthorized sender' };
            }
        } else {
            return { success: false, errorCode: ERROR_CODES.BAD_REQUEST, error: `Unknown action: ${action}` };
        }

        switch (action) {
            case ACTIONS.GET_CONTENT_CONFIG: {
                const settings = await settingsStore.load();
                return { success: true, config: getPublicContentConfig(settings) };
            }

            case ACTIONS.SEND_IMAGE: {
                const senderTabId = sender?.tab?.id ?? null;
                if (!checkTabRateLimit(senderTabId)) {
                    return {
                        success: false,
                        requestId: request.requestId || null,
                        errorCode: ERROR_CODES.RATE_LIMITED,
                        error: 'Too many upload requests. Please wait a moment.'
                    };
                }

                const requestId = typeof request.requestId === 'string' && request.requestId ? request.requestId : null;
                if (requestId && inFlightRequestIds.has(requestId)) {
                    return {
                        success: false,
                        requestId,
                        errorCode: ERROR_CODES.DUPLICATE_REQUEST,
                        error: 'Upload already in progress'
                    };
                }

                if (requestId) inFlightRequestIds.add(requestId);
                try {
                    const settings = await settingsStore.load();
                    if (!settings.botToken || settings.chats.length === 0) {
                        return {
                            success: false,
                            requestId,
                            errorCode: ERROR_CODES.MISSING_CONFIG,
                            error: 'Missing Bot Token or Destinations'
                        };
                    }

                    const payload = request.payload || request;
                    const targetChatId = payload.chatId || settings.defaultChatId || settings.chats[0].id;
                    const mediaType = payload.mediaType === MEDIA_TYPES.VIDEO ? MEDIA_TYPES.VIDEO : MEDIA_TYPES.IMAGE;

                    const result = await uploadMedia({
                        botToken: settings.botToken,
                        chatId: targetChatId,
                        imageUrl: payload.imageUrl || null,
                        mediaData: payload.mediaData || null,
                        mediaType,
                        width: payload.width || 0,
                        height: payload.height || 0,
                        savedChats: settings.chats,
                        fetchFn
                    });

                    if (result.success) {
                        await proxyManager.clearLastError();
                        const label = mediaType === MEDIA_TYPES.VIDEO ? 'Video' : 'Image';
                        const suffix = result.method === 'direct' ? ' (Direct)' : (result.method === 'multipart_fallback' ? ' (Fallback)' : '');
                        await notifyTab(senderTabId, `${label} sent${suffix}!`, 'success');
                        return {
                            success: true,
                            requestId,
                            method: result.method,
                            messageId: result.messageId
                        };
                    }

                    await notifyTab(senderTabId, `Failed: ${result.error}`, 'error');
                    return {
                        success: false,
                        requestId,
                        errorCode: result.errorCode,
                        error: result.error
                    };
                } catch (err) {
                    await notifyTab(senderTabId, `Failed: ${err.message}`, 'error');
                    return {
                        success: false,
                        requestId,
                        errorCode: ERROR_CODES.UNKNOWN_OUTCOME,
                        error: err.message
                    };
                } finally {
                    if (requestId) inFlightRequestIds.delete(requestId);
                }
            }

            case ACTIONS.GET_SETTINGS: {
                const settings = await settingsStore.load();
                const proxyStatus = await proxyManager.getStatus(settings.proxy);
                return { success: true, settings, proxyStatus };
            }

            case ACTIONS.SAVE_SETTINGS: {
                const current = await settingsStore.load();
                const patch = request.patch || {};
                const next = await settingsStore.save(patch);

                if (patch.proxy) {
                    await proxyManager.syncProxyConfig(next.proxy);
                }
                if (patch.chats !== undefined || patch.defaultChatId !== undefined) {
                    await contextMenuManager.rebuildContextMenus(next);
                }

                // Push sanitized config update to open tabs if content-facing fields changed
                if (
                    patch.chats !== undefined ||
                    patch.defaultChatId !== undefined ||
                    patch.minSize !== undefined ||
                    patch.askBeforeSend !== undefined
                ) {
                    const publicConfig = getPublicContentConfig(next);
                    chromeApi.tabs?.query?.({}, (tabs) => {
                        for (const tab of tabs || []) {
                            if (typeof tab.id === 'number') {
                                chromeApi.tabs.sendMessage(tab.id, {
                                    action: ACTIONS.CONTENT_CONFIG_UPDATED,
                                    config: publicConfig
                                }).catch(() => {});
                            }
                        }
                    });
                }

                return {
                    success: true,
                    settings: next,
                    previousBotTokenPreserved: !patch.botToken && Boolean(current.botToken)
                };
            }

            case ACTIONS.TEST_CONNECTION: {
                const settings = await settingsStore.load();
                const tokenToTest = typeof request.botToken === 'string' && request.botToken.trim()
                    ? request.botToken.trim()
                    : settings.botToken;

                if (!tokenToTest) {
                    return {
                        success: false,
                        errorCode: ERROR_CODES.MISSING_CONFIG,
                        error: 'No bot token configured'
                    };
                }

                const res = await getMe(tokenToTest, { fetchFn });
                const checkRecord = {
                    ok: res.ok,
                    errorCode: res.errorCode,
                    botUsername: res.botInfo?.username || null,
                    error: res.ok ? null : res.description,
                    checkedAt: Date.now()
                };

                if (res.ok) {
                    await proxyManager.clearLastError();
                }

                // Persist last check status only when testing the saved token (or when caller asks)
                if (!request.botToken || request.persistCheck) {
                    await settingsStore.save({ lastConnectionCheck: checkRecord });
                }

                return {
                    success: res.ok,
                    ...checkRecord,
                    proxyStatus: await proxyManager.getStatus(settings.proxy)
                };
            }

            case ACTIONS.GET_PROXY_STATUS: {
                const settings = await settingsStore.load();
                return {
                    success: true,
                    proxyStatus: await proxyManager.getStatus(settings.proxy)
                };
            }

            case ACTIONS.UPDATE_PROXY_SETTINGS: {
                const next = await settingsStore.save({ proxy: request.proxy || {} });
                const proxyStatus = await proxyManager.syncProxyConfig(next.proxy);
                return { success: true, proxyStatus };
            }

            case ACTIONS.REBUILD_CONTEXT_MENUS: {
                const settings = await settingsStore.load();
                await contextMenuManager.rebuildContextMenus(settings);
                return { success: true };
            }

            default:
                return { success: false, errorCode: ERROR_CODES.BAD_REQUEST, error: 'Unhandled action' };
        }
    }

    return {
        handleMessage
    };
}

