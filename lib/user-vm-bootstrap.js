export const USER_VM_BOOTSTRAP = String.raw`#!/usr/bin/env bash
set -Eeuo pipefail
if [ "$(id -u)" -eq 0 ]; then SUDO=""; else SUDO="sudo"; fi
$SUDO mkdir -p /var/lib/siw /usr/local/bin /vercel/sandbox
$SUDO rm -f /var/lib/siw/bootstrap-failed
trap 'rc=$?; echo "$rc" | $SUDO tee /var/lib/siw/bootstrap-failed >/dev/null 2>&1 || true; exit "$rc"' ERR
if [ ! -s /vercel/sandbox/siw-start-desktop ]; then
  echo "The Super IT World OS runtime script is missing" >&2
  exit 2
fi
$SUDO install -m 0755 /vercel/sandbox/siw-start-desktop /usr/local/bin/siw-start-desktop
/usr/local/bin/siw-start-desktop
$SUDO touch /var/lib/siw/bootstrap-complete
$SUDO rm -f /var/lib/siw/bootstrap-failed
echo "SIW_BOOTSTRAP_COMPLETE"
`;
