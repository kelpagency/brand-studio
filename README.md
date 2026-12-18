# Kelp’s Brand Studio

A Netlify-hosted web app for guiding clients through Luke Kenney’s 11 brand strategy and identity exercises, complete with one-click magic-link email sign-in, multi-client workspaces, team collaboration, interactive Attribute Spectrum, editable Kelp research notes, and a printable Creative Brief & Brand Toolkit.

## Architecture

- **Frontend**: Vite + ES modules (`index.html`, `src/main.js`, `src/styles/studio.css`)
- **Backend**: Netlify Functions v2 (`netlify/functions/`)
  - `POST /api/auth/request` — Sends a one-click sign-in link via Resend
  - `POST /api/auth/verify` — Verifies a magic link token and sets a signed `HttpOnly` session cookie (30-day session)
  - `POST /api/auth/logout` — Clears the session cookie
  - `POST /api/studio` — Authenticated workspace API (projects, invites, responses, approvals, research notes, logos, profile photos, Kelp checklist)
- **Storage**: Netlify Blobs (`@netlify/blobs`) with optimistic concurrency (`ETag` retry) and automatic local JSON fallback (`.local-data/`) for local development and tests
- **Email**: Resend API (with a copyable one-click link + `mailto:` fallback in the UI whenever `RESEND_API_KEY` isn't configured or you want to send a link manually)

## Deploying to Netlify

1. Push this repository to GitHub (or connect it in Netlify).
2. Netlify will automatically pick up `netlify.toml` (`npm run build`, publish `dist`, functions `netlify/functions`).
3. In **Netlify → Site configuration → Environment variables**, set:

| Variable | Required | Description |
| --- | --- | --- |
| `SESSION_SECRET` | Yes | Random secret (32+ chars) for signing session cookies (`openssl rand -hex 32`) |
| `ADMIN_DOMAINS` | Optional (default `kelp.agency`) | Comma-separated domains where any email automatically receives Kelp admin access |
| `ADMIN_EMAILS` | Optional | Comma-separated Kelp admin emails with optional display names, e.g. `Luke Kenney <luke@kelp.agency>` |
| `RESEND_API_KEY` | Recommended | Resend API key for automatic magic-link emails |
| `EMAIL_FROM` | When using Resend | Verified Resend sender, e.g. `Kelp's Brand Studio <studio@kelp.agency>` |
| `APP_URL` | Optional | Custom domain URL if you want to override Netlify's `URL` (e.g. `https://studio.kelp.agency`) |

4. Deploy! Open your site, enter an email from `ADMIN_EMAILS`, click the emailed sign-in link, create your first client project, and invite client team members.

## Local Development

```bash
cp .env.example .env
npm install
npm run test
npx netlify dev
```

When `RESEND_API_KEY` is blank locally, requesting a sign-in link displays a clickable dev sign-in link directly on the sign-in screen and logs it to the terminal.
