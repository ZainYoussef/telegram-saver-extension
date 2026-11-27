import {
    ERROR_CODES,
    FETCH_TIMEOUT_MS,
    MAX_MULTIPART_PHOTO_BYTES,
    MAX_REDIRECTS,
    MAX_VIDEO_FALLBACK_BYTES,
    MEDIA_TYPES
} from '../shared/constants.js';
import {
    isSafeRemoteFetchUrl,
    normalizeImageUrl,
    validateChatId,
    validateImageBytes,
    validatePhotoDimensions
} from '../shared/validators.js';
import { sendMediaByUrl, sendMediaMultipart } from './telegram-api.js';

const FALLBACK_ELIGIBLE_PATTERNS = [
    /failed to get http url content/i,
    /wrong file identifier\/http url/i,
    /webpage_curl_failed/i,
    /wrong type of the web page content/i,
    /failed to get url/i
];

export function isFallbackEligibleError(apiResult) {
    if (!apiResult || apiResult.ok) return false;
    if (apiResult.errorCode !== ERROR_CODES.BAD_REQUEST) return false;
    const desc = String(apiResult.description || '');
    return FALLBACK_ELIGIBLE_PATTERNS.some((re) => re.test(desc));
}

function decodeDataUrlToArrayBuffer(dataUrl, maxBytes) {
    const commaIdx = dataUrl.indexOf(',');
    if (commaIdx === -1) {
        return { ok: false, error: 'Malformed data URL' };
    }
    const header = dataUrl.slice(5, commaIdx);
    const body = dataUrl.slice(commaIdx + 1);
    const isBase64 = /;base64/i.test(header);

    if (isBase64) {
        const estimatedBytes = Math.ceil((body.length * 3) / 4);
        if (estimatedBytes > maxBytes + 4) {
            return { ok: false, error: `Media exceeds maximum allowed size (${Math.round(maxBytes / (1024 * 1024))} MB)` };
        }
        try {
            const binary = atob(body);
            const bytes = new Uint8Array(binary.length);
            for (let i = 0; i < binary.length; i++) {
                bytes[i] = binary.charCodeAt(i);
            }
            return { ok: true, buffer: bytes.buffer };
        } catch {
            return { ok: false, error: 'Failed to decode base64 image data' };
        }
    }

    try {
        const decoded = decodeURIComponent(body);
        const bytes = new TextEncoder().encode(decoded);
        if (bytes.byteLength > maxBytes) {
            return { ok: false, error: `Media exceeds maximum allowed size (${Math.round(maxBytes / (1024 * 1024))} MB)` };
        }
        return { ok: true, buffer: bytes.buffer };
    } catch {
        return { ok: false, error: 'Failed to decode data URL' };
    }
}

async function readResponseWithLimit(res, maxBytes) {
    const contentLenHeader = res.headers?.get?.('content-length');
    if (contentLenHeader) {
        const declared = Number(contentLenHeader);
        if (Number.isFinite(declared) && declared > maxBytes) {
            return { ok: false, error: `Image exceeds maximum allowed size (${Math.round(maxBytes / (1024 * 1024))} MB)` };
        }
    }

    if (res.body && typeof res.body.getReader === 'function') {
        const reader = res.body.getReader();
        const chunks = [];
        let total = 0;

        while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            if (value) {
                total += value.byteLength;
                if (total > maxBytes) {
                    await reader.cancel().catch(() => {});
                    return { ok: false, error: `Image exceeds maximum allowed size (${Math.round(maxBytes / (1024 * 1024))} MB)` };
                }
                chunks.push(value);
            }
        }

        const merged = new Uint8Array(total);
        let offset = 0;
        for (const chunk of chunks) {
            merged.set(chunk, offset);
            offset += chunk.byteLength;
        }
        return { ok: true, buffer: merged.buffer };
    }

    const buffer = await res.arrayBuffer();
    if (buffer.byteLength > maxBytes) {
        return { ok: false, error: `Image exceeds maximum allowed size (${Math.round(maxBytes / (1024 * 1024))} MB)` };
    }
    return { ok: true, buffer };
}

export async function safeFetchMedia(
    url,
    {
        fetchFn = fetch,
        maxBytes = MAX_MULTIPART_PHOTO_BYTES,
        timeoutMs = FETCH_TIMEOUT_MS,
        maxRedirects = MAX_REDIRECTS,
        mediaType = MEDIA_TYPES.IMAGE
    } = {}
) {
    let currentUrl = url;

    for (let hop = 0; hop <= maxRedirects; hop++) {
        const safety = isSafeRemoteFetchUrl(currentUrl);
        if (!safety.ok) {
            return { ok: false, errorCode: ERROR_CODES.UNSAFE_URL, error: safety.error };
        }

        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), timeoutMs);

        let res;
        try {
            res = await fetchFn(safety.url, {
                method: 'GET',
                credentials: 'omit',
                referrerPolicy: 'no-referrer',
                redirect: 'manual',
                signal: controller.signal
            });
        } catch (err) {
            clearTimeout(timer);
            const isAbort = err?.name === 'AbortError';
            return {
                ok: false,
                errorCode: isAbort ? ERROR_CODES.TIMEOUT : ERROR_CODES.NETWORK_ERROR,
                error: isAbort ? 'Image download timed out' : (err?.message || 'Failed to download image')
            };
        }

        clearTimeout(timer);

        if (res.status >= 300 && res.status < 400) {
            const location = res.headers?.get?.('location');
            if (!location) {
                return { ok: false, errorCode: ERROR_CODES.BAD_REQUEST, error: 'Redirect missing Location header' };
            }
            if (hop === maxRedirects) {
                return { ok: false, errorCode: ERROR_CODES.TOO_MANY_REDIRECTS, error: 'Too many redirects while fetching image' };
            }
            try {
                currentUrl = new URL(location, safety.url).href;
            } catch {
                return { ok: false, errorCode: ERROR_CODES.INVALID_URL, error: 'Invalid redirect URL' };
            }
            continue;
        }

        if (!res.ok) {
            return {
                ok: false,
                errorCode: ERROR_CODES.BAD_REQUEST,
                error: `Image host returned HTTP ${res.status}`
            };
        }

        const bodyRes = await readResponseWithLimit(res, maxBytes);
        if (!bodyRes.ok) {
            return { ok: false, errorCode: ERROR_CODES.PAYLOAD_TOO_LARGE, error: bodyRes.error };
        }

        const validated = validateImageBytes(bodyRes.buffer, { maxBytes, mediaType });
        if (!validated.ok) {
            return { ok: false, errorCode: ERROR_CODES.UNSUPPORTED_FORMAT, error: validated.error };
        }

        const blob = new Blob([bodyRes.buffer], { type: validated.mime });
        return {
            ok: true,
            blob,
            mime: validated.mime,
            filename: `media.${validated.ext}`,
            byteLength: validated.byteLength
        };
    }

    return { ok: false, errorCode: ERROR_CODES.TOO_MANY_REDIRECTS, error: 'Too many redirects' };
}

