((ns) => {
    const SVG_NS = 'http://www.w3.org/2000/svg';

    function createSvgIcon(state) {
        const svg = document.createElementNS(SVG_NS, 'svg');
        svg.setAttribute('width', '14');
        svg.setAttribute('height', '14');
        svg.setAttribute('viewBox', '0 0 24 24');
        svg.setAttribute('fill', 'none');
        svg.setAttribute('stroke', 'currentColor');
        svg.setAttribute('stroke-width', '2.25');
        svg.setAttribute('stroke-linecap', 'round');
        svg.setAttribute('stroke-linejoin', 'round');
        svg.setAttribute('aria-hidden', 'true');

        if (state === 'sending') {
            svg.classList.add('tg-spin');
            const path = document.createElementNS(SVG_NS, 'path');
            path.setAttribute('d', 'M21 12a9 9 0 1 1-6.219-8.56');
            svg.appendChild(path);
        } else if (state === 'sent') {
            const poly = document.createElementNS(SVG_NS, 'polyline');
            poly.setAttribute('points', '20 6 9 17 4 12');
            svg.appendChild(poly);
        } else if (state === 'failed' || state === 'unknown') {
            const circle = document.createElementNS(SVG_NS, 'circle');
            circle.setAttribute('cx', '12');
            circle.setAttribute('cy', '12');
            circle.setAttribute('r', '10');
            const l1 = document.createElementNS(SVG_NS, 'line');
            l1.setAttribute('x1', '15');
            l1.setAttribute('y1', '9');
            l1.setAttribute('x2', '9');
            l1.setAttribute('y2', '15');
            const l2 = document.createElementNS(SVG_NS, 'line');
            l2.setAttribute('x1', '9');
            l2.setAttribute('y1', '9');
            l2.setAttribute('x2', '15');
            l2.setAttribute('y2', '15');
            svg.append(circle, l1, l2);
        } else {
            const line = document.createElementNS(SVG_NS, 'line');
            line.setAttribute('x1', '22');
            line.setAttribute('y1', '2');
            line.setAttribute('x2', '11');
            line.setAttribute('y2', '13');
            const poly = document.createElementNS(SVG_NS, 'polygon');
            poly.setAttribute('points', '22 2 15 22 11 13 2 9 22 2');
            svg.append(line, poly);
        }
        return svg;
    }

    const STATE_LABELS = {
        idle: 'Save',
        resolving: 'Sending…',
        sending: 'Sending…',
        sent: 'Sent',
        failed: 'Failed',
        unknown: 'Check TG'
    };

    function createOverlayController(shadowRoot, { onActivate, isMenuOpen }) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'tg-save-btn';
        btn.setAttribute('aria-label', 'Save image to Telegram');
        shadowRoot.appendChild(btn);

        let currentElement = null;
        let visible = false;
        let trackingActive = false;
        let repositionRaf = null;
        const elementStates = new WeakMap();

        function renderState(state) {
            const label = STATE_LABELS[state] || STATE_LABELS.idle;
            btn.dataset.state = state;
            btn.replaceChildren(createSvgIcon(state), Object.assign(document.createElement('span'), { textContent: label }));
        }

        renderState('idle');

        function isInViewport(rect) {
            const vw = window.innerWidth;
            const vh = window.innerHeight;
            return rect.width > 0 && rect.height > 0 && rect.bottom > 0 && rect.top < vh && rect.right > 0 && rect.left < vw;
        }

        function updatePosition() {
            if (!currentElement || !visible) return;
            const rect = currentElement.getBoundingClientRect();
            if (!isInViewport(rect)) {
                if (!isMenuOpen()) hide();
                return;
            }
            const top = Math.max(8, Math.min(window.innerHeight - 44, rect.top + 10));
            const left = Math.max(8, Math.min(window.innerWidth - 100, rect.left + 10));
            btn.style.transform = `translate3d(${Math.round(left)}px, ${Math.round(top)}px, 0)`;
        }

        function scheduleReposition() {
            if (repositionRaf) return;
            repositionRaf = requestAnimationFrame(() => {
                repositionRaf = null;
                updatePosition();
            });
        }

        function attachTracking() {
            if (trackingActive) return;
            trackingActive = true;
            window.addEventListener('scroll', scheduleReposition, { capture: true, passive: true });
            window.addEventListener('resize', scheduleReposition, { passive: true });
        }

        function detachTracking() {
            if (!trackingActive) return;
            trackingActive = false;
            window.removeEventListener('scroll', scheduleReposition, { capture: true });
            window.removeEventListener('resize', scheduleReposition);
            if (repositionRaf) {
                cancelAnimationFrame(repositionRaf);
                repositionRaf = null;
            }
        }

        function showForElement(el) {
            currentElement = el;
            visible = true;
            renderState(elementStates.get(el) || 'idle');
            updatePosition();
            btn.classList.add('visible');
            attachTracking();
        }

        function hide() {
            visible = false;
            btn.classList.remove('visible');
            detachTracking();
        }

        function setElementState(el, state) {
            elementStates.set(el, state);
            if (currentElement === el) {
                renderState(state);
            }
        }

        function getElementState(el) {
            return elementStates.get(el) || 'idle';
        }

        btn.addEventListener('click', (e) => {
            if (!e.isTrusted) return;
            if (!currentElement) return;
            e.stopPropagation();
            onActivate(currentElement, btn.getBoundingClientRect());
        });

        return {
            showForElement,
            hide,
            setElementState,
            getElementState,
            getCurrentElement: () => currentElement,
            isVisible: () => visible,
            isButtonTarget: (el) => el === btn || btn.contains(el),
            getButtonRect: () => btn.getBoundingClientRect()
        };
    }

    ns.overlayController = { createOverlayController };
})(globalThis.__tgSaver = globalThis.__tgSaver || {});

