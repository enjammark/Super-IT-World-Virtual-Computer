# Super IT World Virtual Lab — cPanel frontend deployment

## Architecture

- cPanel serves the static HTML pages, browser JavaScript, and PHP reverse proxy.
- The existing Vercel project remains the API runtime and Vercel Sandbox control plane.
- Supabase remains the authentication and database service.
- Cloudflare DNS is not changed by this deployment.

**Important:** cPanel does not host or run the Vercel Sandbox runtime. Do not remove the Vercel project or its environment variables.

## Deploy

1. Build the project in the repository root with Node.js 24: `npm ci && npm run build`. This creates `cpanel-deployment/vendor/` containing the local noVNC and Supabase browser bundles.
2. Upload the **contents** of `cpanel-deployment/` to the cPanel document root (usually `public_html`), preserving the included HTML pages, `.htaccess`, `api/`, `config/`, and `health.php`.
3. Copy `config/hosting.example.php` to `config/hosting.php`. Confirm the two origins are exactly the production custom domain and the verified Vercel project URL.
4. Ensure PHP 8.1+ and the cURL extension are enabled. Enable Apache `mod_rewrite` and `mod_headers`.
5. Open `https://YOUR-DOMAIN/health.php`. HTTP 200 means the Vercel auth configuration endpoint responded with its Supabase public config; other statuses require investigation.
6. In Supabase Authentication URL Configuration, set the Site URL to the custom domain and add exact redirect URLs for `/dashboard.html` and `/reset-password.html`. Keep the Vercel URL temporarily only if still needed by a Vercel-hosted preview.

## Security notes

- The proxy uses a fixed Vercel origin and a strict route allowlist. It does not proxy arbitrary URLs.
- Browser Authorization and owner session cookies are forwarded only to the configured Vercel backend.
- No service-role key or Vercel secret belongs in cPanel or browser code.
- Restrict `config/hosting.php` from web access. The supplied root `.htaccess` denies dotfiles and common secret/backup extensions.
- The Vercel API handlers currently validate the Origin against the Vercel canonical origin. The proxy deliberately sends the canonical Vercel Origin and Host forwarding metadata; this must be verified on the live Vercel deployment.
- Do not expose `health.php` publicly long-term if your security policy requires authenticated health checks.

## Known limitation / validation required

This directory supplies the cPanel routing/proxy layer. The application page files and generated vendor bundle must be copied from the matching source branch/build as described above. This repository change does not deploy to cPanel, modify DNS, or validate live Supabase/VM credentials.

## Rollback

Remove the cPanel-specific `.htaccess`, `api/proxy.php`, `health.php`, and `config/` files to restore the previous document-root behavior. The Vercel backend and Supabase data are untouched.
