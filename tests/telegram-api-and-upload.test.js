import test from 'node:test';
import assert from 'node:assert/strict';
import { ERROR_CODES } from '../shared/constants.js';
import { getMe, sendMediaMultipart } from '../background/telegram-api.js';
import { isFallbackEligibleError, safeFetchMedia, uploadMedia } from '../background/image-upload.js';

const VALID_PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);

test('getMe inspects both HTTP status and JSON ok field', async () => {
    const okRes = await getMe('123:ABC', {
        fetchFn: async () => new Response(JSON.stringify({ ok: true, result: { username: 'my_bot' } }), { status: 200 })
    });
    assert.equal(okRes.ok, true);
    assert.equal(okRes.botInfo.username, 'my_bot');

    const authRes = await getMe('bad', {
        fetchFn: async () => new Response(JSON.stringify({ ok: false, description: 'Unauthorized' }), { status: 401 })
    });
    assert.equal(authRes.ok, false);
    assert.equal(authRes.errorCode, ERROR_CODES.AUTH_ERROR);

    const netRes = await getMe('123:ABC', {
        fetchFn: async () => {
            throw new Error('SOCKS5 proxy unreachable');
        }
    });
    assert.equal(netRes.ok, false);
    assert.equal(netRes.errorCode, ERROR_CODES.NETWORK_ERROR);
});

test('sendMediaMultipart does not set keepalive: true', async () => {
    let seenInit = null;
    await sendMediaMultipart(
        '123:ABC',
        { chatId: '-1001', blob: new Blob([VALID_PNG], { type: 'image/png' }), filename: 'a.png' },
        {
            fetchFn: async (_url, init) => {
                seenInit = init;
                return new Response(JSON.stringify({ ok: true, result: { message_id: 7 } }), { status: 200 });
            }
        }
    );
    assert.equal(seenInit.keepalive, undefined);
});

test('isFallbackEligibleError only retries URL-fetch errors, never auth errors', () => {
    assert.equal(
        isFallbackEligibleError({ ok: false, errorCode: ERROR_CODES.BAD_REQUEST, description: 'Bad Request: failed to get HTTP URL content' }),
        true
    );
    assert.equal(
        isFallbackEligibleError({ ok: false, errorCode: ERROR_CODES.AUTH_ERROR, description: 'Unauthorized' }),
        false
    );
    assert.equal(
        isFallbackEligibleError({ ok: false, errorCode: ERROR_CODES.BAD_REQUEST, description: 'Bad Request: chat not found' }),
        false
    );
});

test('safeFetchMedia blocks redirects to private IPs and rejects oversized/non-image payloads', async () => {
    const redirectRes = await safeFetchMedia('https://example.com/pic.png', {
        fetchFn: async () => new Response(null, { status: 302, headers: { location: 'http://127.0.0.1:8080/secret' } })
    });
    assert.equal(redirectRes.ok, false);
    assert.equal(redirectRes.errorCode, ERROR_CODES.UNSAFE_URL);

    const htmlRes = await safeFetchMedia('https://example.com/pic.png', {
        fetchFn: async () => new Response('<html>not an image</html>', { status: 200 })
    });
    assert.equal(htmlRes.ok, false);
    assert.equal(htmlRes.errorCode, ERROR_CODES.UNSUPPORTED_FORMAT);

    const tooBigRes = await safeFetchMedia('https://example.com/pic.png', {
        maxBytes: 4,
        fetchFn: async () => new Response(VALID_PNG, { status: 200 })
    });
    assert.equal(tooBigRes.ok, false);
    assert.equal(tooBigRes.errorCode, ERROR_CODES.PAYLOAD_TOO_LARGE);
});

test('uploadMedia falls back to multipart on eligible URL error and skips fallback on 401', async () => {
    const savedChats = [{ id: '-1001', name: 'Test' }];
    let callCount = 0;

    const fallbackResult = await uploadMedia({
        botToken: '123:ABC',
        chatId: '-1001',
        imageUrl: 'https://example.com/pic.png',
        savedChats,
        fetchFn: async (url) => {
            callCount++;
            if (url.includes('api.telegram.org') && callCount === 1) {
                return new Response(JSON.stringify({ ok: false, description: 'Bad Request: failed to get HTTP URL content' }), { status: 400 });
            }
            if (url === 'https://example.com/pic.png') {
                return new Response(VALID_PNG, { status: 200 });
            }
            return new Response(JSON.stringify({ ok: true, result: { message_id: 42 } }), { status: 200 });
        }
    });
    assert.equal(fallbackResult.success, true);
    assert.equal(fallbackResult.method, 'multipart_fallback');
    assert.equal(fallbackResult.messageId, 42);

    let authCalls = 0;
    const authResult = await uploadMedia({
        botToken: 'bad',
        chatId: '-1001',
        imageUrl: 'https://example.com/pic.png',
        savedChats,
        fetchFn: async () => {
            authCalls++;
            return new Response(JSON.stringify({ ok: false, description: 'Unauthorized' }), { status: 401 });
        }
    });
    assert.equal(authResult.success, false);
    assert.equal(authResult.errorCode, ERROR_CODES.AUTH_ERROR);
    assert.equal(authCalls, 1);
});

