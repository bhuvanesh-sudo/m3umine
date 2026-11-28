# m3umine

A personal live-stream player for your own M3U playlists. It has a quiet monochrome design and hand-drawn icons, and the video fills the whole screen with a channel list that slides in from the side. A small helper runs on your computer. It fetches playlists, guides and streams for the player, so provider links that a normal web page can't load still work.

## Run it (Windows, the easy way)

1. Install Node.js 20 or newer from https://nodejs.org (one time).
2. Double-click **Create shortcuts.cmd** (one time). **m3umine** appears on your desktop and in the Start menu. To pin it, find it in Start, right-click it, and choose **Pin to Start** or **Pin to taskbar**.
3. Open **m3umine**. The first run installs what it needs (about a minute). The player then opens in its own Chrome window.

Close the player window and everything stops about 10 seconds later. Reloading the page doesn't stop it. Opening m3umine again while it's already running just opens another window.

## Run it from a terminal

You need Node.js 20 or newer.

```bash
npm install
npm start
```

Open **http://localhost:8787** in Chrome. The first time, paste a playlist link, for example
`https://iptv-org.github.io/iptv/categories/sports.m3u`.

`npm start` builds the player and starts the helper. It keeps running until you press Ctrl+C. `npm run app` does the same, but opens a Chrome window and stops when you close it (this is what the launcher runs). Once the player is built, `npm run serve` starts the helper alone.

## On a TV or another device

When the helper starts, it prints a **network address** and a **6-digit PIN**:

```
  This computer:  http://localhost:8787
  Other devices:  http://192.168.1.20:8787
  PIN for other devices: 123456
```

Open the network address in the other device's browser and enter the PIN. You'll see the same playlists and favorites. The device has to be on the same Wi-Fi.

## What you can paste

| Paste | What happens |
|---|---|
| A playlist link (`…/list.m3u`) | Its channels are added to the channel list |
| A stream link (`…/index.m3u8`, `.mp4`, or a raw stream URL) | Plays right away |
| `<iframe …>` embed code | Loads inside the player's layout. The controls inside the frame belong to that site. |

Each playlist can have a program guide link (XMLTV, `.xml` or `.xml.gz`). If the playlist already names one, it's picked up automatically. With a guide, the channel list shows **Now / Next**. Without one, it shows names and logos.

## While watching

- **Subtitles**: off by default. The **CC** button appears on channels that have them and shows one track only, even when a stream carries the same captions twice.
- **Language**: the globe button appears when a channel offers more than one audio or subtitle language. Your choice is remembered and used on other channels that offer the same language.
- **Channels that don't play**: free lists include many channels blocked outside their home country. A channel that fails is moved to **Didn't play here** at the bottom of the channel list, and ↑/↓ skip it. If it plays later, it moves back. Entries are forgotten after 7 days, or right away with **Settings → Show all channels again**.

If a provider only accepts its own app, open **Settings → your playlist → Advanced** and enter the **Referer** and **User-Agent** it expects.

## Keyboard

| Key | Action |
|---|---|
| Space | Play / pause |
| ↑ ↓ | Previous / next channel (moves the highlight while the channel list is open) |
| C | Channel list |
| / | Search channels |
| Enter | Play the highlighted channel |
| S | Favorite the highlighted channel |
| F | Fullscreen |
| M | Mute |
| ← → | Volume |
| Esc | Close |

## Development

```bash
npm test          # all tests
npm run serve     # helper on :8787 (API + built player)
npm run dev       # Vite dev server with live reload; proxies /api to :8787
```

Settings, playlists you uploaded, and favorites are stored in `data/`, which is git-ignored.
