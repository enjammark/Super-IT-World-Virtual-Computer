export const DESKTOP_RUNTIME = String.raw`#!/usr/bin/env bash
set -Eeuo pipefail
if command -v flock >/dev/null 2>&1; then
  exec 9>/tmp/siw-desktop-start.lock
  flock -n 9 || { echo "SIW_DESKTOP_START_ALREADY_RUNNING"; exit 0; }
fi
export DISPLAY=:0
export XDG_SESSION_TYPE=x11
export XDG_SESSION_DESKTOP=lxqt
export XDG_CURRENT_DESKTOP=LXQt
export QT_QPA_PLATFORMTHEME=lxqt
export XDG_RUNTIME_DIR="/tmp/siw-runtime-$(id -u)"
if [ "$(id -u)" -eq 0 ]; then SUDO=""; else SUDO="sudo"; fi
SIW_VNC_PASSWORD="$(printenv SIW_VNC_PASSWORD || true)"
if [ -z "$SIW_VNC_PASSWORD" ]; then echo "VNC password is not configured" >&2; exit 2; fi
export SIW_VNC_PASSWORD
mkdir -p "$XDG_RUNTIME_DIR" "$HOME/.vnc" "$HOME/.config/lxqt" "$HOME/.local/share/backgrounds" "$HOME/Desktop"
chmod 700 "$XDG_RUNTIME_DIR"

if ! command -v startlxqt >/dev/null 2>&1 || ! command -v pcmanfm-qt >/dev/null 2>&1 || ! command -v lxqt-panel >/dev/null 2>&1 || ! command -v websockify >/dev/null 2>&1 || ! command -v x11vnc >/dev/null 2>&1 || ! dpkg -s lxqt-plugin-wingmenu >/dev/null 2>&1; then
  export DEBIAN_FRONTEND=noninteractive
  $SUDO apt-get update
  $SUDO apt-get install -y ca-certificates curl gnupg python3 fonts-liberation fonts-noto-color-emoji dbus-x11 xvfb x11vnc novnc websockify x11-utils x11-xserver-utils util-linux tmux xterm lxqt-session lxqt-panel lxqt-config lxqt-runner lxqt-themes lxqt-menu-data lxqt-globalkeys lxqt-notificationd lxqt-policykit lxqt-qtplugin lxqt-plugin-wingmenu pcmanfm-qt qterminal lxqt-archiver lximage-qt openbox breeze-icon-theme qps gvfs-backends featherpad mtpaint galculator
fi

if ! command -v google-chrome-stable >/dev/null 2>&1; then
  $SUDO install -d -m 0755 /etc/apt/keyrings
  curl -fsSL https://dl.google.com/linux/linux_signing_key.pub | $SUDO gpg --dearmor --yes -o /etc/apt/keyrings/google-chrome.gpg
  echo "deb [arch=amd64 signed-by=/etc/apt/keyrings/google-chrome.gpg] https://dl.google.com/linux/chrome/deb/ stable main" | $SUDO tee /etc/apt/sources.list.d/google-chrome.list >/dev/null
  $SUDO apt-get update
  $SUDO apt-get install -y google-chrome-stable
fi

$SUDO dbus-uuidgen --ensure=/etc/machine-id >/dev/null 2>&1 || true
$SUDO mkdir -p /var/lib/dbus
$SUDO ln -sf /etc/machine-id /var/lib/dbus/machine-id

if [ -f /usr/share/lxqt/lxqt.conf ]; then cp --update=none /usr/share/lxqt/lxqt.conf "$HOME/.config/lxqt/lxqt.conf"; fi
if [ -f /usr/share/lxqt/panel.conf ]; then cp --update=none /usr/share/lxqt/panel.conf "$HOME/.config/lxqt/panel.conf"; fi
if [ -f "$HOME/.config/lxqt/lxqt.conf" ]; then
  sed -i 's/^theme=.*/theme=dark/; s/^icon_theme=.*/icon_theme=breeze/' "$HOME/.config/lxqt/lxqt.conf"
fi
if [ -f "$HOME/.config/lxqt/panel.conf" ]; then
  sed -i 's/fancymenu/wingmenu/g' "$HOME/.config/lxqt/panel.conf"
fi

if [ ! -s "$HOME/.local/share/backgrounds/siw-wallpaper.png" ]; then
python3 - <<'PY'
import math, struct, zlib, os
W, H = 1280, 800
rows = []
for y in range(H):
    row = bytearray([0])
    for x in range(W):
        u, v = x/(W-1), y/(H-1)
        t = (u+v)/2
        r, g, b = int(19+18*t), int(25+22*t), int(52+26*t)
        dx, dy = (x-930)/350, (y-300)/300
        d = math.sqrt(dx*dx+dy*dy)
        glow, halo = max(0, 1-d), max(0, 1-d*0.55)
        r = min(255, int(r+glow*115+halo*35))
        g = min(255, int(g+glow*75+halo*28))
        b = min(255, int(b+glow*155+halo*55))
        row.extend((r, g, b))
    rows.append(bytes(row))
def chunk(kind, data):
    return struct.pack("!I", len(data))+kind+data+struct.pack("!I", zlib.crc32(kind+data)&0xffffffff)
png = b"\x89PNG\r\n\x1a\n"
png += chunk(b"IHDR", struct.pack("!2I5B", W, H, 8, 2, 0, 0, 0))
png += chunk(b"IDAT", zlib.compress(b"".join(rows), 6))
png += chunk(b"IEND", b"")
path = os.path.expanduser("~/.local/share/backgrounds/siw-wallpaper.png")
os.makedirs(os.path.dirname(path), exist_ok=True)
with open(path, "wb") as f:
    f.write(png)
PY
fi

cat >"$HOME/Desktop/Chrome.desktop" <<'APP'
[Desktop Entry]
Version=1.0
Type=Application
Name=Google Chrome
Comment=Browse the web
Exec=google-chrome-stable --disable-dev-shm-usage --no-first-run --no-default-browser-check %U
Icon=google-chrome
Terminal=false
Categories=Network;WebBrowser;
APP
cat >"$HOME/Desktop/Home.desktop" <<'APP'
[Desktop Entry]
Version=1.0
Type=Application
Name=File Explorer
Exec=pcmanfm-qt %U
Icon=system-file-manager
Terminal=false
APP
cat >"$HOME/Desktop/Computer.desktop" <<'APP'
[Desktop Entry]
Version=1.0
Type=Application
Name=This PC
Exec=pcmanfm-qt computer:///
Icon=computer
Terminal=false
APP
cat >"$HOME/Desktop/Terminal.desktop" <<'APP'
[Desktop Entry]
Version=1.0
Type=Application
Name=Terminal
Exec=qterminal
Icon=utilities-terminal
Terminal=false
APP
cat >"$HOME/Desktop/Settings.desktop" <<'APP'
[Desktop Entry]
Version=1.0
Type=Application
Name=Settings
Exec=lxqt-config
Icon=preferences-system
Terminal=false
APP
cat >"$HOME/Desktop/Task-Manager.desktop" <<'APP'
[Desktop Entry]
Version=1.0
Type=Application
Name=Task Manager
Exec=qps
Icon=utilities-system-monitor
Terminal=false
APP
cat >"$HOME/Desktop/Text-Editor.desktop" <<'APP'
[Desktop Entry]
Version=1.0
Type=Application
Name=Text Editor
Exec=featherpad
Icon=accessories-text-editor
Terminal=false
Categories=Utility;TextEditor;
APP
cat >"$HOME/Desktop/Paint.desktop" <<'APP'
[Desktop Entry]
Version=1.0
Type=Application
Name=Paint
Exec=mtpaint
Icon=applications-graphics
Terminal=false
Categories=Graphics;
APP
cat >"$HOME/Desktop/Calculator.desktop" <<'APP'
[Desktop Entry]
Version=1.0
Type=Application
Name=Calculator
Exec=galculator
Icon=accessories-calculator
Terminal=false
Categories=Utility;Calculator;
APP
cat >"$HOME/Desktop/Trash.desktop" <<'APP'
[Desktop Entry]
Version=1.0
Type=Application
Name=Recycle Bin
Exec=pcmanfm-qt trash:///
Icon=user-trash
Terminal=false
APP
chmod +x "$HOME"/Desktop/*.desktop

# Replace the old XFCE session; keep the virtual X server independent.
pkill -x xfce4-panel 2>/dev/null || true
pkill -x xfdesktop 2>/dev/null || true
pkill -x xfwm4 2>/dev/null || true
pkill -x xfce4-power-manager 2>/dev/null || true
pkill -x xfce4-notifyd 2>/dev/null || true
pkill -x xfce4-session 2>/dev/null || true

if ! xdpyinfo -display :0 >/dev/null 2>&1; then
  pkill -x Xvfb 2>/dev/null || true
  nohup Xvfb :0 -screen 0 1280x800x24 -nolisten tcp -noreset >/tmp/siw-xvfb.log 2>&1 </dev/null &
  for i in $(seq 1 25); do xdpyinfo -display :0 >/dev/null 2>&1 && break; sleep 1; done
fi
if ! xdpyinfo -display :0 >/dev/null 2>&1; then echo "Xvfb did not become ready" >&2; exit 3; fi

if ! pgrep -x lxqt-session >/dev/null 2>&1; then
  nohup dbus-launch --exit-with-session startlxqt >/tmp/siw-lxqt.log 2>&1 </dev/null &
fi
for i in $(seq 1 30); do pgrep -x lxqt-session >/dev/null 2>&1 && break; sleep 1; done
if ! pgrep -x openbox >/dev/null 2>&1; then nohup openbox --replace >/tmp/siw-openbox.log 2>&1 </dev/null & fi
if ! pgrep -af '[p]cmanfm-qt --desktop' >/dev/null 2>&1; then nohup pcmanfm-qt --desktop --profile=lxqt >/tmp/siw-pcmanfm.log 2>&1 </dev/null & fi
if ! pgrep -x lxqt-panel >/dev/null 2>&1; then nohup lxqt-panel >/tmp/siw-panel.log 2>&1 </dev/null & fi
if ! pgrep -x lxqt-globalkeysd >/dev/null 2>&1; then nohup lxqt-globalkeysd >/tmp/siw-globalkeys.log 2>&1 </dev/null & fi
if ! pgrep -x lxqt-notificationd >/dev/null 2>&1; then nohup lxqt-notificationd >/tmp/siw-notify.log 2>&1 </dev/null & fi
if ! pgrep -x lxqt-policykit-agent >/dev/null 2>&1; then nohup lxqt-policykit-agent >/tmp/siw-polkit.log 2>&1 </dev/null & fi
if ! pgrep -x lxqt-runner >/dev/null 2>&1; then nohup lxqt-runner >/tmp/siw-runner.log 2>&1 </dev/null & fi
sleep 3
pcmanfm-qt --set-wallpaper "$HOME/.local/share/backgrounds/siw-wallpaper.png" --wallpaper-mode=stretch >/dev/null 2>&1 || true

x11vnc -storepasswd "$SIW_VNC_PASSWORD" "$HOME/.vnc/passwd" >/dev/null
chmod 600 "$HOME/.vnc/passwd"
port_open() { (echo >"/dev/tcp/127.0.0.1/$1") >/dev/null 2>&1; }

if ! port_open 5900; then
  pkill -x x11vnc 2>/dev/null || true
  nohup x11vnc -display :0 -rfbauth "$HOME/.vnc/passwd" -rfbport 5900 -localhost -forever -shared -repeat -defer 5 -wait 5 >/tmp/siw-x11vnc.log 2>&1 </dev/null &
fi
for i in $(seq 1 20); do port_open 5900 && break; sleep 1; done
if ! port_open 5900; then echo "x11vnc did not listen on port 5900" >&2; tail -50 /tmp/siw-x11vnc.log 2>/dev/null || true; exit 4; fi

if ! port_open 8081 || ! pgrep -af 'websockify.*--heartbeat=30.*8081' >/dev/null 2>&1; then
  pkill -x websockify 2>/dev/null || true
  nohup websockify --heartbeat=30 --timeout=0 8081 127.0.0.1:5900 >/tmp/siw-websockify.log 2>&1 </dev/null &
fi
for i in $(seq 1 20); do port_open 8081 && break; sleep 1; done

for i in $(seq 1 20); do
  if pgrep -x lxqt-session >/dev/null 2>&1 &&
     pgrep -x openbox >/dev/null 2>&1 &&
     pgrep -x lxqt-panel >/dev/null 2>&1 &&
     pgrep -af '[p]cmanfm-qt --desktop' >/dev/null 2>&1 &&
     pgrep -af 'websockify.*--heartbeat=30.*8081' >/dev/null 2>&1 &&
     port_open 5900 && port_open 8081; then
    echo "SIW_LXQT_DESKTOP_READY"
    exit 0
  fi
  sleep 1
done

echo "LXQt desktop did not become healthy" >&2
tail -60 /tmp/siw-lxqt.log /tmp/siw-openbox.log /tmp/siw-pcmanfm.log /tmp/siw-panel.log /tmp/siw-x11vnc.log /tmp/siw-websockify.log 2>/dev/null || true
exit 5
`;
