import { ACTIONS } from '../shared/message-types.js';
import { createProxyManager } from './proxy-manager.js';
import { createSettingsStore } from './settings-store.js';
import { createContextMenuManager } from './context-menus.js';
import { createMessageHandler } from './message-handler.js';

const proxyManager = createProxyManager(chrome);
const settingsStore = createSettingsStore(chrome);

async function notifyTab(tabId, message, type = 'success') {
    try {
        if (typeof tabId === 'number') {
            await chrome.tabs.sendMessage(tabId, { action: ACTIONS.SHOW_TOAST, message, type }).catch(() => {});
            return;
        }
        const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
        if (tabs && tabs.length > 0) {
            await chrome.tabs.sendMessage(tabs[0].id, { action: ACTIONS.SHOW_TOAST, message, type }).catch(() => {});
        }
    } catch {
        // Ignore tab notification errors (e.g. chrome:// pages)
    }
}

const contextMenuManager = createContextMenuManager({
    chromeApi: chrome,
    settingsStore,
    proxyManager,
    notifyTab
});

const messageHandler = createMessageHandler({
    chromeApi: chrome,
    settingsStore,
    proxyManager,
    contextMenuManager,
    notifyTab
});

let initPromise = null;
async function initializeExtension() {
    if (initPromise) return initPromise;
    initPromise = (async () => {
        try {
            await settingsStore.restrictStorageAccess();
            const settings = await settingsStore.load();
            const proxyRes = await proxyManager.syncProxyConfig(settings.proxy);
            if (proxyRes.status === 'conflict' || proxyRes.status === 'error') {
                console.warn('Telegram proxy initialization warning:', proxyRes.error);
            }
            await contextMenuManager.rebuildContextMenus(settings);
        } finally {
            initPromise = null;
        }
    })();
    return initPromise;
}

// Synchronous top-level MV3 listener registration
chrome.runtime.onInstalled.addListener(() => {
    initializeExtension();
});

chrome.runtime.onStartup.addListener(() => {
    initializeExtension();
});

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    messageHandler.handleMessage(request, sender)
        .then((res) => sendResponse(res))
        .catch((err) => sendResponse({ success: false, error: err?.message || 'Internal error' }));
    return true;
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
    contextMenuManager.handleClick(info, tab);
});

chrome.commands.onCommand.addListener((command) => {
    if (command === 'send_hovered_image') {
        chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
            if (tabs && tabs.length > 0) {
                chrome.tabs.sendMessage(tabs[0].id, { action: ACTIONS.TRIGGER_SEND }).catch(() => {});
            }
        });
    }
});

chrome.storage.onChanged.addListener((_changes, areaName) => {
    if (areaName === 'local') {
        settingsStore.invalidateCache();
    }
});

chrome.proxy.onProxyError.addListener((details) => {
    proxyManager.handleProxyError(details);
});

chrome.proxy.settings.onChange.addListener(async () => {
    const settings = await settingsStore.load();
    const state = await proxyManager.inspectProxyState();
    if (settings.proxy.enabled && !state.isControlledByExtension && !state.isConflict) {
        await proxyManager.syncProxyConfig(settings.proxy);
    }
});

