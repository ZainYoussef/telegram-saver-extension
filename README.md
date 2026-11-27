# Telegram Saver Extension

A lightweight, image-first Chrome Extension (Manifest V3) that lets you save images from any website directly to your Telegram chats or channels, with optional domain-scoped proxy routing for `telegram.org`.

## Features

- **Hover-to-Save Images:** Hover over any eligible image to reveal a compact **Save** button in a closed Shadow DOM overlay.
- **High-Resolution Extraction:** Resolves `currentSrc`, `srcset` / `<picture>` candidates, high-res attributes, and site adapters for X/Twitter, Reddit, and Shopify.
- **Optional Domain-Scoped Proxy:** Off by default. When enabled, routes `telegram.org` and `*.telegram.org` through your local proxy (`SOCKS5` or `HTTP`, defaulting to `SOCKS5 127.0.0.1:40000`) while keeping all other websites `DIRECT`.
- **Multiple Destinations:** Configure multiple chats or channels, choose a default destination from the popup or settings, or pick a destination on each click.
- **Context Menu & Shortcut:** Right-click selected text, pages, or media, or press `Ctrl+Shift+S` (`Command+Shift+S` on macOS) while hovering an image.

## Proxy Support (Optional)

Proxy routing is **optional and off by default**. Telegram Saver does **not** run a proxy server itself. If Telegram is blocked on your network, open **Settings → Proxy routing**, enable **Enable Telegram-only proxy routing**, and configure your local proxy (such as Cloudflare One Client in WarpProxy mode at `SOCKS5 127.0.0.1:40000`, Tor, or V2Ray).

- In **Settings → Proxy routing**, you can inspect routing ownership, view proxy errors, test `getMe` connectivity, and toggle **Allow direct fallback** under **Advanced**.

## Setup

1. **Create a Telegram Bot:** Message `@BotFather` with `/newbot` and copy the HTTP API token.
2. **Get your Chat ID:** Message `@userinfobot` or `@RawDataBot` (for channels, add your bot as admin and use the `-100...` channel ID).
3. **Load Unpacked in Chrome:** Open `chrome://extensions/`, enable **Developer mode**, click **Load unpacked**, and select this folder.
4. **Configure:** Open the extension popup → **Manage settings**, paste your Bot Token, add your destination(s), optionally enable proxy routing, and click **Save Changes**.

## Privacy & Permissions

- **Local-only storage:** Your Bot Token and destinations are stored in `chrome.storage.local` restricted to `TRUSTED_CONTEXTS` (content scripts cannot read your token).
- **Permissions:**
  - `storage`: Persist settings and destinations locally.
  - `contextMenus`: Add right-click Send Selection / Page URL / Media actions.
  - `proxy`: Configure the optional `telegram.org`-only PAC script when enabled.
  - `<all_urls>`: Enable global hover-to-save and fallback image fetching when Telegram cannot fetch a remote image URL directly.
- **Direct vs. Fallback uploads:** Direct URL uploads send the image URL to Telegram's servers; fallback uploads fetch the image through Chrome (`credentials: "omit"`, `referrerPolicy: "no-referrer"`) and upload multipart data to `api.telegram.org`.
