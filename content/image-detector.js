((ns) => {
    function createImageDetector({ getMinSize, onHoverEligible, onHoverLeave, isOverlayTarget }) {
        let hoverRaf = null;
        let activeElement = null;

        function isSupportedMediaTag(el) {
            if (!el || !el.tagName) return false;
            const tag = el.tagName.toUpperCase();
            return tag === 'IMG' || tag === 'VIDEO';
        }

        function handlePointerOver(e) {
            if (e.pointerType === 'touch') return;
            const target = e.target;
            if (!isSupportedMediaTag(target)) return;

            const minSize = getMinSize();
            const intrinsicW = target.width || target.videoWidth || 0;
            const intrinsicH = target.height || target.videoHeight || 0;
            if (intrinsicW > 0 && (intrinsicW < minSize || intrinsicH < minSize)) return;

            if (hoverRaf) cancelAnimationFrame(hoverRaf);
            hoverRaf = requestAnimationFrame(() => {
                hoverRaf = null;
                const rect = target.getBoundingClientRect();
                if (rect.width < minSize || rect.height < minSize) return;
                activeElement = target;
                onHoverEligible(target);
            });
        }

        function handlePointerOut(e) {
            if (e.pointerType === 'touch') return;
            if (!activeElement) return;
            const target = e.target;
            if (target !== activeElement && !isOverlayTarget(target)) return;

            const related = e.relatedTarget;
            if (related && (related === activeElement || isOverlayTarget(related))) return;

            onHoverLeave(activeElement);
        }

        document.addEventListener('pointerover', handlePointerOver, { passive: true, capture: true });
        document.addEventListener('pointerout', handlePointerOut, { passive: true, capture: true });

        return {
            clearActive: () => { activeElement = null; }
        };
    }

    ns.imageDetector = { createImageDetector };
})(globalThis.__tgSaver = globalThis.__tgSaver || {});

