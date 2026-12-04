# Nudge

**Comment to code.** Click an element, describe the change, Claude Code makes it.

![Nudge on a demo page: a button is selected with the comment box open under it, and a finished comment shows as a check pin on the heading](docs/screenshot.png)

Your comment lands in your Claude Code session with everything Claude needs to
find the code: selector, component names, source file, computed styles, HTML
and a cropped screenshot. Progress shows up on the element in your running
app and in a notification.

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
"Open Nudge on this page" there.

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
shortcut at the end. After that, the shortcut just opens the comment box
without a message. Click an element, type a change and send it. Claude starts
working in the terminal, the element's outline shows it's in progress, and a
check appears on the element when it's done.

## Use

Each time, start Claude Code in your project with the channel turned on, as in
step 4. An alias saves typing:

```sh
alias claude-nudge='claude --dangerously-load-development-channels server:nudge'
```

Then in the browser, on your dev server:

1. Press **Alt+C** (Option+C on Mac) or click the Nudge icon. The comment box
   opens at the bottom of the window with picking on. The first time on a tab,
   a short message says which session is connected.
2. Click an element to comment on it: the box moves next to it. Shift-click
   to select several. Arrow up/down moves to the parent or child while
   hovering. Or skip this and just type: the comment is then about the whole
   page (see below).
3. Type the change, or say it with a dictation tool.
4. Press **Enter** or click the round arrow to send it (**Shift+Enter** for a
   new line). With the style controls open, Enter is a new line and
   **Cmd+Enter** (Ctrl+Enter) sends. **Esc** stops picking, then closes the
   box. The shortcut closes it too.

Nudge only appears when you call it. Afterwards the only things left on the
page are the progress of what you sent and the checks on finished elements.

While a comment is in progress, its element's outline stays on the page:
dashes that slowly march while it waits for Claude to pick it up, then a light
running around it while Claude codes. One notification says the same in words
and changes in place: "Passing this to Claude", then "Claude is working on it"
with a timer, then "Done." with Claude's summary. If Claude needs an answer, the
notification turns amber with the question and stays. On a Mac, the arrow on it
brings that session's window to the front: in Terminal and iTerm its own tab,
in VS Code, Cursor and Zed the project's window, otherwise the app.
When it's done, the light closes into a full ring that flares and fades, and a
check pops up on the element for a moment (click it to read what Claude
reported). The notification stays a little longer.

### Page comments

Not every change is about one element: "the page feels cramped", "add an empty
state", "show a loading state while the list loads". Open Nudge and start
typing without clicking anything. With no element picked, the comment is about
the whole page. Picking turns off so you can scroll and click around your app
while you write, and **Select an element** turns it back on if you want to
point at something after all.

Claude gets your comment with the page URL and title, the window size and a
screenshot of what's on screen. Its progress shows in the notification only.

### Settings

Click the project name at the bottom of the comment box and choose **Nudge
settings**, or right-click the Nudge icon and choose **Options**.

- **Open the comment box right away** (on by default). Turn it off to go back
  to picking first: the shortcut starts picking, and the box opens once you
  click an element. Page comments need it on.
- **Light theme** (off by default). Shows the comment box, menus and
  notifications in light colours. Open pages switch right away.

### Style panel

Click the sliders icon in the comment box to change the element's look
yourself, the way you would in the browser's inspector. The comment box grows
to hold the controls: text size, weight and colour, fill, height, padding,
radius, border, shadow, and the text itself. Changes show on the page right
away and go to Claude with the comment as before → after, so Claude makes them
in the code. A comment is optional when there are style edits.

- The **+** next to a section's title adds more of that kind: width, min and
  max sizes, margin, line height, letter spacing, text align, border style,
  opacity and more. **Add style** at the bottom lists everything not shown
  yet, including Flex (direction, alignment, gap) and Position. Flex shows by
  itself when the element is a flex or grid container.
- The dropdown next to a value lists your page's own CSS variables (colours,
  spacing, radii, font sizes). When a value matches one, Claude gets the
  variable name too, so the code keeps using your design tokens.
- Type any value, or step it 1px at a time with the arrow keys or the scroll
  wheel (10px with Shift). Drag a label sideways to scrub.
- Edits change the shared style, so every instance of a component gets them.
  For a one-off, say "only this one" in the comment.
- **Hover** and **Focus** edit those states.
- Each changed row gets an undo arrow; after undoing, it turns into redo.
- With several elements selected, click a chip to choose which one the
  controls edit.
- The changes are only a preview. Closing the comment box without sending puts
  the page back. After sending, the preview stays until Claude is done and your
  dev server reloads with the real change.

## Things to know

- **Several sessions open:** each Claude Code session runs its own server.
  Click the project name at the bottom of the comment box to pick another
  session. The list shows each session's title, where it runs (Claude app,
  Terminal, iTerm, VS Code…) and when it started, and marks sessions started
  without the channel flag as "channel off". Nudge remembers your choice per
  site.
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
  one, cropped around the elements you picked, or of the visible page for a
  page comment.
- **Source files:** React, Vue, Svelte and Angular dev builds expose component
  names and usually the file. On other stacks Claude searches by text, classes
  and attributes, which works well in practice.
- **Shortcut:** change it at `chrome://extensions/shortcuts`.
- **Channels** need a recent Claude Code version, and on Team or Enterprise
  plans an admin has to enable them.

## Remote sessions (SSH)

The extension looks for sessions only on your own computer (`127.0.0.1`,
ports 47600 to 47609). When Claude Code runs on another machine over SSH, its
Nudge server runs there too, so you need a tunnel that brings its port to your
computer. The server only answers on its own port, so use the same port number
on both ends.

1. On the remote machine (Node 18+ and a copy of Nudge there), register Nudge
   with a fixed port:

   ```sh
   claude mcp add --scope user -e NUDGE_PORT=47609 nudge -- node <nudge>/server/nudge-channel.mjs
   ```

   47609 stays clear of local sessions, which start at 47600 and count up.

2. On your computer, open the tunnel and leave it running:

   ```sh
   ssh -N -L 47609:127.0.0.1:47609 you@remote-host
   ```

   Or add `LocalForward 47609 127.0.0.1:47609` under that host in
   `~/.ssh/config` if you connect by hand.

3. Start the session on the remote machine as in step 4 of Install. It shows up
   in Nudge's session list like a local one.

Pairing happens on the remote machine, in its `~/.nudge/`, and screenshots are
saved in the project there. If the session can't be started with the channel
flag, the list marks it "channel off": type "check nudge" in it to pull
comments in. With several remote machines, give each its own port (47608,
47607, …) and its own tunnel.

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
  styles, any style edits you made, and component names and source file when
  the framework exposes them, plus a screenshot cropped around those elements
  (for a page comment, of the visible page). Treat it like a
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
