import {
    MAX_MULTIPART_PHOTO_BYTES,
    MAX_PHOTO_ASPECT_RATIO,
    MAX_PHOTO_DIMENSION_SUM
} from './constants.js';

const BLOCKED_SCHEMES = new Set([
    'javascript:',
    'vbscript:',
    'file:',
    'chrome:',
    'chrome-extension:',
    'about:'
]);

const CHAT_ID_RE = /^(?:-?\d+|@[a-zA-Z0-9_]{5,})$/;

/**
 * Normalize a raw image URL against a base URI, allowing only http(s), blob, or data.
 */
export function normalizeImageUrl(rawUrl, baseUri = 'https://example.com/') {
    if (typeof rawUrl !== 'string') return { ok: false, error: 'Missing URL' };
    const trimmed = rawUrl.trim();
    if (!trimmed) return { ok: false, error: 'Empty URL' };

    const lower = trimmed.toLowerCase();
    for (const scheme of BLOCKED_SCHEMES) {
        if (lower.startsWith(scheme)) {
            return { ok: false, error: `Unsupported URL scheme: ${scheme}` };
        }
    }

    try {
        const parsed = new URL(trimmed, baseUri);
        if (parsed.protocol === 'blob:' || parsed.protocol === 'data:') {
            return { ok: true, url: parsed.href, isLocalData: true };
        }
        if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
            return { ok: true, url: parsed.href, isLocalData: false };
        }
        return { ok: false, error: `Unsupported URL scheme: ${parsed.protocol}` };
    } catch {
        return { ok: false, error: 'Malformed URL' };
    }
}

function isPrivateOrReservedIpv4(octets) {
    const [a, b] = octets;
    if (a === 0) return true;                          // 0.0.0.0/8
    if (a === 10) return true;                         // 10.0.0.0/8
    if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 (CGNAT)
    if (a === 127) return true;                        // 127.0.0.0/8 loopback
    if (a === 169 && b === 254) return true;           // 169.254.0.0/16 link-local
    if (a === 172 && b >= 16 && b <= 31) return true;  // 172.16.0.0/12
    if (a === 192 && b === 168) return true;           // 192.168.0.0/16
    if (a >= 224) return true;                         // multicast / reserved
    return false;
}

function parseIpv4Octets(hostname) {
    const parts = hostname.split('.');
    if (parts.length !== 4) return null;
    const octets = [];
    for (const part of parts) {
        if (!/^\d+$/.test(part)) return null;
        const num = Number(part);
        if (num < 0 || num > 255) return null;
        octets.push(num);
    }
    return octets;
}

function isPrivateOrReservedIpv6(hostname) {
    const bare = hostname.replace(/^\[|\]$/g, '').toLowerCase();
    if (!bare.includes(':')) return false;

    if (bare === '::' || bare === '::1') return true;

    if (bare.startsWith('::ffff:')) {
        const tail = bare.slice(7);
        const ipv4 = parseIpv4Octets(tail);
        if (ipv4) return isPrivateOrReservedIpv4(ipv4);
        const hexParts = tail.split(':');
        if (hexParts.length === 2 && /^[0-9a-f]{1,4}$/.test(hexParts[0]) && /^[0-9a-f]{1,4}$/.test(hexParts[1])) {
            const hi = parseInt(hexParts[0], 16);
            const lo = parseInt(hexParts[1], 16);
            return isPrivateOrReservedIpv4([(hi >> 8) & 0xff, hi & 0xff, (lo >> 8) & 0xff, lo & 0xff]);
        }
    }

    const firstHextet = bare.split(':')[0];
    if (firstHextet) {
        const val = parseInt(firstHextet, 16);
        if (!Number.isNaN(val)) {
            if ((val & 0xfe00) === 0xfc00) return true; // fc00::/7 unique local
            if ((val & 0xffc0) === 0xfe80) return true; // fe80::/10 link-local
            if ((val & 0xff00) === 0xff00) return true; // ff00::/8 multicast
        }
    }

    return false;
}

/**
 * Validate that a remote fetch URL is http(s) and does not target localhost or private/reserved IPs.
 * Note: This reduces SSRF risk for extension fetches, though it cannot prevent DNS rebinding.
 */