export async function uploadMedia({
    botToken,
    chatId,
    imageUrl = null,
    mediaData = null,
    mediaType = MEDIA_TYPES.IMAGE,
    width = 0,
    height = 0,
    savedChats = null,
    fetchFn = fetch
}) {
    if (!botToken) {
        return { success: false, errorCode: ERROR_CODES.MISSING_CONFIG, error: 'Missing Bot Token' };
    }

    const chatCheck = validateChatId(chatId, savedChats);
    if (!chatCheck.ok) {
        return { success: false, errorCode: ERROR_CODES.INVALID_CHAT, error: chatCheck.error };
    }

    const isVideo = mediaType === MEDIA_TYPES.VIDEO;
    const maxBytes = isVideo ? MAX_VIDEO_FALLBACK_BYTES : MAX_MULTIPART_PHOTO_BYTES;

    if (!isVideo) {
        const dimCheck = validatePhotoDimensions(width, height);
        if (!dimCheck.ok) {
            return { success: false, errorCode: ERROR_CODES.INVALID_DIMENSIONS, error: dimCheck.error };
        }
    }

    if (mediaData) {
        if (typeof mediaData !== 'string' || !mediaData.startsWith('data:')) {
            return { success: false, errorCode: ERROR_CODES.INVALID_URL, error: 'Invalid local media payload' };
        }

        const decoded = decodeDataUrlToArrayBuffer(mediaData, maxBytes);
        if (!decoded.ok) {
            return { success: false, errorCode: ERROR_CODES.PAYLOAD_TOO_LARGE, error: decoded.error };
        }

        const validated = validateImageBytes(decoded.buffer, { maxBytes, mediaType });
        if (!validated.ok) {
            return { success: false, errorCode: ERROR_CODES.UNSUPPORTED_FORMAT, error: validated.error };
        }

        const blob = new Blob([decoded.buffer], { type: validated.mime });
        const uploadRes = await sendMediaMultipart(
            botToken,
            {
                chatId: chatCheck.chatId,
                blob,
                filename: `media.${validated.ext}`,
                mediaType
            },
            { fetchFn }
        );

        if (!uploadRes.ok) {
            return {
                success: false,
                errorCode: uploadRes.errorCode,
                error: uploadRes.description
            };
        }

        return {
            success: true,
            method: 'multipart_local',
            messageId: uploadRes.result?.message_id ?? null
        };
    }

    const norm = normalizeImageUrl(imageUrl);
    if (!norm.ok || norm.isLocalData) {
        return { success: false, errorCode: ERROR_CODES.INVALID_URL, error: norm.error || 'Invalid remote media URL' };
    }

    const safety = isSafeRemoteFetchUrl(norm.url);
    if (!safety.ok) {
        return { success: false, errorCode: ERROR_CODES.UNSAFE_URL, error: safety.error };
    }

    const directRes = await sendMediaByUrl(
        botToken,
        {
            chatId: chatCheck.chatId,
            mediaUrl: safety.url,
            mediaType
        },
        { fetchFn }
    );

    if (directRes.ok) {
        return {
            success: true,
            method: 'direct',
            messageId: directRes.result?.message_id ?? null
        };
    }

    if (!isFallbackEligibleError(directRes)) {
        return {
            success: false,
            errorCode: directRes.errorCode,
            error: directRes.description
        };
    }

    const fetched = await safeFetchMedia(safety.url, {
        fetchFn,
        maxBytes,
        mediaType
    });

    if (!fetched.ok) {
        return {
            success: false,
            errorCode: fetched.errorCode,
            error: fetched.error
        };
    }

    const multipartRes = await sendMediaMultipart(
        botToken,
        {
            chatId: chatCheck.chatId,
            blob: fetched.blob,
            filename: fetched.filename,
            mediaType
        },
        { fetchFn }
    );

    if (!multipartRes.ok) {
        return {
            success: false,
            errorCode: multipartRes.errorCode,
            error: multipartRes.description
        };
    }

    return {
        success: true,
        method: 'multipart_fallback',
        messageId: multipartRes.result?.message_id ?? null
    };
}

