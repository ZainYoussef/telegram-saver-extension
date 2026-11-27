((ns) => {
    const BLOCKED_SCHEMES = new Set([
        'javascript:',
        'vbscript:',
        'file:',
        'chrome:',
        'chrome-extension:',
        'about:'
    ]);

    const LAZY_ATTRS = [
        'data-original',
        'data-full-url',
        'data-highres',
        'data-zoom-src',
        'data-large',
        'data-src',
        'data-url'
    ];

    function normalizeUrl(rawUrl, baseUri) {
        if (typeof rawUrl !== 'string') return null;
        const trimmed = rawUrl.trim();
        if (!trimmed) return null;

        const lower = trimmed.toLowerCase();
        for (const scheme of BLOCKED_SCHEMES) {
            if (lower.startsWith(scheme)) return null;
        }

        try {
            const parsed = new URL(trimmed, baseUri);
            if (parsed.protocol === 'http:' || parsed.protocol === 'https:' || parsed.protocol === 'blob:' || parsed.protocol === 'data:') {
                return {
                    url: parsed.href,
                    isLocalData: parsed.protocol === 'blob:' || parsed.protocol === 'data:'
                };
            }
            return null;
        } catch {
            return null;
        }
    }

    function parseSrcset(srcset, baseUri) {
        if (!srcset || typeof srcset !== 'string') return [];
        const candidates = [];
        const parts = srcset.split(',');

        for (let i = 0; i < parts.length; i++) {
            const tokens = parts[i].trim().split(/\s+/);
            if (!tokens[0]) continue;
            const norm = normalizeUrl(tokens[0], baseUri);
            if (!norm) continue;

            let score = 0;
            if (tokens[1]) {
                const desc = tokens[1].trim().toLowerCase();
                if (desc.endsWith('w')) {
                    score = parseInt(desc.slice(0, -1), 10) || 0;
                } else if (desc.endsWith('x')) {
                    score = Math.round((parseFloat(desc.slice(0, -1)) || 1) * 1000);
                }
            }
            candidates.push({ url: norm.url, isLocalData: norm.isLocalData, score });
        }

        return candidates;
    }

    function resolveMedia(element, options = {}) {
        if (!element) return { ok: false, error: 'No media element' };

        const baseUri = options.baseUri || (typeof document !== 'undefined' ? document.baseURI : 'https://example.com/');
        const hostname = options.hostname || (typeof window !== 'undefined' ? window.location.hostname : '');
        const tag = element.tagName ? element.tagName.toUpperCase() : 'IMG';

        if (tag === 'VIDEO') {
            const rawVideo = element.currentSrc || element.src || '';
            const norm = normalizeUrl(rawVideo, baseUri);
            if (!norm) return { ok: false, error: 'Invalid or missing video URL' };
            return {
                ok: true,
                url: norm.url,
                mediaType: 'video',
                source: element.currentSrc ? 'currentSrc' : 'src',
                isOriginal: false,
                isLocalData: norm.isLocalData,
                naturalWidth: element.videoWidth || 0,
                naturalHeight: element.videoHeight || 0
            };
        }

        const currentRaw = element.currentSrc || '';
        const srcRaw = element.getAttribute ? (element.getAttribute('src') || element.src || '') : (element.src || '');
        const currentNorm = normalizeUrl(currentRaw, baseUri);
        const srcNorm = normalizeUrl(srcRaw, baseUri);

        let chosen = currentNorm || srcNorm;
        let source = currentNorm ? 'currentSrc' : 'src';
        let isOriginal = false;

        if (element.getAttribute) {
            for (let i = 0; i < LAZY_ATTRS.length; i++) {
                const attrName = LAZY_ATTRS[i];
                const attrVal = element.getAttribute(attrName);
                const norm = normalizeUrl(attrVal, baseUri);
                if (norm) {
                    chosen = norm;
                    source = attrName;
                    isOriginal = attrName === 'data-original' || attrName === 'data-full-url';
                    break;
                }
            }
        }

        const srcsetCandidates = [];
        const picture = element.closest ? element.closest('picture') : null;
        if (picture && picture.getElementsByTagName) {
            const sources = picture.getElementsByTagName('source');
            for (let i = 0; i < sources.length; i++) {
                srcsetCandidates.push(...parseSrcset(sources[i].getAttribute('srcset'), baseUri));
                srcsetCandidates.push(...parseSrcset(sources[i].getAttribute('data-srcset'), baseUri));
            }
        }
        if (element.getAttribute) {
            srcsetCandidates.push(...parseSrcset(element.getAttribute('srcset'), baseUri));
            srcsetCandidates.push(...parseSrcset(element.getAttribute('data-srcset'), baseUri));
        }

        if (srcsetCandidates.length > 0 && !isOriginal) {
            srcsetCandidates.sort((a, b) => b.score - a.score);
            const bestCandidate = srcsetCandidates[0];
            if (bestCandidate && (bestCandidate.score >= 1000 || !chosen)) {
                chosen = { url: bestCandidate.url, isLocalData: bestCandidate.isLocalData };
                source = 'srcset';
            }
        }

        if (!chosen) {
            return { ok: false, error: 'No valid image URL found' };
        }

        const adapters = ns.providerAdapters;
        if (!chosen.isLocalData && adapters && typeof adapters.transformProviderUrl === 'function') {
            const adapted = adapters.transformProviderUrl(chosen.url, hostname);
            if (adapted.transformed) {
                chosen = { url: adapted.url, isLocalData: false };
                source = `provider:${adapted.provider}`;
                isOriginal = true;
            }
        }

        return {
            ok: true,
            url: chosen.url,
            mediaType: 'image',
            source,
            isOriginal,
            isLocalData: chosen.isLocalData,
            naturalWidth: element.naturalWidth || element.width || 0,
            naturalHeight: element.naturalHeight || element.height || 0
        };
    }

    ns.imageResolver = {
        parseSrcset,
        resolveMedia
    };
})(globalThis.__tgSaver = globalThis.__tgSaver || {});

