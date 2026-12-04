# Nudge: notes for AI assistants

Nudge lets a person click an element in their running web app, type what should
change, and send it to a Claude Code session. It has a Chrome extension
(`extension/`) and a small local channel server (`server/nudge-channel.mjs`,
Node 18+, no dependencies). See `README.md` for the full picture.

## If you were asked to install or set up Nudge

Follow `README.md` → **Install**, in order. Each step says who does it.

- **Run yourself** the steps marked "AI or you": check `node --version` (18+)
  and `claude --version`, make sure this folder is somewhere permanent (not
  Downloads), then run step 2 and its check (`claude mcp list` shows `nudge`).
  Use this folder's real absolute path everywhere the README says `<nudge>`.
- **Hand over** the steps marked "you". You can't click in the browser, and if
  you are running inside Claude Code you can't restart your own session with
  the channel flag. Tell the person exactly what to do, with the real paths
  filled in:
  - Step 3: load `<nudge>/extension` at `chrome://extensions` (Developer mode
    → Load unpacked).
  - Step 4: in a new terminal in their app's folder, run
    `claude --dangerously-load-development-channels server:nudge`.
  - Step 5: press Alt+C (Option+C on Mac) on their app's page.
- After they start the session, you can run the step 4 check:
  `curl -s http://127.0.0.1:47600/info` should print
  `{"error":"missing_extension_header"}`.

Don't change the security setup to make things work:

- Don't send requests with an `X-Nudge-Extension` header. The first ID the
  server sees gets paired, so a made-up one would lock out the real extension.
- Don't edit `~/.nudge/trusted-extensions.json` or set `NUDGE_TRUST=all`
  unless the person asks. See README → Pairing.

If something fails, use README → **Troubleshooting**.

## If you were asked to change Nudge

- `extension/content.js`: everything on the page (picker, comment box, pins,
  notifications) in a closed shadow root. Styles are in `CSS_TEXT` at the top.
- `extension/background.js`: finds sessions on ports 47600–47609, injects the
  content script, reads framework source info, takes and crops screenshots.
- `extension/options.html` and `options.js`: the settings page (stored in
  `chrome.storage.local` under `nudge:prefs`).
- `server/nudge-channel.mjs`: MCP server over stdio plus an HTTP server on
  127.0.0.1 that only answers the paired extension.
- There is no build step. To try a change, reload Nudge at
  `chrome://extensions` and refresh the page. Server changes reach new Claude
  Code sessions only.
