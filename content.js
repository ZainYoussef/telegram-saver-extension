// Create the floating save button
const saveBtn = document.createElement('button');
saveBtn.style.cssText = `
  position: absolute;
  z-index: 999999;
  background: rgba(0, 136, 204, 0.9);
  color: white;
  border: none;
  border-radius: 20px;
  padding: 4px 8px;
  cursor: pointer;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
  font-size: 11px;
  font-weight: 600;
  display: none;
  align-items: center;
  gap: 4px;
  pointer-events: auto;
  box-shadow: 0 4px 6px rgba(0,0,0,0.1);
  backdrop-filter: blur(4px);
  transition: transform 0.1s ease, background 0.2s ease;
`;
document.body.appendChild(saveBtn);

let currentImageElement = null;
const imageStates = new WeakMap();

let minImageSize = 100;
let savedChats = [];
let askBeforeSend = false;

function loadSettings() {
    chrome.storage.local.get(['minSize', 'chats', 'askBeforeSend'], (result) => {
        if (result.minSize) minImageSize = parseInt(result.minSize);
        if (result.chats) savedChats = result.chats;
        if (result.askBeforeSend !== undefined) askBeforeSend = result.askBeforeSend;
    });
}
loadSettings();

chrome.storage.onChanged.addListener((changes) => {
    if (changes.minSize) minImageSize = parseInt(changes.minSize.newValue);
    if (changes.chats) savedChats = changes.chats.newValue;
    if (changes.askBeforeSend) askBeforeSend = changes.askBeforeSend.newValue;
});

const icons = {
    idle: `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="flex-shrink:0"><line x1="22" y1="2" x2="11" y2="13"></line><polygon points="22 2 15 22 11 13 2 9 22 2"></polygon></svg>`,
    sending: `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="flex-shrink:0; transform-origin: center center"><path d="M21 12a9 9 0 1 1-6.219-8.56"><animateTransform attributeName="transform" type="rotate" from="0 12 12" to="360 12 12" dur="1s" repeatCount="indefinite"/></path></svg>`,
    sent: `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="flex-shrink:0"><polyline points="20 6 9 17 4 12"></polyline></svg>`,
    failed: `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="flex-shrink:0"><circle cx="12" cy="12" r="10"></circle><line x1="15" y1="9" x2="9" y2="15"></line><line x1="9" y1="9" x2="15" y2="15"></line></svg>`
};

// Helper to update button text based on image state
function updateButtonTextForImage(img) {
    if (!img) return;
    const state = imageStates.get(img) || 'idle';
    if (state === 'idle') saveBtn.innerHTML = `${icons.idle}<span>Send to TG</span>`;
    else if (state === 'sending') saveBtn.innerHTML = `${icons.sending}<span>Sending...</span>`;
    else if (state === 'sent') saveBtn.innerHTML = `${icons.sent}<span>Sent!</span>`;
    else if (state === 'failed') saveBtn.innerHTML = `${icons.failed}<span>Failed</span>`;
}

// Listen for mouse movement to detect images
document.addEventListener('mouseover', (e) => {
    if (e.target.tagName === 'IMG') {
        const rect = e.target.getBoundingClientRect();

        // Hide if image is too small
        if (rect.width < minImageSize || rect.height < minImageSize) {
            return;
        }

        currentImageElement = e.target;

        // Update button text for this specific image
        updateButtonTextForImage(currentImageElement);

        // Position button at the top-left of the image inside
        saveBtn.style.top = `${window.scrollY + rect.top + 8}px`;
        saveBtn.style.left = `${window.scrollX + rect.left + 8}px`;
        saveBtn.style.display = 'flex';
    }
});

let activeChatMenu = null;

function removeChatMenu() {
    if (activeChatMenu) {
        activeChatMenu.remove();
        activeChatMenu = null;
    }
}

// Hide button and menu if we click away or move to the body
document.addEventListener('click', (e) => {
    const isSaveBtn = saveBtn.contains(e.target) || e.target === saveBtn;
    const isChatMenu = activeChatMenu && (activeChatMenu.contains(e.target) || e.target === activeChatMenu);

    if (!isSaveBtn && !isChatMenu && e.target.tagName !== 'IMG') {
        saveBtn.style.display = 'none';
        removeChatMenu();
    }
});

