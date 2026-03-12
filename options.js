const chatsContainer = document.getElementById('chatsContainer');
const addChatBtn = document.getElementById('addChatBtn');

// Render a single chat input row
function addChatRow(name = '', id = '') {
    const row = document.createElement('div');
    row.className = 'chat-entry';
    row.innerHTML = `
        <div class="chat-inputs">
            <input type="text" class="chat-name" placeholder="Name (e.g. My Folder)" value="${name}">
            <input type="text" class="chat-id" placeholder="Chat ID (-100...)" value="${id}">
        </div>
        <button class="remove-chat" title="Remove">&times;</button>
    `;

    row.querySelector('.remove-chat').addEventListener('click', () => {
        row.remove();
        if (chatsContainer.children.length === 0) {
            addChatRow(); // Always keep at least one empty row
        }
    });

    chatsContainer.appendChild(row);
}

// Add empty row on button click
addChatBtn.addEventListener('click', () => addChatRow('', ''));

// Save settings handler
document.getElementById('saveBtn').addEventListener('click', () => {
    const botToken = document.getElementById('botToken').value.trim();
    const minSize = parseInt(document.getElementById('minSize').value) || 100;
    const askBeforeSend = document.getElementById('askBeforeSend').checked;

    // Gather all chats
    const chats = [];
    document.querySelectorAll('.chat-entry').forEach(row => {
        const name = row.querySelector('.chat-name').value.trim();
        const id = row.querySelector('.chat-id').value.trim();
        if (id) {
            chats.push({ name: name || 'Default Chat', id });
        }
    });

    // Save to storage
    chrome.storage.local.set({ botToken, chats, minSize, askBeforeSend }, () => {
        const status = document.getElementById('status');
        status.textContent = 'Settings saved successfully!';

        // Notify background script to re-register context menus
        chrome.runtime.sendMessage({ action: "rebuildContextMenus" });

        setTimeout(() => { status.textContent = ''; }, 3000);
    });
});

// Load existing settings when the page opens
chrome.storage.local.get(['botToken', 'chats', 'minSize', 'askBeforeSend', 'chatId'], (result) => {
    if (result.botToken) document.getElementById('botToken').value = result.botToken;
    if (result.minSize) document.getElementById('minSize').value = result.minSize;
    if (result.askBeforeSend !== undefined) document.getElementById('askBeforeSend').checked = result.askBeforeSend;

    // Handle migration from old single chatId or render saved chats array
    if (result.chats && result.chats.length > 0) {
        result.chats.forEach(chat => addChatRow(chat.name, chat.id));
    } else if (result.chatId) {
        // Migration state: They had an old single ID saved
        addChatRow('Main', result.chatId);
    } else {
        // Start fresh
        addChatRow();
    }
});