export function isSafeRemoteFetchUrl(urlString) {
    if (typeof urlString !== 'string' || !urlString.trim()) {
        return { ok: false, error: 'Empty URL' };
    }

    let parsed;
    try {
        parsed = new URL(urlString);
    } catch {
        return { ok: false, error: 'Invalid URL' };
    }

    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        return { ok: false, error: `Unsupported fetch scheme: ${parsed.protocol}` };
    }

    const host = parsed.hostname.toLowerCase();
    if (!host) return { ok: false, error: 'Missing hostname' };

    if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local')) {
        return { ok: false, error: 'Localhost and .local destinations are blocked' };
    }

    const ipv4 = parseIpv4Octets(host);
    if (ipv4 && isPrivateOrReservedIpv4(ipv4)) {
        return { ok: false, error: 'Private or reserved IPv4 addresses are blocked' };
    }

    if (isPrivateOrReservedIpv6(host)) {
        return { ok: false, error: 'Private or reserved IPv6 addresses are blocked' };
    }

    return { ok: true, url: parsed.href };
}

/**
 * Inspect magic bytes to confirm a supported raster image format (JPEG, PNG, GIF, WebP).
 * Explicitly rejects SVG, HTML, and unknown binary payloads.
 */
export function detectImageFormat(bytes) {
    if (!(bytes instanceof Uint8Array) || bytes.length < 12) {
        return { valid: false, reason: 'Payload too small to be a valid image' };
    }

    if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
        return { valid: true, mime: 'image/jpeg', ext: 'jpg' };
    }

    if (
        bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 &&
        bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a
    ) {
        return { valid: true, mime: 'image/png', ext: 'png' };
    }

    if (
        bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x38 &&
        (bytes[4] === 0x37 || bytes[4] === 0x39) && bytes[5] === 0x61
    ) {
        return { valid: true, mime: 'image/gif', ext: 'gif' };
    }

    if (
        bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
        bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50
    ) {
        return { valid: true, mime: 'image/webp', ext: 'webp' };
    }

    return { valid: false, reason: 'Unsupported or unrecognized image format (only JPEG, PNG, GIF, WebP are supported)' };
}

export function validateImageBytes(arrayBuffer, { maxBytes = MAX_MULTIPART_PHOTO_BYTES, mediaType = 'image' } = {}) {
    if (!arrayBuffer || arrayBuffer.byteLength === 0) {
        return { ok: false, error: 'Downloaded media is empty' };
    }
    if (arrayBuffer.byteLength > maxBytes) {
        return { ok: false, error: `Media exceeds maximum allowed size (${Math.round(maxBytes / (1024 * 1024))} MB)` };
    }

    if (mediaType === 'video') {
        return { ok: true, mime: 'video/mp4', ext: 'mp4', byteLength: arrayBuffer.byteLength };
    }

    const bytes = new Uint8Array(arrayBuffer);
    const detected = detectImageFormat(bytes);
    if (!detected.valid) {
        return { ok: false, error: detected.reason };
    }

    return { ok: true, mime: detected.mime, ext: detected.ext, byteLength: arrayBuffer.byteLength };
}

export function validatePhotoDimensions(width, height) {
    if (!width || !height) return { ok: true };
    if (width <= 0 || height <= 0) {
        return { ok: false, error: 'Image dimensions must be positive' };
    }
    if (width + height > MAX_PHOTO_DIMENSION_SUM) {
        return { ok: false, error: `Image dimensions (${width}x${height}) exceed Telegram's 10,000px sum limit` };
    }
    const ratio = Math.max(width / height, height / width);
    if (ratio > MAX_PHOTO_ASPECT_RATIO) {
        return { ok: false, error: `Image aspect ratio exceeds Telegram's 20:1 limit` };
    }
    return { ok: true };
}

export function validateChatId(chatId, savedChats = null) {
    if (typeof chatId !== 'string' && typeof chatId !== 'number') {
        return { ok: false, error: 'Missing destination chat ID' };
    }
    const str = String(chatId).trim();
    if (!CHAT_ID_RE.test(str)) {
        return { ok: false, error: 'Invalid Telegram chat ID format' };
    }
    if (Array.isArray(savedChats) && savedChats.length > 0) {
        const exists = savedChats.some((c) => String(c.id).trim() === str);
        if (!exists) {
            return { ok: false, error: 'Destination chat ID is not in saved destinations' };
        }
    }
    return { ok: true, chatId: str };
}

