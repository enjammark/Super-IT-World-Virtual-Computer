export const DESKTOP_RUNTIME = String.raw`#!/usr/bin/env bash
set -Eeuo pipefail
export DISPLAY=:0
if [ "$(id -u)" -eq 0 ]; then SUDO=""; else SUDO="sudo"; fi
mkdir -p "$HOME/.vnc" "$HOME/Desktop" "$HOME/.local/share/backgrounds"
if [ -z "$SIW_VNC_PASSWORD" ]; then echo "VNC password is not configured" >&2; exit 2; fi
if ! command -v xdpyinfo >/dev/null 2>&1 || ! command -v xsetroot >/dev/null 2>&1; then
  $SUDO apt-get update
  $SUDO apt-get install -y x11-utils x11-xserver-utils
fi
x11vnc -storepasswd "$SIW_VNC_PASSWORD" "$HOME/.vnc/passwd" >/dev/null
chmod 600 "$HOME/.vnc/passwd"
if ! pgrep -x Xvfb >/dev/null 2>&1; then nohup Xvfb :0 -screen 0 1440x900x24 -nolisten tcp >/tmp/siw-xvfb.log 2>&1 </dev/null & fi
for i in $(seq 1 20); do xdpyinfo -display :0 >/dev/null 2>&1 && break; sleep 1; done
xsetroot -display :0 -solid '#153c5b' || true
if ! pgrep -af '[x]fce4-session' >/dev/null 2>&1; then nohup dbus-launch --exit-with-session startxfce4 >/tmp/siw-xfce.log 2>&1 </dev/null & fi
for i in $(seq 1 25); do pgrep -af '[x]fce4-session' >/dev/null 2>&1 && break; sleep 1; done
if ! pgrep -af '[x]fdesktop' >/dev/null 2>&1; then nohup xfdesktop --display=:0 >/tmp/siw-xfdesktop.log 2>&1 </dev/null & fi
if ! pgrep -af '[x]fce4-panel' >/dev/null 2>&1; then nohup xfce4-panel --display=:0 >/tmp/siw-panel.log 2>&1 </dev/null & fi
cat >"$HOME/.local/share/backgrounds/siw-wallpaper.svg" <<'WALL'
<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="1000" viewBox="0 0 1600 1000">
<defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#102b4d"/><stop offset=".52" stop-color="#174f70"/><stop offset="1" stop-color="#172f57"/></linearGradient><radialGradient id="orb" cx=".3" cy=".25" r=".8"><stop stop-color="#a4fff0"/><stop offset=".42" stop-color="#5c9ee8"/><stop offset="1" stop-color="#3b477e"/></radialGradient><filter id="blur"><feGaussianBlur stdDeviation="48"/></filter></defs>
<rect width="1600" height="1000" fill="url(#bg)"/><circle cx="1120" cy="370" r="270" fill="#36b8c9" opacity=".22" filter="url(#blur)"/><circle cx="1080" cy="400" r="190" fill="url(#orb)" opacity=".9"/><g fill="none" stroke="#d7f4ff" opacity=".09"><circle cx="1080" cy="400" r="310"/><circle cx="1080" cy="400" r="390"/><circle cx="1080" cy="400" r="470"/></g><path d="M0 790 Q420 620 780 850 T1600 720 V1000 H0Z" fill="#071d38" opacity=".18"/>
</svg>
WALL
xfconf-query -c xfce4-desktop -p /backdrop/screen0/monitorVirtual-0/workspace0/last-image -n -t string -s "$HOME/.local/share/backgrounds/siw-wallpaper.svg" >/dev/null 2>&1 || true
xfconf-query -c xfce4-desktop -p /backdrop/screen0/monitorVirtual-0/workspace0/image-style -n -t int -s 5 >/dev/null 2>&1 || true
cat >"$HOME/Desktop/Chrome.desktop" <<'APP'
[Desktop Entry]
Version=1.0
Type=Application
Name=Google Chrome
Comment=Browse the web
Exec=google-chrome-stable --no-sandbox --disable-dev-shm-usage --no-first-run --no-default-browser-check %U
Icon=google-chrome
Terminal=false
Categories=Network;WebBrowser;
APP
cat >"$HOME/Desktop/Home.desktop" <<'APP'
[Desktop Entry]
Version=1.0
Type=Application
Name=Home
Exec=thunar %U
Icon=user-home
Terminal=false
APP
cat >"$HOME/Desktop/Computer.desktop" <<'APP'
[Desktop Entry]
Version=1.0
Type=Application
Name=Computer
Exec=thunar computer:///
Icon=computer
Terminal=false
APP
cat >"$HOME/Desktop/Terminal.desktop" <<'APP'
[Desktop Entry]
Version=1.0
Type=Application
Name=Terminal
Exec=xfce4-terminal
Icon=utilities-terminal
Terminal=false
APP
cat >"$HOME/Desktop/Trash.desktop" <<'APP'
[Desktop Entry]
Version=1.0
Type=Application
Name=Trash
Exec=thunar trash:///
Icon=user-trash
Terminal=false
APP
chmod +x "$HOME"/Desktop/*.desktop
xfdesktop --reload >/dev/null 2>&1 || true
xfce4-panel --restart >/dev/null 2>&1 || true
if ! pgrep -af '[x]11vnc' >/dev/null 2>&1; then nohup x11vnc -display :0 -rfbauth "$HOME/.vnc/passwd" -rfbport 5900 -localhost -forever -shared -noxdamage >/tmp/siw-x11vnc.log 2>&1 </dev/null & fi
if ! pgrep -af '[w]ebsockify.*8081' >/dev/null 2>&1; then nohup websockify --web=/usr/share/novnc 8081 127.0.0.1:5900 >/tmp/siw-websockify.log 2>&1 </dev/null & fi
for i in $(seq 1 30); do
  if xdpyinfo -display :0 >/dev/null 2>&1 && pgrep -af '[x]fdesktop' >/dev/null 2>&1 && pgrep -af '[x]fce4-panel' >/dev/null 2>&1 && (echo >/dev/tcp/127.0.0.1/8081) >/dev/null 2>&1; then echo "SIW_DESKTOP_READY"; exit 0; fi
  sleep 1
done
echo "XFCE desktop did not become healthy" >&2
exit 1
`;
