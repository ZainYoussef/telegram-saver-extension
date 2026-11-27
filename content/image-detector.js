((ns) => {
    function createImageDetector({ getMinSize, onHoverEligible, onHoverLeave, isOverlayTarget }) {
        let hoverRaf = null;
        let activeElement = null;

        function isSupportedImageTag(el) {
            return Boolean(el && el.tagName && el.tagName.toUpperCase() === 'IMG');
        }

        function handlePointerOver(e) {
            if (e.pointerType === 'touch') return;
            const target = e.target;
            if (!isSupportedImageTag(target)) return;

            const minSize = getMinSize();
            const intrinsicW = target.width || 0;
            const intrinsicH = target.height || 0;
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

