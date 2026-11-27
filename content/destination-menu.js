((ns) => {
    function createDestinationMenu(shadowRoot, { onSelect }) {
        const menu = document.createElement('div');
        menu.className = 'tg-menu';
        menu.setAttribute('role', 'menu');
        menu.setAttribute('aria-label', 'Send image to destination');
        menu.tabIndex = -1;
        shadowRoot.appendChild(menu);

        let isOpen = false;
        let capturedContext = null;
        let optionButtons = [];
        let focusedIndex = 0;

        function close() {
            if (!isOpen) return;
            isOpen = false;
            capturedContext = null;
            optionButtons = [];
            menu.classList.remove('show');
            menu.replaceChildren();
        }

        function chooseOption(chatId) {
            const ctx = capturedContext;
            close();
            if (ctx) {
                onSelect(ctx, chatId);
            }
        }

        function focusOption(index) {
            if (optionButtons.length === 0) return;
            focusedIndex = ((index % optionButtons.length) + optionButtons.length) % optionButtons.length;
            optionButtons[focusedIndex].focus();
        }

        menu.addEventListener('keydown', (e) => {
            if (!e.isTrusted || !isOpen) return;

            if (e.key === 'Escape') {
                e.preventDefault();
                e.stopPropagation();
                close();
                return;
            }
            if (e.key === 'ArrowDown') {
                e.preventDefault();
                focusOption(focusedIndex + 1);
                return;
            }
            if (e.key === 'ArrowUp') {
                e.preventDefault();
                focusOption(focusedIndex - 1);
                return;
            }
            if (e.key === 'Home') {
                e.preventDefault();
                focusOption(0);
                return;
            }
            if (e.key === 'End') {
                e.preventDefault();
                focusOption(optionButtons.length - 1);
                return;
            }
            if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                e.stopPropagation();
                const activeBtn = optionButtons[focusedIndex];
                if (activeBtn) {
                    chooseOption(activeBtn.dataset.chatId);
                }
            }
        });

        function open({ anchorRect, chats, context }) {
            close();
            if (!Array.isArray(chats) || chats.length === 0) return;

            capturedContext = context;
            isOpen = true;

            const header = document.createElement('div');
            header.className = 'tg-menu-header';
            header.textContent = 'Send to';
            menu.appendChild(header);

            optionButtons = [];
            for (const chat of chats) {
                const opt = document.createElement('button');
                opt.type = 'button';
                opt.className = 'tg-menu-item';
                opt.setAttribute('role', 'menuitem');
                opt.dataset.chatId = chat.id;
                opt.textContent = chat.name || chat.id;
                opt.addEventListener('click', (ev) => {
                    if (!ev.isTrusted) return;
                    ev.stopPropagation();
                    chooseOption(chat.id);
                });
                menu.appendChild(opt);
                optionButtons.push(opt);
            }

            const estimatedHeight = Math.min(260, 34 + chats.length * 34);
            const menuWidth = 180;
            let top = anchorRect.bottom + 6;
            let left = anchorRect.left;
            if (top + estimatedHeight > window.innerHeight - 8) {
                top = Math.max(8, anchorRect.top - estimatedHeight - 6);
            }
            if (left + menuWidth > window.innerWidth - 8) {
                left = Math.max(8, window.innerWidth - menuWidth - 8);
            }

            menu.style.transform = `translate3d(${Math.round(left)}px, ${Math.round(top)}px, 0)`;
            menu.classList.add('show');
            requestAnimationFrame(() => focusOption(0));
        }

        return {
            open,
            close,
            isOpen: () => isOpen,
            containsTarget: (el) => el === menu || menu.contains(el)
        };
    }

    ns.destinationMenu = { createDestinationMenu };
})(globalThis.__tgSaver = globalThis.__tgSaver || {});

