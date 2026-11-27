export const UPLOAD_STATES = Object.freeze({
    IDLE: 'idle',
    RESOLVING: 'resolving',
    READY: 'ready',
    SENDING: 'sending',
    SENT: 'sent',
    FAILED: 'failed',
    UNKNOWN: 'unknown'
});

export const MEDIA_TYPES = Object.freeze({
    IMAGE: 'image',
    VIDEO: 'video'
});

// Telegram Bot API limits for sendPhoto
export const MAX_DIRECT_PHOTO_BYTES = 5 * 1024 * 1024;     // 5 MB
export const MAX_MULTIPART_PHOTO_BYTES = 10 * 1024 * 1024; // 10 MB
export const MAX_VIDEO_FALLBACK_BYTES = 50 * 1024 * 1024;  // 50 MB (best-effort secondary)

export const MAX_PHOTO_DIMENSION_SUM = 10000;
export const MAX_PHOTO_ASPECT_RATIO = 20;

export const FETCH_TIMEOUT_MS = 15000;
export const MAX_REDIRECTS = 3;

export const ALLOWED_IMAGE_MIME_TYPES = Object.freeze([
    'image/jpeg',
    'image/png',
    'image/gif',
    'image/webp'
]);

export const ERROR_CODES = Object.freeze({
    MISSING_CONFIG: 'MISSING_CONFIG',
    INVALID_URL: 'INVALID_URL',
    UNSAFE_URL: 'UNSAFE_URL',
    INVALID_CHAT: 'INVALID_CHAT',
    INVALID_DIMENSIONS: 'INVALID_DIMENSIONS',
    PAYLOAD_TOO_LARGE: 'PAYLOAD_TOO_LARGE',
    UNSUPPORTED_FORMAT: 'UNSUPPORTED_FORMAT',
    TIMEOUT: 'TIMEOUT',
    TOO_MANY_REDIRECTS: 'TOO_MANY_REDIRECTS',
    AUTH_ERROR: 'AUTH_ERROR',
    BAD_REQUEST: 'BAD_REQUEST',
    RATE_LIMITED: 'RATE_LIMITED',
    NETWORK_ERROR: 'NETWORK_ERROR',
    DUPLICATE_REQUEST: 'DUPLICATE_REQUEST',
    UNKNOWN_OUTCOME: 'UNKNOWN_OUTCOME'
});

