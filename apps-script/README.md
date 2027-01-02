# Super IT World VM request email worker

## What it does

- Polls the Supabase VM email queue once per minute.
- Sends new VM request alerts to the configured owner notification addresses.
- Sends approval, rejection, VM-ready, and provisioning-failure messages to the requesting user.
- Marks successfully delivered queue entries as sent. Failed deliveries are retried up to five times.

## Deploy in Google Apps Script

1. Open https://script.google.com/ while signed into the Gmail account that should send these notifications.
2. Create a new Apps Script project.
3. Replace the contents of `Code.gs` with this folder's `Code.gs`.
4. Open **Project Settings → Script Properties** and add:
   - `SUPABASE_FUNCTION_URL` = `https://olxamdimvhxqjypihhcx.supabase.co/functions/v1/vm-email-queue`
   - `SUPABASE_PUBLISHABLE_KEY` = your Supabase publishable key
   - `SUPABASE_MAILER_TOKEN` = the private token provided during setup
   - `SITE_BASE_URL` = `https://superitworld.techitinsights.com`
5. Run `testSiuVmMailerConnection` once and approve the Google permissions.
6. Run `installSiuVmEmailTrigger` once and approve Gmail/trigger permissions.

Do not put the private queue token in website JavaScript, HTML, or a public repository. Keep it only in Apps Script Script Properties. The script sends mail from the Google account that authorizes it.

## Owner review

Request emails link to `/owner.html?tab=requests&request=<request-id>`. The link opens the signed-in Owner Access dashboard; it does not approve a request by itself. The owner must select Approve or Reject in the dashboard.

## VM provisioning

A request is first stored as `pending`. The VM provisioner only claims `approved` requests. The owner approval endpoint attempts to start provisioning immediately. If VM capacity is full, the request remains approved and queued; the user's dashboard can retry when the capacity window expires.

A successful approval email does not mean the VM has finished provisioning. Vercel Sandbox capacity/billing limits must also permit a new machine.
