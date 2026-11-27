((ns) => {
    function createNotificationController(shadowRoot) {
        const toast = document.createElement('div');
        toast.className = 'tg-toast';
        toast.setAttribute('role', 'status');
        toast.setAttribute('aria-live', 'polite');
        shadowRoot.appendChild(toast);

        let hideTimer = null;

        function show(message, type = 'success', durationMs = 3000) {
            if (hideTimer) {
                clearTimeout(hideTimer);
                hideTimer = null;
            }
            toast.textContent = message;
            toast.className = `tg-toast ${type === 'error' ? 'error' : 'success'} show`;
            hideTimer = setTimeout(() => {
                toast.classList.remove('show');
                hideTimer = null;
            }, durationMs);
        }

        return { show };
    }

    ns.notificationController = { createNotificationController };
})(globalThis.__tgSaver = globalThis.__tgSaver || {});

