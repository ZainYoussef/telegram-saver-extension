import test from 'node:test';
import assert from 'node:assert/strict';
import {
    SCHEMA_VERSION,
    createSettingsStore,
    getPublicContentConfig,
    migrateSettings
} from '../background/settings-store.js';

function createMockStorageChrome(initial = {}) {
    const store = { ...initial };
    let accessLevelSet = null;

    return {
        store,
        getAccessLevel: () => accessLevelSet,
        chromeApi: {
            storage: {
                local: {
                    async setAccessLevel({ accessLevel }) {
                        accessLevelSet = accessLevel;
                    },
                    async get(keys) {
                        if (keys === null) return { ...store };
                        return { ...store };
                    },
                    async set(obj) {
                        Object.assign(store, obj);
                    },
                    async remove(key) {
                        delete store[key];
                    }
                }
            }
        }
    };
}

test('migrateSettings upgrades legacy chatId and v1 settings to schemaVersion 2', () => {
    const legacy = migrateSettings({ botToken: ' 123:ABC ', chatId: '-100555', minSize: '50', askBeforeSend: false });
    assert.equal(legacy.schemaVersion, SCHEMA_VERSION);
    assert.equal(legacy.botToken, '123:ABC');
    assert.deepEqual(legacy.chats, [{ id: '-100555', name: 'Main' }]);
    assert.equal(legacy.defaultChatId, '-100555');
    assert.equal(legacy.minSize, 50);
    assert.equal(legacy.askBeforeSend, false);
    assert.deepEqual(legacy.proxy, {
        enabled: false,
        scheme: 'SOCKS5',
        host: '127.0.0.1',
        port: 40000,
        allowDirectFallback: true
    });
});

test('getPublicContentConfig never exposes botToken or proxy settings', () => {
    const pub = getPublicContentConfig({
        botToken: 'SECRET_TOKEN',
        chats: [{ id: '-1001', name: 'Channel', extra: 'ignored' }],
        defaultChatId: '-1001',
        minSize: 120,
        askBeforeSend: true,
        proxy: { enabled: true, allowDirectFallback: false }
    });

    assert.equal('botToken' in pub, false);
    assert.equal('proxy' in pub, false);
    assert.deepEqual(pub, {
        minSize: 120,
        chats: [{ id: '-1001', name: 'Channel' }],
        defaultChatId: '-1001',
        askBeforeSend: true
    });
});

test('settingsStore restricts storage access and persists v2 migration', async () => {
    const mock = createMockStorageChrome({ botToken: '123:XYZ', chatId: '-100777' });
    const store = createSettingsStore(mock.chromeApi);

    await store.restrictStorageAccess();
    assert.equal(mock.getAccessLevel(), 'TRUSTED_CONTEXTS');

    const loaded = await store.load();
    assert.equal(loaded.schemaVersion, 2);
    assert.equal(loaded.defaultChatId, '-100777');
    assert.equal('chatId' in mock.store, false);
});

