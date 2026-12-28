# Production UI snapshot

This directory preserves the HTML UI fetched from the live `super-it-world-vm.vercel.app` deployment on 2026-12-28.

- `index.html` is the deployed browser UI snapshot.
- `vercel.json` records the existing API rewrite destinations observed in the deployment.
- `package.json` records this as a reference export only.

**This is not a complete deployable application.** The live deployment also contains a serverless `/api/owner-fleet` function and the older backend deployment contains the owner authentication, lab, desktop viewer, and AI functions. Those backend implementations are not included in this snapshot. Do not point the production Vercel project at this folder until the missing API source, user identity store, VM request persistence, and server-side admin authorization are implemented and tested.

## Verified production gaps

- Authentication is owner access-code only; no ordinary user registration/session is exposed by the Virtual Lab.
- The lab API protects the owner machine and returns 401 without an owner session.
- The owner fleet view is not a per-user request/provisioning queue.
- The current deployment inventory contains an owner workspace, owner-admin sandbox, and user template, but no assigned personal user VM.
- No database environment variable is configured on the Virtual Lab project; the project has a Blob token, but adding persistent request/account storage there would require a deliberate data and cost decision.

See `../docs/personal-vm-provisioning-admin.md` for the required implementation contract.
