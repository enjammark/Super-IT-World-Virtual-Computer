# Super IT World Virtual Computer — Backup and Restore Notes

Backup created: 2026-12-29

## Source backup
- Repository: https://github.com/enjammark/Super-IT-World-Virtual-Computer
- Backup branch: `backup/pre-cloud-migration-2026-12-29`
- Source branch captured: `feature/request-vm-admin-provisioning`
- Captured source commit: `a01ca316f762b06bc7efe2112d9498fe2f2ac07b`

The backup branch is a source snapshot. Do not deploy it over production unless intentionally restoring it.

## Existing website addresses
- Stable production website: https://super-it-world-vm.vercel.app/
- Captured production deployment (READY): https://super-it-world-qpf5a818l-iknow1.vercel.app/
- Earlier production deployment (READY): https://super-it-world-itmga1b6v-iknow1.vercel.app/

## Deployment references
- Current captured production deployment ID: `dpl_Ca5gtaQGTi7NU4qWCuQd8csjvpit`
- Captured source commit: `a01ca316f762b06bc7efe2112d9498fe2f2ac07b`
- Earlier production deployment ID: `dpl_Bz3GMxs4NGvjZQBAHUizGjhEGjB5`
- Earlier deployment commit: `7173bd423b3b005d91b0f485763ab1637c25ac78`

## Verification performed
- Vercel reports both captured deployment records as READY.
- The stable production website returned HTTP 200 when fetched on 2026-12-29.
- The earlier deployment URL returned HTTP 200 when fetched on 2026-12-29.
- HTTP 200 verifies the landing page responds; it does not prove sign-in, VM provisioning, or remote desktop functionality.

## Restore guidance
1. Keep the stable production domain attached to the existing production project.
2. To restore the captured source, use the backup branch as the deployment source or reset a separate working branch to the captured commit.
3. To view the previous deployment, open its direct URL above. Do not reassign the stable production domain unless a rollback is intentionally requested.
4. Cloud migration work should use a separate branch and must not overwrite this backup branch.
