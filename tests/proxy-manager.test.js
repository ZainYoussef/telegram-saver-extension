import test from 'node:test';
import assert from 'node:assert/strict';
import {
    DEFAULT_PROXY,
    PROXY_STATUS,
    buildPacScript,
    createProxyManager,
    normalizeProxySettings
} from '../background/proxy-manager.js';

function createMockChrome({
    initialLevelOfControl = 'controllable_by_this_extension',
    initialValue = { mode: 'system' },
    failSet = false
} = {}) {
    let levelOfControl = initialLevelOfControl;
    let value = initialValue;
    const setCalls = [];
    const clearCalls = [];
    const sessionData = {};

    const chromeApi = {
        runtime: { lastError: null },
        storage: {
            session: {
                async get(key) {
                    return { [key]: sessionData[key] };
                },
                async set(obj) {
                    Object.assign(sessionData, obj);
                },
                async remove(key) {
                    delete sessionData[key];
                }
            }
        },
        proxy: {
            settings: {
                get(_opts, cb) {
                    cb({ levelOfControl, value });
                },
                set(cfg, cb) {
                    setCalls.push(cfg);
                    if (failSet) {
                        chromeApi.runtime.lastError = { message: 'Mock proxy set failure' };
                        cb();
                        chromeApi.runtime.lastError = null;
                        return;
                    }
                    levelOfControl = 'controlled_by_this_extension';
                    value = cfg.value;
                    cb();
                },
                clear(opts, cb) {
                    clearCalls.push(opts);
                    levelOfControl = 'controllable_by_this_extension';
                    value = { mode: 'system' };
                    cb();
                }
            }
        }
    };

    return {
        chromeApi,
        setCalls,
        clearCalls,
        setExternalState(nextLevel, nextValue) {
            levelOfControl = nextLevel;
            value = nextValue;
        }
    };
}

test('normalizeProxySettings defaults to disabled with SOCKS5 127.0.0.1:40000 and direct fallback', () => {
    assert.deepEqual(normalizeProxySettings(), {
        enabled: false,
        scheme: 'SOCKS5',
        host: '127.0.0.1',
        port: 40000,
        allowDirectFallback: true
    });
    assert.deepEqual(normalizeProxySettings({ enabled: true, scheme: 'PROXY', host: '127.0.0.1', port: 8080, allowDirectFallback: false }), {
        enabled: true,
        scheme: 'PROXY',
        host: '127.0.0.1',
        port: 8080,
        allowDirectFallback: false
    });
});

test('buildPacScript routes telegram.org and subdomains via configured proxy and others DIRECT', () => {
    const withFallback = buildPacScript({ allowDirectFallback: true });
    assert.match(withFallback, /host === "telegram\.org" \|\| dnsDomainIs\(host, "\.telegram\.org"\)/);
    assert.match(withFallback, /return "SOCKS5 127\.0\.0\.1:40000; DIRECT";/);
    assert.match(withFallback, /return "DIRECT";/);

    const withoutFallback = buildPacScript({ allowDirectFallback: false });
    assert.match(withoutFallback, /return "SOCKS5 127\.0\.0\.1:40000";/);
    assert.doesNotMatch(withoutFallback, /SOCKS5 127\.0\.0\.1:40000; DIRECT/);

    const customHttp = buildPacScript({ scheme: 'PROXY', host: '127.0.0.1', port: 8080, allowDirectFallback: true });
    assert.match(customHttp, /return "PROXY 127\.0\.0\.1:8080; DIRECT";/);
});

test('syncProxyConfig applies PAC once and skips redundant writes when identical', async () => {
    const mock = createMockChrome();
    const pm = createProxyManager(mock.chromeApi);

    const first = await pm.syncProxyConfig({ enabled: true, allowDirectFallback: true });
    assert.equal(first.status, PROXY_STATUS.CONFIGURED);
    assert.equal(first.endpoint, `${DEFAULT_PROXY.host}:${DEFAULT_PROXY.port}`);
    assert.equal(mock.setCalls.length, 1);

    const second = await pm.syncProxyConfig({ enabled: true, allowDirectFallback: true });
    assert.equal(second.status, PROXY_STATUS.CONFIGURED);
    assert.equal(mock.setCalls.length, 1);

    const third = await pm.syncProxyConfig({ enabled: true, allowDirectFallback: false });
    assert.equal(third.status, PROXY_STATUS.CONFIGURED);
    assert.equal(mock.setCalls.length, 2);
});

test('syncProxyConfig does not overwrite proxy controlled by another extension or policy', async () => {
    const otherExtMock = createMockChrome({ initialLevelOfControl: 'controlled_by_other_extensions' });
    const otherPm = createProxyManager(otherExtMock.chromeApi);
    const otherRes = await otherPm.syncProxyConfig({ enabled: true });
    assert.equal(otherRes.status, PROXY_STATUS.CONFLICT);
    assert.equal(otherExtMock.setCalls.length, 0);

    const policyMock = createMockChrome({ initialLevelOfControl: 'not_controllable' });
    const policyPm = createProxyManager(policyMock.chromeApi);
    const policyRes = await policyPm.syncProxyConfig({ enabled: true });
    assert.equal(policyRes.status, PROXY_STATUS.CONFLICT);
    assert.equal(policyMock.setCalls.length, 0);
});

test('syncProxyConfig clears proxy only when owned by this extension', async () => {
    const mock = createMockChrome();
    const pm = createProxyManager(mock.chromeApi);

    await pm.syncProxyConfig({ enabled: true });
    const disabled = await pm.syncProxyConfig({ enabled: false });
    assert.equal(disabled.status, PROXY_STATUS.DISABLED);
    assert.equal(mock.clearCalls.length, 1);

    const notOwnedMock = createMockChrome({ initialLevelOfControl: 'controlled_by_other_extensions' });
    const notOwnedPm = createProxyManager(notOwnedMock.chromeApi);
    const res = await notOwnedPm.syncProxyConfig({ enabled: false });
    assert.equal(res.status, PROXY_STATUS.CONFLICT);
    assert.equal(notOwnedMock.clearCalls.length, 0);
});

test('handleProxyError updates status diagnostics', async () => {
    const mock = createMockChrome();
    const pm = createProxyManager(mock.chromeApi);
    await pm.syncProxyConfig({ enabled: true });

    await pm.handleProxyError({
        fatal: false,
        error: 'net::ERR_PROXY_CONNECTION_FAILED',
        details: 'Connection refused to 127.0.0.1:40000'
    });

    const status = await pm.getStatus({ enabled: true });
    assert.equal(status.status, PROXY_STATUS.PROXY_ERROR);
    assert.equal(status.lastError.error, 'net::ERR_PROXY_CONNECTION_FAILED');

    await pm.clearLastError();
    const clearedStatus = await pm.getStatus({ enabled: true });
    assert.equal(clearedStatus.status, PROXY_STATUS.CONFIGURED);
    assert.equal(clearedStatus.lastError, null);
});

