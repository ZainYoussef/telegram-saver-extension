# Telegram Saver Extension

A fast, lightweight, and unintrusive Google Chrome extension that lets you save images and text directly to your Telegram chats or channels with a single click.

## Features

- **One-Click Image Saving:** Hover over any large image on a webpage to reveal a sleek "Send to TG" button.
- **Multi-Chat Support:** Save multiple Telegram destinations (like your "Saved Messages", a group, or a channel) and dynamically choose where to send.
- **Smart Formatting:** Right-click highlighted text to send it as a quote along with its source URL.
- **Page Archiving:** Right-click anywhere on a webpage to instantly send its Title and URL to Telegram for later reading.
- **Zero Overhead:** Built with pure Javascript and native Chrome API (Manifest V3). The extension uses **0% CPU** unless you are actively clicking it. No background processes or heavy frameworks.
- **Customizable:** Control the minimum size of images that trigger the hover button to keep your browsing clean.

## Setup Instructions

1. **Create a Telegram Bot:**
   - Message `@BotFather` on Telegram.
   - Send `/newbot` and follow the prompts to create your bot.
   - Copy the **HTTP API Token** provided by BotFather.

2. **Get your Chat ID:**
   - Easiest way: Message `@userinfobot` or `@RawDataBot` on Telegram.
   - Copy your `Id` (it will be a string of numbers).
   - *Note: If sending to a channel, add your bot as an admin to the channel, and use the Channel ID (usually starts with `-100`).*

3. **Install the Extension (Developer Mode):**
   - Download or clone this repository to your computer.
   - Open Google Chrome and go to `chrome://extensions/`.
   - Toggle **"Developer mode"** in the top right corner.
   - Click **"Load unpacked"** in the top left corner.
   - Select the `Telegram Saver Extension` folder.

4. **Configure the Extension:**
   - Click the extension icon in your Chrome toolbar.
   - Paste your **Bot Token**.
   - Add your **Chat Name** and **Chat ID**. (You can add multiple!)
   - Click **Save Settings**.

## Usage

- **Images:** Hover over any image. If it's larger than your configured minimum size, a blue Telegram button will appear in the top-left corner. Click it to send the highest-resolution version of that image straight to your chat.
- **Text:** Highlight any text on a webpage, right-click it, and select "Send Selection to Telegram".
- **Links:** Right-click anywhere on a page and select "Send Page URL to Telegram".

## Privacy & Security

This extension runs entirely locally in your browser. Your Bot Token and Chat IDs are securely stored in `chrome.storage.local`. The extension only communicates directly with the official `api.telegram.org` servers. No intermediate servers or analytics are used.

