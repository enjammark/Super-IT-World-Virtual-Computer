#!/usr/bin/env bash
set -Eeuo pipefail
mkdir -p /vercel/workspace/personal-terminal
if ! tmux has-session -t siw-personal 2>/dev/null; then
  tmux new-session -d -s siw-personal -c /vercel/workspace/personal-terminal
fi
if ! pgrep -af 'Super IT World Personal Terminal' >/dev/null 2>&1; then
  nohup xterm -display :0 -geometry 110x28+80+110 -fa Monospace -fs 11 -title "Super IT World Personal Terminal" -e tmux attach -t siw-personal >/tmp/siw-personal-terminal.log 2>&1 </dev/null &
fi
echo "PERSONAL TERMINAL READY"
tmux list-sessions
