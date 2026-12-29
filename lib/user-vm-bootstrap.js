export const USER_VM_BOOTSTRAP = String.raw`#!/usr/bin/env bash
set -Eeuo pipefail
export DEBIAN_FRONTEND=noninteractive
if [ "$(id -u)" -eq 0 ]; then SUDO=""; else SUDO="sudo"; fi
$SUDO mkdir -p /var/lib/siw
$SUDO rm -f /var/lib/siw/bootstrap-failed
trap 'rc=$?; $SUDO mkdir -p /var/lib/siw 2>/dev/null || true; echo "$rc" | $SUDO tee /var/lib/siw/bootstrap-failed >/dev/null 2>&1 || true; exit "$rc"' ERR
$SUDO apt-get update
$SUDO apt-get install -y ca-certificates curl gnupg fonts-liberation xfce4 xfce4-goodies dbus-x11 xvfb x11vnc novnc websockify tmux xterm
$SUDO install -d -m 0755 /etc/apt/keyrings
curl -fsSL https://dl.google.com/linux/linux_signing_key.pub | $SUDO gpg --dearmor --yes -o /etc/apt/keyrings/google-chrome.gpg
echo "deb [arch=amd64 signed-by=/etc/apt/keyrings/google-chrome.gpg] https://dl.google.com/linux/chrome/deb/ stable main" | $SUDO tee /etc/apt/sources.list.d/google-chrome.list >/dev/null
$SUDO apt-get update
$SUDO apt-get install -y google-chrome-stable
$SUDO install -d -m 0755 /usr/local/bin /var/lib/siw
cat >/tmp/siw-start-desktop <<'DESKTOP'
#!/usr/bin/env bash
set -Eeuo pipefail
export DISPLAY=:0
mkdir -p "$HOME/.vnc"
if [ -z "$SIW_VNC_PASSWORD" ]; then echo "VNC password is not configured" >&2; exit 2; fi
x11vnc -storepasswd "$SIW_VNC_PASSWORD" "$HOME/.vnc/passwd" >/dev/null
chmod 600 "$HOME/.vnc/passwd"
if ! pgrep -x Xvfb >/dev/null 2>&1; then nohup Xvfb :0 -screen 0 1280x800x24 -nolisten tcp >/tmp/siw-xvfb.log 2>&1 </dev/null & fi
sleep 2
if ! pgrep -af '[x]fce4-session' >/dev/null 2>&1; then nohup dbus-launch --exit-with-session startxfce4 >/tmp/siw-xfce.log 2>&1 </dev/null & fi
if ! pgrep -af '[x]11vnc' >/dev/null 2>&1; then nohup x11vnc -display :0 -rfbauth "$HOME/.vnc/passwd" -rfbport 5900 -localhost -forever -shared -noxdamage >/tmp/siw-x11vnc.log 2>&1 </dev/null & fi
if ! pgrep -af '[w]ebsockify.*8081' >/dev/null 2>&1; then nohup websockify --web=/usr/share/novnc 8081 127.0.0.1:5900 >/tmp/siw-websockify.log 2>&1 </dev/null & fi
sleep 2
if ! pgrep -af '[g]oogle-chrome' >/dev/null 2>&1; then nohup google-chrome-stable --no-sandbox --disable-dev-shm-usage --no-first-run --no-default-browser-check --start-maximized >/tmp/siw-chrome.log 2>&1 </dev/null & fi
echo "SIW_DESKTOP_READY"
DESKTOP
$SUDO install -m 0755 /tmp/siw-start-desktop /usr/local/bin/siw-start-desktop
/usr/local/bin/siw-start-desktop
$SUDO touch /var/lib/siw/bootstrap-complete
$SUDO rm -f /var/lib/siw/bootstrap-failed
echo "SIW_BOOTSTRAP_COMPLETE"
`;
