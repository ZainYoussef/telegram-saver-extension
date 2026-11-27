import test from 'node:test';
import assert from 'node:assert/strict';
import { ACTIONS } from '../shared/message-types.js';
import { ERROR_CODES } from '../shared/constants.js';
import { createMessageHandler } from '../background/message-handler.js';

function createHarness() {
    const runtimeId = 'ext-id-123';
    let settings = {
        schemaVersion: 2,
        botToken: '123:SECRET',
        chats: [{ id: '-1001', name: 'Personal' }],
        defaultChatId: '-1001',
        minSize: 100,
        askBeforeSend: true,
        proxy: { enabled: true, allowDirectFallback: true },
        lastConnectionCheck: null
    };

    const chromeApi = {
        runtime: { id: runtimeId },
        tabs: {
            query(_q, cb) { cb([]); },
            sendMessage() { return Promise.resolve(); }
        }
    };

    const settingsStore = {
        async load() { return settings; },
        async save(patch) {
            settings = { ...settings, ...patch };
            return settings;
        }
    };

    const proxyManager = {
        async getStatus() { return { status: 'configured', endpoint: '127.0.0.1:40000' }; },
        async syncProxyConfig() { return { status: 'configured' }; },
        async clearLastError() {}
    };

    const contextMenuManager = {
        async rebuildContextMenus() {}
    };

    const handler = createMessageHandler({
        chromeApi,
        settingsStore,
        proxyManager,
        contextMenuManager,
        notifyTab: async () => {},
        fetchFn: async () => new Response(JSON.stringify({ ok: true, result: { username: 'tg_bot' } }), { status: 200 })
    });

    return { runtimeId, handler };
}

test('content script can read sanitized config but is rejected for privileged actions', async () => {
    const { runtimeId, handler } = createHarness();
    const contentSender = { id: runtimeId, tab: { id: 5 }, url: 'https://example.com/' };

    const cfgRes = await handler.handleMessage({ action: ACTIONS.GET_CONTENT_CONFIG }, contentSender);
    assert.equal(cfgRes.success, true);
    assert.equal('botToken' in cfgRes.config, false);

    const privRes = await handler.handleMessage({ action: ACTIONS.GET_SETTINGS }, contentSender);
    assert.equal(privRes.success, false);
    assert.equal(privRes.errorCode, ERROR_CODES.AUTH_ERROR);

    const testRes = await handler.handleMessage({ action: ACTIONS.TEST_CONNECTION }, contentSender);
    assert.equal(testRes.success, false);
    assert.equal(testRes.errorCode, ERROR_CODES.AUTH_ERROR);
});

test('trusted extension UI sender can call privileged actions and testConnection (including options in a tab)', async () => {
    const { runtimeId, handler } = createHarness();
    const uiSender = { id: runtimeId, url: `chrome-extension://${runtimeId}/options/options.html` };
    const tabbedOptionsSender = {
        id: runtimeId,
        tab: { id: 12 },
        origin: `chrome-extension://${runtimeId}`,
        url: `chrome-extension://${runtimeId}/options/options.html`
    };

    const settingsRes = await handler.handleMessage({ action: ACTIONS.GET_SETTINGS }, uiSender);
    assert.equal(settingsRes.success, true);
    assert.equal(settingsRes.settings.botToken, '123:SECRET');

    const tabbedRes = await handler.handleMessage({ action: ACTIONS.GET_SETTINGS }, tabbedOptionsSender);
    assert.equal(tabbedRes.success, true);

    const connRes = await handler.handleMessage({ action: ACTIONS.TEST_CONNECTION }, tabbedOptionsSender);
    assert.equal(connRes.success, true);
    assert.equal(connRes.botUsername, 'tg_bot');
});

test('external extension senders are rejected', async () => {
    const { handler } = createHarness();
    const res = await handler.handleMessage(
        { action: ACTIONS.GET_CONTENT_CONFIG },
        { id: 'other-extension', url: 'chrome-extension://other-extension/page.html' }
    );
    assert.equal(res.success, false);
    assert.equal(res.errorCode, ERROR_CODES.AUTH_ERROR);
});

