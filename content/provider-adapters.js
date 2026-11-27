((ns) => {
    function isHostOrSubdomain(hostname, domain) {
        return hostname === domain || hostname.endsWith(`.${domain}`);
    }

    function transformProviderUrl(urlString, pageHostname = '') {
        let parsed;
        try {
            parsed = new URL(urlString);
        } catch {
            return { url: urlString, transformed: false };
        }

        const pageHost = String(pageHostname || '').toLowerCase();
        const urlHost = parsed.hostname.toLowerCase();

        if (
            isHostOrSubdomain(pageHost, 'x.com') ||
            isHostOrSubdomain(pageHost, 'twitter.com') ||
            urlHost === 'pbs.twimg.com'
        ) {
            if (parsed.searchParams.has('name')) {
                parsed.searchParams.set('name', 'orig');
                return { url: parsed.href, transformed: true, provider: 'x' };
            }
        }

        if (
            (isHostOrSubdomain(pageHost, 'reddit.com') || isHostOrSubdomain(pageHost, 'redd.it')) &&
            urlHost === 'preview.redd.it'
        ) {
            parsed.hostname = 'i.redd.it';
            parsed.search = '';
            return { url: parsed.href, transformed: true, provider: 'reddit' };
        }

        if (urlHost === 'cdn.shopify.com' || parsed.pathname.includes('/cdn/shop/')) {
            const cleanedPath = parsed.pathname.replace(/_\d+x\d+(?=\.(?:jpg|jpeg|png|webp)$)/i, '');
            if (cleanedPath !== parsed.pathname) {
                parsed.pathname = cleanedPath;
                return { url: parsed.href, transformed: true, provider: 'shopify' };
            }
        }

        return { url: urlString, transformed: false };
    }

    ns.providerAdapters = {
        transformProviderUrl
    };
})(globalThis.__tgSaver = globalThis.__tgSaver || {});

