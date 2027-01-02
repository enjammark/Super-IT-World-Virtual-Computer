# Personal VM provisioning and administrator operations

This is the implementation contract for Request My Virtual Machine in Super IT World Virtual Lab.

## User experience

When a signed-in user opens Desktop, the server checks their assignment:

- Running assignment: issue a short-lived user-scoped desktop connection.
- Stopped assignment: resume from the latest verified snapshot and show “Starting your computer”.
- No assignment: show **Request My Virtual Machine**.
- Existing pending request: show its current status; never create a duplicate.
- Provider capacity unavailable: retain the request in the queue and show a capacity message.
- Only show Desktop as ready after its gateway health check succeeds.

The browser must never submit a trusted user ID, provider sandbox ID, sandbox name, or role. Identity comes from a verified server-side session.

## Request state machine

`queued → provisioning → starting → ready`

Recoverable states: `retry_wait`, `blocked_capacity`. Terminal states: `failed`, `cancelled`.

Every state transition creates an append-only event with request ID, actor, timestamp, previous/next state, and sanitized diagnostic details.

## Provisioning worker

The worker—not an AI model—performs infrastructure mutations:

1. Atomically claim a queued request with a lease.
2. Verify the account is active and not banned or suspended.
3. Enforce one active personal assignment per user and configured resource/concurrency limits.
4. Check provider capacity before creation.
5. Derive an opaque stable sandbox name from an internal user key.
6. Create a persistent, isolated Linux sandbox with least-privilege network policy and resource limits.
7. Tag it with product, `role=isolated-user`, and opaque assignment ID.
8. Bootstrap the desktop services and health endpoint.
9. Verify gateway readiness.
10. Persist provider identifiers and mark the request ready.
11. Notify the user's UI.

Use the immutable request ID as the idempotency key. If the worker crashes after provider creation but before database commit, reconciliation discovers the tagged sandbox and finishes assignment instead of creating a duplicate.

## Personal isolation

- One unique sandbox/filesystem per user.
- Never mount another user's drives or owner/admin workspaces.
- Use opaque identifiers in provider names/tags; never email addresses.
- Issue short-lived connection credentials and verify ownership at every gateway request.
- Default to restricted network egress.
- Keep user, template, owner workspace, admin workspace, and unrelated MCP sandboxes in distinct scopes.
- Never trust a sandbox ID supplied by the browser.

## Admin workspace

Admin navigation: **VM Requests**, **User Sandboxes**, **Capacity & Health**, **Audit Log**, **Settings**.

### VM Requests

Show request ID, user, submitted time, status, attempts, last sanitized error, assigned sandbox, and queue age.

Support role can view and inspect. Operator/admin can retry transient failures, cancel queued requests, and requeue capacity-blocked requests. Every mutation is audited.

### User Sandboxes

List only server-side assignment records whose role is exactly `isolated-user`. Exclude owner workspace, owner-admin, templates, and MCP sandboxes.

Operator/admin actions: start/resume, stop, suspend, revoke access. Elevated admin/owner actions: reset or delete, with explicit confirmation and data-loss warning.

**Stop all user sandboxes** must query only active `isolated-user` assignments. Never enumerate all provider sandboxes and blindly stop them.

### Capacity & Health

Show provider quota, active/stopped user VMs, queue depth and oldest age, provisioning latency percentiles, failure/retry counts, health checks, snapshot age, and last reconciliation. Report quota exhaustion honestly.

### RBAC

- `support`: read-only requests and sanitized diagnostics.
- `operator`: retry/start/stop/suspend/resume.
- `admin`: user access, bans, lifecycle actions.
- `owner`: platform settings and elevated destructive operations.

Enforce roles server-side for every endpoint. Hiding a button is not authorization. Require MFA for privileged admins where available.

## Persistence and “work forever”

A cloud VM cannot honestly be guaranteed to run forever. The product should preserve user work and resume it after sessions stop.

