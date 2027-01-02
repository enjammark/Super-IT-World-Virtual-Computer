# Super IT World — Owner Admin Workbench

Local owner-only configuration app inside the admin sandbox.

Commands:
- python3 admin_console.py show
- python3 admin_console.py set max_user_vms 8
- python3 admin_console.py set maintenance_mode true
- python3 admin_console.py check

Settings are validated, written atomically, and recorded in audit/settings-audit.jsonl.
This is an isolated local workbench. It does not yet call production admin APIs or alter live user VMs. Network access remains disabled.
