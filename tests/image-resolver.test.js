import test from 'node:test';
import assert from 'node:assert/strict';
import '../content/provider-adapters.js';
import '../content/image-resolver.js';

const { resolveMedia, parseSrcset } = globalThis.__tgSaver.imageResolver;

function makeImg({
    tagName = 'IMG',
    currentSrc = '',
    src = '',
    attrs = {},
    pictureSources = [],
    naturalWidth = 800,
    naturalHeight = 600
} = {}) {
    return {
        tagName,
        currentSrc,
        src,
        naturalWidth,
        naturalHeight,
        getAttribute(name) {
            return Object.prototype.hasOwnProperty.call(attrs, name) ? attrs[name] : null;
        },
        closest(selector) {
            if (selector === 'picture' && pictureSources.length > 0) {
                return {
                    getElementsByTagName(tag) {
                        if (tag !== 'source') return [];
                        return pictureSources.map((s) => ({
                            getAttribute(n) {
                                return Object.prototype.hasOwnProperty.call(s, n) ? s[n] : null;
                            }
                        }));
                    }
                };
            }
            return null;
        }
    };
}

test('parseSrcset handles w and x descriptors and skips invalid schemes', () => {
    const list = parseSrcset('javascript:alert(1) 2000w, /small.jpg 400w, /large.jpg 1600w', 'https://example.com/page');
    assert.equal(list.length, 2);
    assert.equal(list[0].url, 'https://example.com/small.jpg');
    assert.equal(list[1].url, 'https://example.com/large.jpg');
    assert.equal(list[1].score, 1600);
});

test('resolveMedia uses X, Reddit, and Shopify adapters only on matching hosts', () => {
    const xImg = makeImg({ currentSrc: 'https://pbs.twimg.com/media/abc?format=jpg&name=small' });
    const xRes = resolveMedia(xImg, { baseUri: 'https://x.com/user/status/1', hostname: 'x.com' });
    assert.equal(xRes.ok, true);
    assert.equal(xRes.url, 'https://pbs.twimg.com/media/abc?format=jpg&name=orig');

    const redditImg = makeImg({ currentSrc: 'https://preview.redd.it/abc.png?width=640&auto=webp' });
    const redditRes = resolveMedia(redditImg, { baseUri: 'https://www.reddit.com/r/pics', hostname: 'www.reddit.com' });
    assert.equal(redditRes.ok, true);
    assert.equal(redditRes.url, 'https://i.redd.it/abc.png');

    const nonReddit = resolveMedia(redditImg, { baseUri: 'https://evil-reddit.com/', hostname: 'evil-reddit.com' });
    assert.equal(nonReddit.url, 'https://preview.redd.it/abc.png?width=640&auto=webp');

    const shopifyImg = makeImg({ currentSrc: 'https://cdn.shopify.com/s/files/1/product_400x400.jpg' });
    const shopifyRes = resolveMedia(shopifyImg, { baseUri: 'https://shop.example.com/', hostname: 'shop.example.com' });
    assert.equal(shopifyRes.url, 'https://cdn.shopify.com/s/files/1/product.jpg');
});

test('resolveMedia prefers data-original and large srcset candidates and rejects javascript:', () => {
    const origImg = makeImg({
        currentSrc: 'https://example.com/thumb.jpg',
        attrs: { 'data-original': '/full/hero.jpg' }
    });
    const origRes = resolveMedia(origImg, { baseUri: 'https://example.com/post', hostname: 'example.com' });
    assert.equal(origRes.ok, true);
    assert.equal(origRes.url, 'https://example.com/full/hero.jpg');
    assert.equal(origRes.isOriginal, true);

    const picImg = makeImg({
        currentSrc: 'https://example.com/600.jpg',
        pictureSources: [{ srcset: 'https://example.com/800.jpg 800w, https://example.com/1600.jpg 1600w' }]
    });
    const picRes = resolveMedia(picImg, { baseUri: 'https://example.com/', hostname: 'example.com' });
    assert.equal(picRes.url, 'https://example.com/1600.jpg');

    const badImg = makeImg({ currentSrc: 'javascript:alert(1)', src: 'javascript:alert(1)' });
    assert.equal(resolveMedia(badImg).ok, false);
});

test('resolveMedia preserves best-effort VIDEO resolution', () => {
    const vid = makeImg({ tagName: 'VIDEO', currentSrc: 'https://example.com/clip.mp4' });
    const res = resolveMedia(vid, { baseUri: 'https://example.com/', hostname: 'example.com' });
    assert.equal(res.ok, true);
    assert.equal(res.mediaType, 'video');
    assert.equal(res.url, 'https://example.com/clip.mp4');
});

