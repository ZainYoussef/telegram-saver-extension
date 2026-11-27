import { ACTIONS } from '../shared/message-types.js';
import { ERROR_CODES } from '../shared/constants.js';

const CHAT_ID_RE = /^(?:-?\d+|@[a-zA-Z0-9_]{5,})$/;

const saveAllBtn = document.getElementById('saveAllBtn');
const globalStatus = document.getElementById('globalStatus');
const botTokenInput = document.getElementById('botToken');
const toggleTokenBtn = document.getElementById('toggleTokenBtn');
const tokenStatusBadge = document.getElementById('tokenStatusBadge');
const proxyStatusBadge = document.getElementById('proxyStatusBadge');
const proxyEnabled = document.getElementById('proxyEnabled');
const proxyScheme = document.getElementById('proxyScheme');
const proxyHost = document.getElementById('proxyHost');
const proxyPort = document.getElementById('proxyPort');
const proxyTypeText = document.getElementById('proxyTypeText');
const proxyEndpointText = document.getElementById('proxyEndpointText');
const proxyRoutingText = document.getElementById('proxyRoutingText');
const telegramReachText = document.getElementById('telegramReachText');
const proxyDiagnostic = document.getElementById('proxyDiagnostic');
const allowDirectFallback = document.getElementById('allowDirectFallback');
const testConnectionBtn = document.getElementById('testConnectionBtn');
const chatsContainer = document.getElementById('chatsContainer');
const chatsEmptyState = document.getElementById('chatsEmptyState');
const addChatBtn = document.getElementById('addChatBtn');
const askBeforeSend = document.getElementById('askBeforeSend');
const minSizeInput = document.getElementById('minSize');
const minSizeHint = document.getElementById('minSizeHint');
const versionLabel = document.getElementById('versionLabel');

let savedBotToken = '';
let selectedDefaultChatId = null;

function setBadge(el, text, variant) {
    el.textContent = text;
    el.className = `badge badge-${variant}`;
}

function showGlobalStatus(text, isError = false) {
    globalStatus.textContent = text;
    globalStatus.className = `status-banner ${isError ? 'error' : 'success'}`;
}

function syncEmptyState() {
    const hasRows = chatsContainer.children.length > 0;
    chatsEmptyState.classList.toggle('hidden', hasRows);
}

function createChatRow({ id = '', name = '', isDefault = false } = {}) {
    const row = document.createElement('div');
    row.className = 'chat-row';

    const defaultWrap = document.createElement('label');
    defaultWrap.className = 'chat-default-wrap';
    defaultWrap.title = 'Set as default destination';

    const radio = document.createElement('input');
    radio.type = 'radio';
    radio.name = 'defaultChat';
    radio.checked = isDefault;
    radio.addEventListener('change', () => {
        if (radio.checked) {
            selectedDefaultChatId = idInput.value.trim() || null;
        }
    });

    const defaultLabel = document.createElement('span');
    defaultLabel.textContent = 'Default';
    defaultWrap.append(radio, defaultLabel);

    const nameWrap = document.createElement('div');
    nameWrap.className = 'chat-field-wrap';
    const nameInput = document.createElement('input');
    nameInput.type = 'text';
    nameInput.className = 'input chat-name';
    nameInput.placeholder = 'Name (e.g. Personal Channel)';
    nameInput.value = name;
    nameWrap.appendChild(nameInput);

    const idWrap = document.createElement('div');
    idWrap.className = 'chat-field-wrap';
    const idInput = document.createElement('input');
    idInput.type = 'text';
    idInput.className = 'input chat-id';
    idInput.placeholder = 'Chat ID (-100... or @channel)';
    idInput.value = id;
    const idError = document.createElement('span');
    idError.className = 'chat-error hidden';
    idWrap.append(idInput, idError);

    idInput.addEventListener('input', () => {
        idInput.classList.remove('invalid');
        idError.classList.add('hidden');
        if (radio.checked) {
            selectedDefaultChatId = idInput.value.trim() || null;
        }
    });

    const removeBtn = document.createElement('button');
    removeBtn.type = 'button';
    removeBtn.className = 'btn-danger-ghost';
    removeBtn.textContent = 'Remove';
    removeBtn.addEventListener('click', () => {
        row.remove();
        if (chatsContainer.children.length > 0 && !chatsContainer.querySelector('input[name="defaultChat"]:checked')) {
            const firstRadio = chatsContainer.querySelector('input[name="defaultChat"]');
            if (firstRadio) firstRadio.checked = true;
        }
        syncEmptyState();
    });

    row.append(defaultWrap, nameWrap, idWrap, removeBtn);
    chatsContainer.appendChild(row);
    syncEmptyState();
    return row;
}