// When the button is clicked, find the max res and send it
saveBtn.addEventListener('click', (e) => {
    if (!currentImageElement) return;

    // Prevent event bubbling so the document click listener doesn't immediately hide it
    e.stopPropagation();

    // If we need to ask and we have multiple chats, show the menu
    if (askBeforeSend && savedChats.length > 1) {
        if (activeChatMenu) return; // Already open

        activeChatMenu = document.createElement('div');
        activeChatMenu.style.cssText = `
            position: absolute;
            z-index: 999999;
            background: white;
            border-radius: 8px;
            box-shadow: 0 4px 12px rgba(0,0,0,0.15);
            padding: 4px;
            display: flex;
            flex-direction: column;
            gap: 2px;
            min-width: 120px;
        `;

        // Position menu right below the save button
        const btnRect = saveBtn.getBoundingClientRect();
        activeChatMenu.style.top = `${window.scrollY + btnRect.bottom + 4}px`;
        activeChatMenu.style.left = `${window.scrollX + btnRect.left}px`;

        savedChats.forEach(chat => {
            const chatOption = document.createElement('button');
            chatOption.innerText = chat.name || 'Default Chat';
            chatOption.style.cssText = `
                background: none;
                border: none;
                padding: 6px 12px;
                text-align: left;
                cursor: pointer;
                border-radius: 4px;
                font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
                font-size: 12px;
                color: #333;
            `;
            chatOption.onmouseover = () => { chatOption.style.background = '#f0f2f5'; };
            chatOption.onmouseout = () => { chatOption.style.background = 'none'; };
            chatOption.onclick = (event) => {
                event.stopPropagation();
                removeChatMenu();
                sendImageToTelegram(currentImageElement, chat.id);
            };
            activeChatMenu.appendChild(chatOption);
        });

        document.body.appendChild(activeChatMenu);
    } else {
        // Just send immediately to default/first chat
        const targetChatId = savedChats.length > 0 ? savedChats[0].id : null;
        sendImageToTelegram(currentImageElement, targetChatId);
    }
});

function sendImageToTelegram(imgBeingSent, chatId) {
    if (!imgBeingSent) return;

    // Set state for this image specifically
    imageStates.set(imgBeingSent, 'sending');
    updateButtonTextForImage(imgBeingSent);

    // STRATEGY 1: Try to find the highest resolution in srcset
    let bestUrl = imgBeingSent.src;
    const srcset = imgBeingSent.getAttribute('srcset');

    if (srcset) {
        const sources = srcset.split(',').map(s => {
            const parts = s.trim().split(' ');
            return { url: parts[0], width: parseInt(parts[1]) || 0 };
        });
        sources.sort((a, b) => b.width - a.width);
        if (sources.length > 0) bestUrl = sources[0].url;
    }

    if (bestUrl.startsWith('/')) {
        bestUrl = window.location.origin + bestUrl;
    }

    // Send the URL to our background script to handle the Telegram API
    if (chrome.runtime && !!chrome.runtime.sendMessage) {
        chrome.runtime.sendMessage({ action: "sendToTelegram", imageUrl: bestUrl, chatId: chatId }, (response) => {
            if (chrome.runtime.lastError) {
                imageStates.set(imgBeingSent, 'failed');
                console.error("Extension communication error:", chrome.runtime.lastError.message);
            } else if (response && response.success) {
                imageStates.set(imgBeingSent, 'sent');
            } else {
                imageStates.set(imgBeingSent, 'failed');
                console.error(response?.error);
            }

            if (currentImageElement === imgBeingSent) {
                updateButtonTextForImage(imgBeingSent);
            }

            setTimeout(() => {
                imageStates.set(imgBeingSent, 'idle');
                if (currentImageElement === imgBeingSent) {
                    updateButtonTextForImage(imgBeingSent);
                }
            }, 2500);
        });
    } else {
        console.error("Extension context invalidated. Please refresh the page.");
        imageStates.set(imgBeingSent, 'failed');
        updateButtonTextForImage(imgBeingSent);
        setTimeout(() => {
            imageStates.set(imgBeingSent, 'idle');
            if (currentImageElement === imgBeingSent) {
                updateButtonTextForImage(imgBeingSent);
            }
        }, 2500);
    }
}
