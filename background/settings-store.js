import { DEFAULT_PROXY_SETTINGS, normalizeProxySettings } from './proxy-manager.js';

export const SCHEMA_VERSION = 2;
export const DEFAULT_MIN_SIZE = 100;
export const MIN_ALLOWED_SIZE = 10;

export function createDefaultSettings() {
    return {
        schemaVersion: SCHEMA_VERSION,
        botToken: '',
        chats: [],
        defaultChatId: null,
        minSize: DEFAULT_MIN_SIZE,
        askBeforeSend: true,
        proxy: { ...DEFAULT_PROXY_SETTINGS },
        lastConnectionCheck: null
    };
}

function sanitizeChats(rawChats, legacyChatId = null) {
    const list = [];
    const seen = new Set();

    if (Array.isArray(rawChats)) {
        for (const item of rawChats) {
            if (!item || typeof item !== 'object') continue;
            const id = String(item.id ?? '').trim();
            if (!id || seen.has(id)) continue;
            seen.add(id);
            const name = String(item.name ?? '').trim() || 'Default Chat';
            list.push({ id, name });
        }
    }

    if (list.length === 0 && legacyChatId) {
        const legacyId = String(legacyChatId).trim();
        if (legacyId) {
            list.push({ id: legacyId, name: 'Main' });
        }
    }

    return list;
}

function resolveDefaultChatId(requestedId, chats) {
    if (chats.length === 0) return null;
    if (requestedId && chats.some((c) => c.id === String(requestedId))) {
        return String(requestedId);
    }
    return chats[0].id;
}

/**
 * Migrate v1 / legacy chatId settings into schemaVersion 2.
 */
export function migrateSettings(raw = {}) {
    const base = createDefaultSettings();
    const chats = sanitizeChats(raw.chats, raw.chatId);
    const parsedMinSize = Number.parseInt(raw.minSize, 10);

    return {
        schemaVersion: SCHEMA_VERSION,
        botToken: typeof raw.botToken === 'string' ? raw.botToken.trim() : '',
        chats,
        defaultChatId: resolveDefaultChatId(raw.defaultChatId, chats),
        minSize: Number.isFinite(parsedMinSize) && parsedMinSize >= MIN_ALLOWED_SIZE ? parsedMinSize : DEFAULT_MIN_SIZE,
        askBeforeSend: raw.askBeforeSend !== undefined ? Boolean(raw.askBeforeSend) : base.askBeforeSend,
        proxy: normalizeProxySettings(raw.proxy),
        lastConnectionCheck: raw.lastConnectionCheck && typeof raw.lastConnectionCheck === 'object'
            ? raw.lastConnectionCheck
            : null
    };
}

/**
 * Return only non-secret settings safe to expose to content scripts.
 */
export function getPublicContentConfig(settings) {
    const normalized = migrateSettings(settings);
    return {
        minSize: normalized.minSize,
        chats: normalized.chats.map((c) => ({ id: c.id, name: c.name })),
        defaultChatId: normalized.defaultChatId,
        askBeforeSend: normalized.askBeforeSend
    };
}

/**
 * Create a settings store backed by chrome.storage.local (injectable for tests).
 */
export function createSettingsStore(chromeApi = globalThis.chrome) {
    let cached = null;

    async function restrictStorageAccess() {
        try {
            if (chromeApi?.storage?.local?.setAccessLevel) {
                await chromeApi.storage.local.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' });
            }
        } catch {
            // Ignore on older environments
        }
    }

    async function load() {
        if (cached) return cached;
        const raw = await chromeApi.storage.local.get(null);
        const migrated = migrateSettings(raw);

        if (raw.schemaVersion !== SCHEMA_VERSION || raw.chatId !== undefined) {
            await chromeApi.storage.local.set(migrated);
            if (raw.chatId !== undefined && chromeApi.storage.local.remove) {
                await chromeApi.storage.local.remove('chatId');
            }
        }

        cached = migrated;
        return cached;
    }

    async function save(patch = {}) {
        const current = await load();
        const next = migrateSettings({
            ...current,
            ...patch,
            proxy: patch.proxy ? { ...current.proxy, ...patch.proxy } : current.proxy
        });
        await chromeApi.storage.local.set(next);
        cached = next;
        return cached;
    }

    function invalidateCache() {
        cached = null;
    }

    return {
        restrictStorageAccess,
        load,
        save,
        invalidateCache,
        getPublicContentConfig: async () => getPublicContentConfig(await load())
    };
}