function renderProxyStatus(proxyStatus) {
    if (!proxyStatus) {
        setBadge(proxyStatusBadge, 'Unknown', 'neutral');
        proxyRoutingText.textContent = 'Unknown';
        return;
    }

    proxyTypeText.textContent = proxyStatus.scheme === 'PROXY' ? 'HTTP' : 'SOCKS5';
    proxyEndpointText.textContent = proxyStatus.endpoint || '127.0.0.1:40000';

    switch (proxyStatus.status) {
        case 'configured':
            setBadge(proxyStatusBadge, 'Configured', 'success');
            proxyRoutingText.textContent = 'Configured';
            break;
        case 'disabled':
            setBadge(proxyStatusBadge, 'Disabled', 'neutral');
            proxyRoutingText.textContent = 'Direct (proxy off)';
            break;
        case 'proxy_error':
            setBadge(proxyStatusBadge, 'Proxy error', 'danger');
            proxyRoutingText.textContent = 'Configured (proxy error reported)';
            break;
        case 'conflict':
            setBadge(proxyStatusBadge, 'Conflict', 'warning');
            proxyRoutingText.textContent = 'Configuration conflict';
            break;
        default:
            setBadge(proxyStatusBadge, 'Error', 'danger');
            proxyRoutingText.textContent = 'Error';
            break;
    }

    if (proxyStatus.conflictReason || proxyStatus.lastError) {
        proxyDiagnostic.classList.remove('hidden');
        proxyDiagnostic.textContent = proxyStatus.conflictReason
            || `${proxyStatus.lastError.error}${proxyStatus.lastError.details ? ` — ${proxyStatus.lastError.details}` : ''}`;
    } else {
        proxyDiagnostic.classList.add('hidden');
        proxyDiagnostic.textContent = '';
    }
}

function renderConnectionCheck(check, hasToken) {
    if (!hasToken) {
        setBadge(tokenStatusBadge, 'Not configured', 'warning');
        telegramReachText.textContent = 'No token';
        return;
    }
    if (!check) {
        setBadge(tokenStatusBadge, 'Not tested', 'neutral');
        telegramReachText.textContent = 'Not tested';
        return;
    }
    if (check.ok) {
        const label = check.botUsername ? `Reachable (@${check.botUsername})` : 'Reachable';
        setBadge(tokenStatusBadge, label, 'success');
        telegramReachText.textContent = 'Reachable';
    } else if (check.errorCode === ERROR_CODES.AUTH_ERROR) {
        setBadge(tokenStatusBadge, 'Authentication failed', 'danger');
        telegramReachText.textContent = 'Auth failed';
    } else {
        setBadge(tokenStatusBadge, 'Unreachable', 'danger');
        telegramReachText.textContent = check.error || 'Unreachable';
    }
}

toggleTokenBtn.addEventListener('click', () => {
    const isPassword = botTokenInput.type === 'password';
    botTokenInput.type = isPassword ? 'text' : 'password';
    toggleTokenBtn.textContent = isPassword ? 'Hide' : 'Show';
});

addChatBtn.addEventListener('click', () => {
    const isFirst = chatsContainer.children.length === 0;
    createChatRow({ isDefault: isFirst });
});

testConnectionBtn.addEventListener('click', async () => {
    testConnectionBtn.disabled = true;
    testConnectionBtn.textContent = 'Testing…';
    try {
        const candidateToken = botTokenInput.value.trim();
        const res = await chrome.runtime.sendMessage({
            action: ACTIONS.TEST_CONNECTION,
            botToken: candidateToken || undefined,
            persistCheck: candidateToken === savedBotToken
        });
        renderProxyStatus(res?.proxyStatus);
        renderConnectionCheck(res, Boolean(candidateToken || savedBotToken));
        if (res?.success) {
            showGlobalStatus(`Connected to Telegram${res.botUsername ? ` as @${res.botUsername}` : ''}.`);
        } else {
            showGlobalStatus(res?.error || 'Telegram connection test failed.', true);
        }
    } finally {
        testConnectionBtn.disabled = false;
        testConnectionBtn.textContent = 'Test Telegram connection';
    }
});

