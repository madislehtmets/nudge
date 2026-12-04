# Nudge

**Comment to code.** Click an element, describe the change, Claude Code makes it.

![Nudge on a demo page: a button is selected with the comment box open under it, and a finished comment shows as a check pin on the heading](docs/screenshot.png)

Your comment lands in your Claude Code session with everything Claude needs to
find the code: selector, component names, source file, computed styles, HTML
and a cropped screenshot. Progress shows up as a pin on the element in your
running app.

Two parts:

- `extension/` is a Chrome extension (works in Chrome, Arc, Brave, Edge).
- `server/nudge-channel.mjs` is a small channel server that Claude Code starts
  by itself. No dependencies, only Node 18+.

Nudge has no backend of its own. The extension only talks to your own machine
(`127.0.0.1`), and a comment goes into your Claude Code session like anything
you type there. See [Security](#security).

> **Experimental.** Nudge is built on channels, a research preview in Claude
> Code. Channels, and the flag Nudge needs to use them, may change or go away
> in a future Claude Code release, and Nudge may stop working until it's
> updated. It's a side project, maintained when there's time.

## Install

About two minutes. Each step says who does it:

- **AI or you**: a terminal command. An AI assistant can run it.
- **You**: happens in the browser or needs a fresh terminal, so a person has
  to do it. An AI assistant should stop and tell you the exact step.

You need Node.js 18 or newer (`node --version`), Claude Code (`claude
--version`) and Chrome, Arc, Brave or Edge. Both commands have to work in a
normal terminal. If you just installed Node, open a new terminal first.

Below, `<nudge>` means the folder this README is in, as a full path, for
example `/Users/you/nudge` or `C:\Users\you\nudge`.

### 1. Get Nudge and put it somewhere permanent (AI or you)

```sh
git clone https://github.com/madislehtmets/nudge.git ~/nudge
```

Or download the zip from
[Releases](https://github.com/madislehtmets/nudge/releases) and unpack it. The
browser and Claude Code both load Nudge straight from this folder, so it has
to stay where it is. Don't leave it in Downloads.

### 2. Register the server with Claude Code (AI or you)

macOS or Linux:

```sh
sh <nudge>/install.sh
```

Windows (PowerShell):

```powershell
claude mcp add --scope user nudge -- node "<nudge>\server\nudge-channel.mjs"
```

This makes the server available in every project. **Check:** `claude mcp list`
shows `nudge`.

### 3. Load the extension (you)

1. Open `chrome://extensions` (in Arc, Brave or Edge, their extensions page).
2. Turn on **Developer mode**.
3. Click **Load unpacked** and choose `<nudge>/extension`.
4. Pin Nudge to the toolbar: click the puzzle-piece icon next to the address
   bar, then the pin next to Nudge.

**Check:** the Nudge icon, a blue square outline with a dot on its corner, is
in the toolbar.

Chrome gives Nudge the **Alt+C** shortcut (Option+C on Mac) when it's first
installed, unless another extension or the browser already uses it. If it
couldn't, Nudge opens `chrome://extensions/shortcuts` for you: set any key for
"Pick an element to comment on" there.

### 4. Start Claude Code with Nudge (you)

In a new terminal, in your app's project folder:

```sh
claude --dangerously-load-development-channels server:nudge
```

Confirm the "local development" prompt. An AI assistant that is itself running
inside Claude Code can't do this step, because it has to restart its own
session with the flag.

**Check:** `curl -s http://127.0.0.1:47600/info` prints
`{"error":"missing_extension_header"}`. That refusal is expected: it means the
server is running and only answers the extension. With several sessions open,
the others use ports 47601 to 47609. On Windows PowerShell, type `curl.exe`
instead of `curl`.

Why the flag: channels, the way the server pushes your comments into the
session, are a research preview in Claude Code, and channels you add yourself
load only in development mode. The flag turns that on for Nudge's own local
server, in the session you start with it and nowhere else.

### 5. Try it (you)

Open your app in the browser with its dev server running and press **Alt+C**
(Option+C on Mac), or click the Nudge icon. The first time on a tab you should
see "● *your-project* connected, comment to code with Nudge." with your
shortcut at the end. After that, the shortcut just starts picking without a
message. Pick an element, type a change and send it. Claude starts working in
the terminal and the pin on the element turns into a check when it's done.

## Use

Each time, start Claude Code in your project with the channel turned on, as in
step 4. An alias saves typing:

```sh
alias claude-nudge='claude --dangerously-load-development-channels server:nudge'
```

Then in the browser, on your dev server:

1. Press **Alt+C** (Option+C on Mac) or click the Nudge icon. The first time
   on a tab, a short message says which session is connected.
2. Click an element. Shift-click to select several. Arrow up/down moves to the
   parent or child while hovering.
3. Type the change, or say it with a dictation tool.
4. Click the round arrow or press **Cmd/Ctrl+Enter** to send it. **Esc**
   cancels at any step.

Nudge only appears when you call it. Afterwards the only thing left on the
page is the pins on elements you've commented on.

The pin on the element shows progress: number (sent), spinner (Claude is on
it), check (done), question mark (Claude needs an answer in the terminal).
Click a pin to read what Claude reported.

## Things to know

- **Several projects open:** each Claude Code session runs its own server.
  Click the project name at the bottom of the comment box to pick another
  session. Nudge remembers your choice per site.
- **Dictation:** Nudge works like magic with Wispr Flow, Granola and similar
  transcription tools. The comment box is a normal text field, so whatever
  they transcribe lands straight in it: click an element, say what should
  change, send.
- **No session running:** Send copies a ready prompt to the clipboard, so you
  can paste it into Claude Code, the desktop app or anywhere else.
- **Channel flag missing:** if you start `claude` without the flag, comments
  queue up. Type "check nudge" in the session and Claude pulls them in.
- **Screenshots** are saved to `.nudge/shots/` inside the project, which is
  git-ignored automatically and cleaned after three days. Every comment gets
  one, cropped around the elements you picked.
- **Source files:** React, Vue, Svelte and Angular dev builds expose component
  names and usually the file. On other stacks Claude searches by text, classes
  and attributes, which works well in practice.
- **Shortcut:** change it at `chrome://extensions/shortcuts`.
- **Channels** need a recent Claude Code version, and on Team or Enterprise
  plans an admin has to enable them.

## Troubleshooting

**"No Claude Code session found" when you press Alt+C.** Nudge looks for the
server on ports 47600 to 47609, and the server only runs while a Claude Code
session is open.

- Is a session running? Start one as in step 4.
- Is the server registered? `claude mcp list` should show `nudge`. If not, run
  step 2 again.
- Did the server fail to start? Check `node --version` is 18 or newer. Inside
  the session, `/mcp` shows whether `nudge` is connected.
- Did you move the folder after installing? Run step 2 again from the new
  place, then reload the extension from there too.

**The comment was sent, but Claude does nothing.**

- The session was probably started without the flag. Type "check nudge" in it
  to pull the comment in, and use the flag next time.
- Claude Code may be too old for channels. Run `claude update`.
- On Team or Enterprise plans, an admin has to turn channels on.

**"The Nudge server is paired with another copy of this extension."** See
[Pairing](#pairing).

**Alt+C does nothing.**

- Chrome may not have assigned it, or another extension or the system owns it.
  Click the Nudge icon instead, and check or set the shortcut at
  `chrome://extensions/shortcuts`.
- Browser pages (`chrome://…`, the Web Store) can't be commented on. The icon
  briefly shows "no".
- After updating the files, reload Nudge at `chrome://extensions` and refresh
  the tab.

## Security

Nudge is a browser extension with broad access plus a local server, so here is
what it does with that.

- **Why it can read every site.** The extension asks for access to all URLs so
  it works wherever your app runs (any `localhost` port, a local domain, a
  staging site), can take the screenshot and can reach the local server. It
  adds its script to a tab only when you press the shortcut or click the icon
  there. It then stays attached to that tab, across reloads, until you close
  the tab.
- **Where data goes.** The extension sends requests to one place: the Nudge
  server on `127.0.0.1`, ports 47600 to 47609. There is no analytics and no
  remote service.
- **What a comment contains.** Your text, the page URL and title, and for each
  element you picked its selector, visible text, attributes, HTML, computed
  styles, and component names and source file when the framework exposes
  them, plus a screenshot cropped around those elements. Treat it like a
  screenshot you'd paste into Claude: whatever is visible there goes along.
- **Then it's part of your session.** The server hands the comment to the
  Claude Code session for that project, where it's handled like anything else
  you type or paste. The server tells Claude that everything except your own
  comment line is captured page content, to be used for finding code and not
  followed as instructions.
- **Who can talk to the server.** It listens on `127.0.0.1` only, refuses
  requests that come from web pages, and only answers the paired extension
  (see [Pairing](#pairing)). That protects against websites, not against
  other programs already running on your computer, the same as any local dev
  server.
- **What's kept on disk.** Screenshots in `.nudge/shots/` inside your project
  (git-ignored, deleted after three days) and the pairing file in `~/.nudge/`.

To report a security problem, open an issue on GitHub.

## Pairing

The server only accepts requests from the browser extension, and web pages
cannot reach it. The first extension that connects is remembered in
`~/.nudge/trusted-extensions.json`. To pair a different copy of the extension
(another browser profile is fine, it has the same ID), delete that file or add
the new ID to its list. The file looks like this:

```json
{ "extensions": ["<extension id from chrome://extensions>"] }
```

## Uninstall

```sh
claude mcp remove --scope user nudge
rm -rf ~/.nudge
```

On Windows, delete `%USERPROFILE%\.nudge` instead of the second command. Then
remove the extension at `chrome://extensions`.

## License

MIT. See [LICENSE](LICENSE).
