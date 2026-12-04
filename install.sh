#!/bin/sh
# Registers the Nudge channel server with Claude Code for every project.
set -e
DIR="$(cd "$(dirname "$0")" && pwd)"
command -v node >/dev/null 2>&1 || { echo "Node.js 18+ is required."; exit 1; }
command -v claude >/dev/null 2>&1 || { echo "Claude Code (the 'claude' command) was not found."; exit 1; }
claude mcp remove --scope user nudge >/dev/null 2>&1 || true
claude mcp add --scope user nudge -- node "$DIR/server/nudge-channel.mjs"
echo
echo "Done. Start a session with:"
echo "  claude --dangerously-load-development-channels server:nudge"
echo "Then load the extension from: $DIR/extension"