saveAllBtn.addEventListener('click', async () => {
    const minSize = Number.parseInt(minSizeInput.value, 10);
    if (!Number.isFinite(minSize) || minSize < 10) {
        minSizeInput.classList.add('invalid');
        minSizeHint.classList.add('error');
        minSizeHint.textContent = 'Minimum dimension must be at least 10 px.';
        showGlobalStatus('Please fix validation errors before saving.', true);
        return;
    }
    minSizeInput.classList.remove('invalid');
    minSizeHint.classList.remove('error');
    minSizeHint.textContent = 'Applies to both rendered width and height. Smaller images will not show the hover button.';

    const chats = [];
    let defaultChatId = null;
    let hasRowErrors = false;

    for (const row of chatsContainer.querySelectorAll('.chat-row')) {
        const nameVal = row.querySelector('.chat-name').value.trim();
        const idInput = row.querySelector('.chat-id');
        const idErr = row.querySelector('.chat-error');
        const idVal = idInput.value.trim();
        const isChecked = row.querySelector('input[name="defaultChat"]').checked;

        if (!idVal && !nameVal) continue;

        if (!CHAT_ID_RE.test(idVal)) {
            hasRowErrors = true;
            idInput.classList.add('invalid');
            idErr.textContent = 'Enter a numeric Chat ID (e.g. -100...) or @username.';
            idErr.classList.remove('hidden');
            continue;
        }

        chats.push({ id: idVal, name: nameVal || 'Default Chat' });
        if (isChecked) defaultChatId = idVal;
    }

    if (hasRowErrors) {
        showGlobalStatus('Please fix invalid destination Chat IDs.', true);
        return;
    }

    if (!defaultChatId && chats.length > 0) {
        defaultChatId = chats[0].id;
    }

    saveAllBtn.disabled = true;
    saveAllBtn.textContent = 'Saving…';

    try {
        const nextProxy = {
            enabled: proxyEnabled.checked,
            scheme: proxyScheme.value === 'PROXY' ? 'PROXY' : 'SOCKS5',
            host: proxyHost.value.trim() || '127.0.0.1',
            port: Number.parseInt(proxyPort.value, 10) || 40000,
            allowDirectFallback: allowDirectFallback.checked
        };

        // Sync proxy first so getMe validation uses the updated proxy setting
        await chrome.runtime.sendMessage({
            action: ACTIONS.UPDATE_PROXY_SETTINGS,
            proxy: nextProxy
        });

        const candidateToken = botTokenInput.value.trim();
        let nextToken = savedBotToken;
        let checkRecord = null;

        if (candidateToken && candidateToken !== savedBotToken) {
            const testRes = await chrome.runtime.sendMessage({
                action: ACTIONS.TEST_CONNECTION,
                botToken: candidateToken,
                persistCheck: false
            });

            if (!testRes || !testRes.success) {
                renderConnectionCheck(testRes, Boolean(savedBotToken || candidateToken));
                renderProxyStatus(testRes?.proxyStatus);
                showGlobalStatus(
                    `New bot token validation failed (${testRes?.error || 'unknown error'}). Previous token was preserved.`,
                    true
                );
                return;
            }
            nextToken = candidateToken;
            checkRecord = {
                ok: true,
                errorCode: null,
                botUsername: testRes.botUsername || null,
                error: null,
                checkedAt: Date.now()
            };
        } else if (!candidateToken) {
            nextToken = '';
            checkRecord = null;
        }

        const patch = {
            botToken: nextToken,
            chats,
            defaultChatId,
            minSize,
            askBeforeSend: askBeforeSend.checked,
            proxy: nextProxy,
            ...(checkRecord ? { lastConnectionCheck: checkRecord } : {})
        };

        const saveRes = await chrome.runtime.sendMessage({
            action: ACTIONS.SAVE_SETTINGS,
            patch
        });

        if (saveRes && saveRes.success) {
            savedBotToken = saveRes.settings.botToken;
            selectedDefaultChatId = saveRes.settings.defaultChatId;
            renderConnectionCheck(saveRes.settings.lastConnectionCheck, Boolean(savedBotToken));
            const statusRes = await chrome.runtime.sendMessage({ action: ACTIONS.GET_PROXY_STATUS });
            renderProxyStatus(statusRes?.proxyStatus);
            showGlobalStatus('Settings saved.');
        } else {
            showGlobalStatus(saveRes?.error || 'Failed to save settings.', true);
        }
    } finally {
        saveAllBtn.disabled = false;
        saveAllBtn.textContent = 'Save Changes';
    }
});

async function initOptions() {
    const manifest = chrome.runtime.getManifest();
    versionLabel.textContent = `v${manifest.version}`;

    const res = await chrome.runtime.sendMessage({ action: ACTIONS.GET_SETTINGS });
    if (!res || !res.success) {
        showGlobalStatus('Failed to load settings.', true);
        return;
    }

    const { settings, proxyStatus } = res;
    savedBotToken = settings.botToken || '';
    selectedDefaultChatId = settings.defaultChatId || null;

    botTokenInput.value = savedBotToken;
    minSizeInput.value = settings.minSize ?? 100;
    askBeforeSend.checked = Boolean(settings.askBeforeSend);
    proxyEnabled.checked = Boolean(settings.proxy?.enabled);
    proxyScheme.value = settings.proxy?.scheme || 'SOCKS5';
    proxyHost.value = settings.proxy?.host || '127.0.0.1';
    proxyPort.value = settings.proxy?.port || 40000;
    allowDirectFallback.checked = settings.proxy?.allowDirectFallback !== false;

    chatsContainer.replaceChildren();
    if (settings.chats && settings.chats.length > 0) {
        for (const chat of settings.chats) {
            createChatRow({
                id: chat.id,
                name: chat.name,
                isDefault: chat.id === selectedDefaultChatId
            });
        }
    } else {
        syncEmptyState();
    }

    renderProxyStatus(proxyStatus);
    renderConnectionCheck(settings.lastConnectionCheck, Boolean(savedBotToken));
}

initOptions();

