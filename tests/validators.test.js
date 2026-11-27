import test from 'node:test';
import assert from 'node:assert/strict';
import {
    detectImageFormat,
    isSafeRemoteFetchUrl,
    normalizeImageUrl,
    validateChatId,
    validateImageBytes,
    validatePhotoDimensions
} from '../shared/validators.js';

test('normalizeImageUrl resolves relative/protocol-relative URLs and blocks unsafe schemes', () => {
    const rel = normalizeImageUrl('/images/pic.jpg', 'https://example.com/posts/1');
    assert.deepEqual(rel, { ok: true, url: 'https://example.com/images/pic.jpg', isLocalData: false });

    const protoRel = normalizeImageUrl('//cdn.example.com/a.png', 'https://example.com/');
    assert.deepEqual(protoRel, { ok: true, url: 'https://cdn.example.com/a.png', isLocalData: false });

    const blob = normalizeImageUrl('blob:https://example.com/123', 'https://example.com/');
    assert.deepEqual(blob, { ok: true, url: 'blob:https://example.com/123', isLocalData: true });

    assert.equal(normalizeImageUrl('javascript:alert(1)').ok, false);
    assert.equal(normalizeImageUrl('file:///etc/passwd').ok, false);
    assert.equal(normalizeImageUrl('chrome-extension://abc/x.png').ok, false);
});

test('isSafeRemoteFetchUrl blocks localhost, private IPv4, and private/mapped IPv6', () => {
    assert.equal(isSafeRemoteFetchUrl('https://images.example.com/a.jpg').ok, true);
    assert.equal(isSafeRemoteFetchUrl('http://localhost/secret.png').ok, false);
    assert.equal(isSafeRemoteFetchUrl('http://sub.localhost/a.png').ok, false);
    assert.equal(isSafeRemoteFetchUrl('http://127.0.0.1:40000/').ok, false);
    assert.equal(isSafeRemoteFetchUrl('http://0x7f000001/').ok, false);
    assert.equal(isSafeRemoteFetchUrl('http://10.0.0.5/a.jpg').ok, false);
    assert.equal(isSafeRemoteFetchUrl('http://172.16.5.1/a.jpg').ok, false);
    assert.equal(isSafeRemoteFetchUrl('http://192.168.1.1/a.jpg').ok, false);
    assert.equal(isSafeRemoteFetchUrl('http://169.254.169.254/latest/meta-data').ok, false);
    assert.equal(isSafeRemoteFetchUrl('http://[::1]/a.jpg').ok, false);
    assert.equal(isSafeRemoteFetchUrl('http://[::ffff:127.0.0.1]/a.jpg').ok, false);
    assert.equal(isSafeRemoteFetchUrl('http://[fe80::1]/a.jpg').ok, false);
    assert.equal(isSafeRemoteFetchUrl('ftp://example.com/a.jpg').ok, false);
});

test('detectImageFormat and validateImageBytes accept JPEG/PNG/GIF/WebP and reject SVG/HTML', () => {
    const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]);
    assert.equal(detectImageFormat(jpeg).mime, 'image/jpeg');

    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
    assert.equal(detectImageFormat(png).mime, 'image/png');

    const gif = new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 0, 0, 0, 0, 0, 0]);
    assert.equal(detectImageFormat(gif).mime, 'image/gif');

    const webp = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]);
    assert.equal(detectImageFormat(webp).mime, 'image/webp');

    const svgBytes = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"></svg>');
    assert.equal(validateImageBytes(svgBytes.buffer).ok, false);

    const htmlBytes = new TextEncoder().encode('<!DOCTYPE html><html></html>');
    assert.equal(validateImageBytes(htmlBytes.buffer).ok, false);

    assert.equal(validateImageBytes(jpeg.buffer, { maxBytes: 4 }).ok, false);
});

test('validatePhotoDimensions enforces Telegram sum and aspect ratio limits', () => {
    assert.equal(validatePhotoDimensions(1920, 1080).ok, true);
    assert.equal(validatePhotoDimensions(0, 0).ok, true);
    assert.equal(validatePhotoDimensions(6000, 5000).ok, false);
    assert.equal(validatePhotoDimensions(3000, 100).ok, false);
});

test('validateChatId validates format and saved destination membership', () => {
    const chats = [{ id: '-1001234567890', name: 'Channel' }];
    assert.equal(validateChatId('-1001234567890', chats).ok, true);
    assert.equal(validateChatId('-1009999999999', chats).ok, false);
    assert.equal(validateChatId('not a chat id', chats).ok, false);
    assert.equal(validateChatId('@mychannel').ok, true);
});