Required:
- Persistent storage or durable snapshots.
- Snapshot before planned stop/maintenance and at configured checkpoints.
- Resume from the latest verified snapshot.
- Visible last-snapshot time and retention policy.
- Database backups and tested restore drills.
- Periodic reconciliation between database assignments and provider sandboxes.
- Worker leases, exponential backoff with jitter, dead-letter handling, and admin replay.
- Health checks for desktop gateway/bootstrap.
- Graceful queueing on provider quota/capacity exhaustion.
- Idle-stop policy that snapshots before stopping.
- Maintenance and capacity status visible to users.

Snapshots are not a substitute for tested backups. Production needs documented recovery objectives and restore tests.

## API contract

User endpoints (authenticated):
- `GET /api/vm/me`: current user's request and assignment.
- `POST /api/vm/requests`: idempotently create or return the current user's active request. Body cannot contain user ID, sandbox ID, role, or sandbox name.
- `GET /api/vm/requests/:id`: only the owner or authorized admin may read.
- `POST /api/vm/me/resume`: resumes only the authenticated user's assignment.

Admin endpoints (role checked and audited):
- `GET /api/admin/vm-requests?status=queued`
- `GET /api/admin/vm-requests/:id`
- `POST /api/admin/vm-requests/:id/retry`
- `POST /api/admin/vm-requests/:id/cancel`
- `GET /api/admin/user-sandboxes`
- `POST /api/admin/user-sandboxes/:assignmentId/start`
- `POST /api/admin/user-sandboxes/:assignmentId/stop`
- `POST /api/admin/user-sandboxes/:assignmentId/suspend`
- `POST /api/admin/user-sandboxes/:assignmentId/revoke-access`
- `GET /api/admin/capacity`
- `GET /api/admin/audit-events`

Suggested tables:
- `vm_requests`: id, user_id, status, unique idempotency_key, attempt_count, lease_until, sanitized last_error_code, timestamps. Add a unique partial constraint for one active request per user.
- `vm_assignments`: id, user_id, unique request_id, provider, provider_sandbox_id, opaque sandbox_name, role constrained to isolated-user, status, protected snapshot reference, timestamps. Enforce one active assignment per user and unique provider sandbox ID.
- `vm_request_events`: append-only transition log.
- `admin_audit_events`: actor, role, action, target, reason, result, timestamp. Never store secrets/tokens.

## Errors and operations

- 401 unauthenticated; 403 ownership/role violation; 409 duplicate/conflict; 429 rate/concurrency limit; 503 provider capacity/quota (request remains recoverable).
- Retry transient failures with exponential backoff and jitter. Do not retry permanent auth/config errors.
- Expose request/correlation IDs, queue-age and latency metrics, and alerts for stuck leases, repeated failures, quota exhaustion, and stale snapshots.
- Redact provider credentials and sensitive command output.

## Service target

Target 95% ready within 20 minutes when provider capacity is available. This is an SLO target, not a guarantee. Provider outages, quotas, and regional capacity can delay requests.

## Acceptance tests

- New user can create exactly one active request.
- Refreshing Desktop never duplicates a request.
- Worker creates one sandbox and assigns it to the correct account.
- User A cannot inspect, connect to, or stop User B's VM.
- Support role cannot mutate lifecycle.
- Admin actions are server-authorized and audited.
- Bulk stop affects only assigned user VMs.
- Owner/admin/template/MCP sandboxes are excluded.
- Worker retries/reconciliation do not create duplicate sandboxes.
- User files survive stop/resume and a tested restore.
- Quota exhaustion preserves the request and is visible.
- Desktop is never marked ready before gateway health passes.
- Secrets are configured in deployment settings, never committed to Git.

## Integration prerequisites

This repository currently has only the initial README and is not the deployed application's source tree. This document is the implementation contract, not a claim that production endpoints are already installed. Integration requires the actual Vercel app source, verified project access, an authenticated database/session provider, and environment secrets configured outside Git. Test in a separate non-production project before production rollout.
