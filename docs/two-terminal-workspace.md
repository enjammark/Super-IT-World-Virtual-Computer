# Two-terminal Virtual Lab workspace

## Terminal A — Owner Admin
- Named sandbox: siw-owner-admin-sandbox-01
- Owner-only, 1 vCPU / 2 GB RAM, persistent snapshot, 30-minute session timeout.
- Network policy remains deny-all.
- Local settings workbench: admin-terminal/admin_console.py
- Config is scoped to the admin sandbox and records edits in a JSONL audit file.
- Tested: max_user_vms changed from 5 to 8; validation and audit check passed.
- This is not connected to production VM APIs yet. The local setting does not change live capacity or create user VMs.

## Terminal B — Personal / General Work
- Uses the existing owner-workspace sandbox: siw-owner-workspace-01.
- Owner-only, 1 vCPU / 2 GB RAM, allow-all outbound network policy, persistent snapshots, 30-minute session timeout.
- Re-started the XFCE desktop, xterm, loopback-only VNC, token launcher (8080), and authenticated viewer gateway (8081).
- Added a persistent tmux shell session named siw-personal and a Node.js smoke-test file.
- Tested: XFCE, xterm, tmux, launcher page, viewer gateway, Node.js and Python.
- This workspace is separate from the admin sandbox; it is not a normal-user sandbox.

## Why the admin sandbox stopped
The last admin session ended with provider stopReason=timeout after its configured 1,800,000 ms (30 minutes). Its named sandbox and snapshot remained; it was resumed from snapshot. No sandbox deletion or data loss was observed.

## Provisioning limitation
An attempt to create a third, separate personal-terminal sandbox was rejected by Vercel with HTTP 403 Forbidden. The existing owner-workspace was used instead. Do not claim that a new sandbox was created.

## Restart
When a named sandbox session times out, resume it from its latest snapshot. The personal desktop needs start-desktop.sh and start-personal-terminal.sh run after resume. The admin workbench can be run directly with Python.
