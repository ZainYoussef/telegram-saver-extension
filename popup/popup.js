import { ACTIONS } from '../shared/message-types.js';
import { ERROR_CODES } from '../shared/constants.js';

const telegramBadge = document.getElementById('telegramBadge');
const proxyBadge = document.getElementById('proxyBadge');
const defaultDestination = document.getElementById('defaultDestination');
const destinationStatus = document.getElementById('destinationStatus');
const openOptionsBtn = document.getElementById('openOptionsBtn');

function setBadge(el, text, variant) {
    el.textContent = text;
    el.className = `badge badge-${variant}`;
}

function renderTelegramStatus(settings) {
    if (!settings.botToken) {
        setBadge(telegramBadge, 'Not configured', 'warning');
        return;
    }

    const check = settings.lastConnectionCheck;
    if (!check) {
        setBadge(telegramBadge, 'Not tested', 'neutral');
        return;
    }

    if (check.ok) {
        setBadge(telegramBadge, 'Reachable', 'success');
    } else if (check.errorCode === ERROR_CODES.AUTH_ERROR) {
        setBadge(telegramBadge, 'Auth failed', 'danger');
    } else {
        setBadge(telegramBadge, 'Unreachable', 'danger');
    }
}

function renderProxyStatus(proxyStatus) {
    if (!proxyStatus) {
        setBadge(proxyBadge, 'Unknown', 'neutral');
        return;
    }

    switch (proxyStatus.status) {
        case 'configured':
            setBadge(proxyBadge, 'Configured', 'success');
            break;
        case 'proxy_error':
            setBadge(proxyBadge, 'Proxy error', 'danger');
            break;
        case 'conflict':
            setBadge(proxyBadge, 'Conflict', 'warning');
            break;
        case 'disabled':
            setBadge(proxyBadge, 'Disabled', 'neutral');
            break;
        default:
            setBadge(proxyBadge, 'Error', 'danger');
            break;
    }
}

function renderDestinations(chats, defaultChatId) {
    defaultDestination.replaceChildren();

    if (!Array.isArray(chats) || chats.length === 0) {
        const opt = document.createElement('option');
        opt.value = '';
        opt.textContent = 'No destinations configured';
        defaultDestination.appendChild(opt);
        defaultDestination.disabled = true;
        return;
    }

    defaultDestination.disabled = false;
    for (const chat of chats) {
        const opt = document.createElement('option');
        opt.value = chat.id;
        opt.textContent = chat.name || chat.id;
        if (chat.id === defaultChatId) {
            opt.selected = true;
        }
        defaultDestination.appendChild(opt);
    }
}

async function initPopup() {
    const res = await chrome.runtime.sendMessage({ action: ACTIONS.GET_SETTINGS });
    if (!res || !res.success) {
        setBadge(telegramBadge, 'Error', 'danger');
        setBadge(proxyBadge, 'Error', 'danger');
        return;
    }

    renderTelegramStatus(res.settings);
    renderProxyStatus(res.proxyStatus);
    renderDestinations(res.settings.chats, res.settings.defaultChatId);
}

defaultDestination.addEventListener('change', async () => {
    const nextId = defaultDestination.value;
    if (!nextId) return;

    const res = await chrome.runtime.sendMessage({
        action: ACTIONS.SAVE_SETTINGS,
        patch: { defaultChatId: nextId }
    });

    if (res && res.success) {
        destinationStatus.textContent = 'Default destination updated.';
        setTimeout(() => {
            destinationStatus.textContent = '';
        }, 2000);
    }
});

openOptionsBtn.addEventListener('click', () => {
    chrome.runtime.openOptionsPage();
});

initPopup();

