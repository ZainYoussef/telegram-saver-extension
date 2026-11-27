chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.action === "offscreenUpload") {
        handleOffscreenUpload(request)
            .then(res => sendResponse(res))
            .catch(e => sendResponse({ success: false, error: e.toString() }));
        return true;
    }
});

async function handleOffscreenUpload(req) {
    let blob;
    try {
        const fetchRes = await fetch(req.url);
        if (!fetchRes.ok) throw new Error("Offscreen fetch failed");
        blob = await fetchRes.blob();
    } catch (e) {
        throw new Error("Failed to fetch image in offscreen: " + e.message);
    }

    const formData = new FormData();
    formData.append('chat_id', req.chatId);
    if (req.mediaType === 'video') {
        formData.append('document', blob, 'video.mp4');
    } else {
        formData.append('photo', blob, 'image.jpg');
    }

    const tgUrl = `https://api.telegram.org/bot${req.botToken}/${req.mediaType === 'video' ? 'sendDocument' : 'sendPhoto'}`;
    const tgRes = await fetch(tgUrl, { method: 'POST', body: formData });
    const tgJson = await tgRes.json();

    if (!tgJson.ok) throw new Error(tgJson.description);
    return { success: true };
}
