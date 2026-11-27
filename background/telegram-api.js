import { ERROR_CODES, MEDIA_TYPES } from '../shared/constants.js';

const TELEGRAM_API_BASE = 'https://api.telegram.org';

function classifyTelegramError(httpStatus, description = '') {
    const desc = String(description || '');
    if (httpStatus === 401 || httpStatus === 404 || /unauthorized/i.test(desc)) {
        return ERROR_CODES.AUTH_ERROR;
    }
    if (httpStatus === 429) {
        return ERROR_CODES.RATE_LIMITED;
    }
    return ERROR_CODES.BAD_REQUEST;
}

async function parseTelegramResponse(res) {
    let json = null;
    try {
        json = await res.json();
    } catch {
        return {
            ok: false,
            status: res.status,
            errorCode: classifyTelegramError(res.status),
            description: `Invalid JSON response from Telegram (HTTP ${res.status})`
        };
    }

    if (res.ok && json && json.ok === true) {
        return {
            ok: true,
            status: res.status,
            result: json.result,
            errorCode: null,
            description: null
        };
    }

    const description = (json && json.description) || `Telegram API error (HTTP ${res.status})`;
    return {
        ok: false,
        status: res.status,
        errorCode: classifyTelegramError(res.status, description),
        description
    };
}

export async function callTelegramJson(botToken, method, body = null, { fetchFn = fetch, keepalive = false } = {}) {
    if (!botToken) {
        return { ok: false, status: 0, errorCode: ERROR_CODES.MISSING_CONFIG, description: 'Missing bot token' };
    }

    const url = `${TELEGRAM_API_BASE}/bot${botToken}/${method}`;
    const init = {
        method: body ? 'POST' : 'GET',
        ...(keepalive ? { keepalive: true } : {})
    };

    if (body) {
        init.headers = { 'Content-Type': 'application/json' };
        init.body = JSON.stringify(body);
    }

    try {
        const res = await fetchFn(url, init);
        return await parseTelegramResponse(res);
    } catch (err) {
        return {
            ok: false,
            status: 0,
            errorCode: ERROR_CODES.NETWORK_ERROR,
            description: err?.message || 'Network request to Telegram failed'
        };
    }
}

export async function callTelegramMultipart(botToken, method, formData, { fetchFn = fetch } = {}) {
    if (!botToken) {
        return { ok: false, status: 0, errorCode: ERROR_CODES.MISSING_CONFIG, description: 'Missing bot token' };
    }

    const url = `${TELEGRAM_API_BASE}/bot${botToken}/${method}`;
    try {
        // Never set keepalive: true on multipart media uploads (64 KiB keepalive body limit)
        const res = await fetchFn(url, {
            method: 'POST',
            body: formData
        });
        return await parseTelegramResponse(res);
    } catch (err) {
        return {
            ok: false,
            status: 0,
            errorCode: ERROR_CODES.NETWORK_ERROR,
            description: err?.message || 'Multipart upload to Telegram failed'
        };
    }
}

export async function getMe(botToken, opts) {
    const res = await callTelegramJson(botToken, 'getMe', null, opts);
    if (!res.ok) return res;
    return {
        ...res,
        botInfo: res.result
    };
}

export async function sendMessage(botToken, { chatId, text, disableWebPagePreview = false }, opts = {}) {
    return callTelegramJson(
        botToken,
        'sendMessage',
        {
            chat_id: chatId,
            text,
            disable_web_page_preview: disableWebPagePreview
        },
        { ...opts, keepalive: true }
    );
}

export async function sendMediaByUrl(botToken, { chatId, mediaUrl, mediaType = MEDIA_TYPES.IMAGE }, opts = {}) {
    const isVideo = mediaType === MEDIA_TYPES.VIDEO;
    const method = isVideo ? 'sendDocument' : 'sendPhoto';
    const field = isVideo ? 'document' : 'photo';

    return callTelegramJson(
        botToken,
        method,
        {
            chat_id: chatId,
            [field]: mediaUrl
        },
        { ...opts, keepalive: true }
    );
}

export async function sendMediaMultipart(botToken, { chatId, blob, filename, mediaType = MEDIA_TYPES.IMAGE }, opts = {}) {
    const isVideo = mediaType === MEDIA_TYPES.VIDEO;
    const method = isVideo ? 'sendDocument' : 'sendPhoto';
    const field = isVideo ? 'document' : 'photo';

    const formData = new FormData();
    formData.append('chat_id', chatId);
    formData.append(field, blob, filename || (isVideo ? 'video.mp4' : 'image.jpg'));

    return callTelegramMultipart(botToken, method, formData, opts);
}

