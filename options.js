const chatsContainer = document.getElementById('chatsContainer');
const addChatBtn = document.getElementById('addChatBtn');
const saveBtn = document.getElementById('saveBtn');
const statusEl = document.getElementById('status');
const botTokenEl = document.getElementById('botToken');
const minSizeEl = document.getElementById('minSize');
const askBeforeSendEl = document.getElementById('askBeforeSend');

// Event Delegation for removing chats
chatsContainer.addEventListener('click', (e) => {
    const btn = e.target.closest('.remove-chat');
    if (!btn) return;
    
    const row = btn.closest('.chat-entry');
    if (!row) return;

    row.classList.add('removing');
    setTimeout(() => {
        row.remove();
        if (chatsContainer.children.length === 0) {
            addChatRow();
        }
    }, 150);
});

function addChatRow(name = '', id = '') {
    const tpl = `
        <div class="chat-entry">
            <div class="chat-inputs">
                <input type="text" class="chat-name" placeholder="Name (e.g. My Channel)" value="${name}">
                <input type="text" class="chat-id" placeholder="Chat ID (-100...)" value="${id}">
            </div>
            <button class="icon-btn remove-chat" title="Remove" aria-label="Remove">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
            </button>
        </div>
    `;
    chatsContainer.insertAdjacentHTML('beforeend', tpl);
}

addChatBtn.addEventListener('click', () => addChatRow('', ''));

function showStatus(message, isError = false) {
    statusEl.textContent = message;
    statusEl.className = 'status show ' + (isError ? 'error' : 'success');
    setTimeout(() => statusEl.classList.remove('show'), 3000);
}

saveBtn.addEventListener('click', async () => {
    const originalText = saveBtn.textContent;
    saveBtn.textContent = 'Saving...';
    saveBtn.style.opacity = '0.8';

    const botToken = botTokenEl.value.trim();
    const minSize = parseInt(minSizeEl.value) || 100;
    const askBeforeSend = askBeforeSendEl.checked;

    if (botToken) {
        try {
            const response = await fetch(`https://api.telegram.org/bot${botToken}/getMe`);
            if (!response.ok) {
                showStatus('Invalid Bot Token. Please check BotFather.', true);
                saveBtn.textContent = originalText;
                saveBtn.style.opacity = '1';
                return;
            }
        } catch (error) {
            showStatus('Error validating Bot Token.', true);
            saveBtn.textContent = originalText;
            saveBtn.style.opacity = '1';
            return;
        }
    }

    const chats = [];
    const rows = chatsContainer.getElementsByClassName('chat-entry');
    for (let i = 0; i < rows.length; i++) {
        const row = rows[i];
        if (row.classList.contains('removing')) continue;
        
        const name = row.querySelector('.chat-name').value.trim();
        const id = row.querySelector('.chat-id').value.trim();
        if (id) chats.push({ name: name || 'Default Chat', id });
    }

    chrome.storage.local.set({ botToken, chats, minSize, askBeforeSend }, () => {
        saveBtn.textContent = 'Saved!';
        saveBtn.style.backgroundColor = 'var(--success)';
        saveBtn.style.boxShadow = '0 4px 12px rgba(52, 199, 89, 0.3)';
        showStatus('Settings saved successfully!');

        chrome.runtime.sendMessage({ action: "rebuildContextMenus" });

        setTimeout(() => { 
            saveBtn.textContent = originalText; 
            saveBtn.style.backgroundColor = '';
            saveBtn.style.boxShadow = '';
            saveBtn.style.opacity = '1';
        }, 2000);
    });
});

chrome.storage.local.get(['botToken', 'chats', 'minSize', 'askBeforeSend', 'chatId'], (r) => {
    if (r.botToken) botTokenEl.value = r.botToken;
    if (r.minSize) minSizeEl.value = r.minSize;
    if (r.askBeforeSend !== undefined) askBeforeSendEl.checked = r.askBeforeSend;

    if (r.chats && r.chats.length > 0) {
        const template = document.createElement('template');
        template.innerHTML = `
            <div class="chat-entry">
                <div class="chat-inputs">
                    <input type="text" class="chat-name" placeholder="Name (e.g. My Channel)">
                    <input type="text" class="chat-id" placeholder="Chat ID (-100...)">
                </div>
                <button class="icon-btn remove-chat" title="Remove" aria-label="Remove">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
                </button>
            </div>
        `;
        
        const frag = document.createDocumentFragment();
        for (let i = 0; i < r.chats.length; i++) {
            const clone = template.content.cloneNode(true);
            clone.querySelector('.chat-name').value = r.chats[i].name;
            clone.querySelector('.chat-id').value = r.chats[i].id;
            frag.appendChild(clone);
        }
        chatsContainer.appendChild(frag);
    } else if (r.chatId) {
        addChatRow('Main', r.chatId);
    } else {
        addChatRow();
    }
});
