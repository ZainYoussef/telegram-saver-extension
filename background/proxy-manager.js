export const DEFAULT_PROXY = Object.freeze({
    scheme: 'SOCKS5',
    host: '127.0.0.1',
    port: 40000
});

export const DEFAULT_PROXY_SETTINGS = Object.freeze({
    enabled: false,
    scheme: DEFAULT_PROXY.scheme,
    host: DEFAULT_PROXY.host,
    port: DEFAULT_PROXY.port,
    allowDirectFallback: true
});

export const PROXY_STATUS = Object.freeze({
    CONFIGURED: 'configured',
    CONFLICT: 'conflict',
    DISABLED: 'disabled',
    PROXY_ERROR: 'proxy_error',
    ERROR: 'error'
});

const VALID_HOSTNAME_RE = /^(?=.{1,253}$)(?:[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\.)*[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?$/;

/**
 * Validate and normalize proxy settings (opt-in by default, defaulting to SOCKS5 127.0.0.1:40000).
 */
export function normalizeProxySettings(raw = {}) {
    const scheme = raw.scheme === 'PROXY' ? 'PROXY' : 'SOCKS5';
    const rawHost = typeof raw.host === 'string' ? raw.host.trim() : '';
    const host = VALID_HOSTNAME_RE.test(rawHost) ? rawHost : DEFAULT_PROXY.host;
    const parsedPort = Number.parseInt(raw.port, 10);
    const port = Number.isInteger(parsedPort) && parsedPort >= 1 && parsedPort <= 65535
        ? parsedPort
        : DEFAULT_PROXY.port;

    return {
        enabled: Boolean(raw.enabled),
        scheme,
        host,
        port,
        allowDirectFallback: raw.allowDirectFallback !== false
    };
}

/**
 * Build the domain-scoped PAC script routing telegram.org and *.telegram.org
 * through the configured proxy while keeping all other traffic DIRECT.
 */
export function buildPacScript(options = {}) {
    const { scheme, host, port, allowDirectFallback } = normalizeProxySettings(options);

    if (!VALID_HOSTNAME_RE.test(host) || !Number.isInteger(port) || port < 1 || port > 65535) {
        throw new Error('Invalid proxy endpoint configuration');
    }

    const proxyRule = allowDirectFallback
        ? `${scheme} ${host}:${port}; DIRECT`
        : `${scheme} ${host}:${port}`;

    return [
        'function FindProxyForURL(url, host) {',
        '    if (host === "telegram.org" || dnsDomainIs(host, ".telegram.org")) {',
        `        return "${proxyRule}";`,
        '    }',
        '    return "DIRECT";',
        '}'
    ].join('\n');
}

function getProxySettingsAsync(chromeApi) {
    return new Promise((resolve, reject) => {
        chromeApi.proxy.settings.get({ incognito: false }, (details) => {
            const err = chromeApi.runtime?.lastError;
            if (err) reject(new Error(err.message));
            else resolve(details || {});
        });
    });
}

function setProxySettingsAsync(chromeApi, pacData) {
    return new Promise((resolve, reject) => {
        chromeApi.proxy.settings.set(
            {
                value: {
                    mode: 'pac_script',
                    pacScript: { data: pacData }
                },
                scope: 'regular'
            },
            () => {
                const err = chromeApi.runtime?.lastError;
                if (err) reject(new Error(err.message));
                else resolve();
            }
        );
    });
}

function clearProxySettingsAsync(chromeApi) {
    return new Promise((resolve, reject) => {
        chromeApi.proxy.settings.clear({ scope: 'regular' }, () => {
            const err = chromeApi.runtime?.lastError;
            if (err) reject(new Error(err.message));
            else resolve();
        });
    });
}

/**
 * Create a proxy manager bound to Chrome's proxy/storage APIs (injectable for tests).
 */
export function createProxyManager(chromeApi = globalThis.chrome) {
    let lastError = null;
    let lastSyncResult = null;
    let syncQueue = Promise.resolve();

    async function persistDiagnostic(diagnostic) {
        lastError = diagnostic;
        try {
            if (chromeApi?.storage?.session?.set) {
                await chromeApi.storage.session.set({ proxyLastError: diagnostic });
            }
        } catch {
            // Best-effort session diagnostic persistence
        }
    }

    async function loadPersistedDiagnostic() {
        if (lastError) return lastError;
        try {
            if (chromeApi?.storage?.session?.get) {
                const res = await chromeApi.storage.session.get('proxyLastError');
                if (res && res.proxyLastError) {
                    lastError = res.proxyLastError;
                }
            }
        } catch {
            // Ignore session storage unavailability
        }
        return lastError;
    }

    async function inspectProxyState() {
        const details = await getProxySettingsAsync(chromeApi);
        const levelOfControl = details.levelOfControl || 'unknown';
        const isControlledByExtension = levelOfControl === 'controlled_by_this_extension';
        const isOtherExtension = levelOfControl === 'controlled_by_other_extensions';
        const isPolicyControlled = levelOfControl === 'not_controllable';
        const isConflict = isOtherExtension || isPolicyControlled;

        let conflictReason = null;
        if (isOtherExtension) conflictReason = 'Another extension controls Chrome proxy settings.';
        else if (isPolicyControlled) conflictReason = 'Enterprise policy controls Chrome proxy settings.';

        return {
            levelOfControl,
            isControlledByExtension,
            isConflict,
            conflictReason,
            config: details.value || null
        };
    }

    function runSync(proxySettings = DEFAULT_PROXY_SETTINGS) {
        const normalized = normalizeProxySettings(proxySettings);
        const task = syncQueue.then(async () => {
            try {
                const state = await inspectProxyState();

                if (!normalized.enabled) {
                    if (state.isControlledByExtension) {
                        await clearProxySettingsAsync(chromeApi);
                        const afterClear = await inspectProxyState();
                        lastSyncResult = {
                            status: afterClear.isConflict ? PROXY_STATUS.CONFLICT : PROXY_STATUS.DISABLED,
                            enabled: false,
                            allowDirectFallback: normalized.allowDirectFallback,
                            endpoint: `${normalized.host}:${normalized.port}`,
                            host: normalized.host,
                            port: normalized.port,
                            scheme: normalized.scheme,
                            levelOfControl: afterClear.levelOfControl,
                            conflictReason: afterClear.conflictReason,
                            error: null
                        };
                        return lastSyncResult;
                    }

                    lastSyncResult = {
                        status: state.isConflict ? PROXY_STATUS.CONFLICT : PROXY_STATUS.DISABLED,
                        enabled: false,
                        allowDirectFallback: normalized.allowDirectFallback,
                        endpoint: `${normalized.host}:${normalized.port}`,
                        host: normalized.host,
                        port: normalized.port,
                        scheme: normalized.scheme,
                        levelOfControl: state.levelOfControl,
                        conflictReason: state.conflictReason,
                        error: null
                    };
                    return lastSyncResult;
                }

                if (state.isConflict) {
                    lastSyncResult = {
                        status: PROXY_STATUS.CONFLICT,
                        enabled: true,
                        allowDirectFallback: normalized.allowDirectFallback,
                        endpoint: `${normalized.host}:${normalized.port}`,
                        host: normalized.host,
                        port: normalized.port,
                        scheme: normalized.scheme,
                        levelOfControl: state.levelOfControl,
                        conflictReason: state.conflictReason,
                        error: state.conflictReason
                    };
                    return lastSyncResult;
                }

                const pacData = buildPacScript(normalized);
                const currentPacData = state.config?.mode === 'pac_script' ? state.config?.pacScript?.data : null;

                if (!state.isControlledByExtension || currentPacData !== pacData) {
                    await setProxySettingsAsync(chromeApi, pacData);
                }

                const verified = await inspectProxyState();
                const verifiedPac = verified.config?.mode === 'pac_script' ? verified.config?.pacScript?.data : null;
                const applied = verified.isControlledByExtension && verifiedPac === pacData;

                lastSyncResult = {
                    status: verified.isConflict
                        ? PROXY_STATUS.CONFLICT
                        : (applied ? PROXY_STATUS.CONFIGURED : PROXY_STATUS.ERROR),
                    enabled: true,
                    allowDirectFallback: normalized.allowDirectFallback,
                    endpoint: `${normalized.host}:${normalized.port}`,
                    host: normalized.host,
                    port: normalized.port,
                    scheme: normalized.scheme,
                    levelOfControl: verified.levelOfControl,
                    conflictReason: verified.conflictReason,
                    error: applied ? null : (verified.conflictReason || 'Proxy configuration was not accepted by Chrome.')
                };
                return lastSyncResult;
            } catch (err) {
                lastSyncResult = {
                    status: PROXY_STATUS.ERROR,
                    enabled: normalized.enabled,
                    allowDirectFallback: normalized.allowDirectFallback,
                    endpoint: `${normalized.host}:${normalized.port}`,
                    host: normalized.host,
                    port: normalized.port,
                    scheme: normalized.scheme,
                    levelOfControl: 'unknown',
                    conflictReason: null,
                    error: err.message
                };
                return lastSyncResult;
            }
        });

        syncQueue = task.catch(() => {});
        return task;
    }

    async function handleProxyError(details) {
        const diagnostic = {
            fatal: Boolean(details?.fatal),
            error: details?.error || 'Unknown proxy error',
            details: details?.details || '',
            timestamp: Date.now()
        };
        await persistDiagnostic(diagnostic);
        return diagnostic;
    }

    async function clearLastError() {
        lastError = null;
        try {
            if (chromeApi?.storage?.session?.remove) {
                await chromeApi.storage.session.remove('proxyLastError');
            }
        } catch {
            // Ignore session storage errors
        }
    }

    async function getStatus(proxySettings = DEFAULT_PROXY_SETTINGS) {
        const normalized = normalizeProxySettings(proxySettings);
        const state = await inspectProxyState();
        const diagnostic = await loadPersistedDiagnostic();

        let status = PROXY_STATUS.DISABLED;
        if (state.isConflict) status = PROXY_STATUS.CONFLICT;
        else if (normalized.enabled) {
            status = state.isControlledByExtension ? PROXY_STATUS.CONFIGURED : PROXY_STATUS.ERROR;
        }
        if (diagnostic && status === PROXY_STATUS.CONFIGURED) {
            status = PROXY_STATUS.PROXY_ERROR;
        }

        return {
            status,
            enabled: normalized.enabled,
            allowDirectFallback: normalized.allowDirectFallback,
            scheme: normalized.scheme,
            host: normalized.host,
            port: normalized.port,
            endpoint: `${normalized.host}:${normalized.port}`,
            levelOfControl: state.levelOfControl,
            isControlledByExtension: state.isControlledByExtension,
            isConflict: state.isConflict,
            conflictReason: state.conflictReason,
            lastError: diagnostic,
            lastSync: lastSyncResult
        };
    }

    return {
        buildPacScript,
        inspectProxyState,
        syncProxyConfig: runSync,
        handleProxyError,
        clearLastError,
        getStatus
    };
}

