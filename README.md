# Carlos Trash Removal & Hauling: website + admin

Hosted on Netlify: https://carlos-trash-removal.netlify.app

## What's here
- `index.html`, `styles.css`, `main.js`: the public site (no build step)
- `admin/`: Carlos's admin page at `/admin/` (leads CRM, specials, work photos)
- `netlify/functions/api.mjs`: the backend for every `/api/*` route
- `img/`: photos. `img/work/` are real job photos; the rest were generated with Higgsfield.

## Data
Stored in Netlify Blobs (stores: `leads`, `content`, `media`, `ratelimits`).
Quote and newsletter forms post to `/api/lead` and land in the CRM.

## Login
Set in Netlify environment variables, never in this repo:
`ADMIN_USERNAME`, `ADMIN_PASSWORD`, `SESSION_SECRET`.
Change the password in Netlify (Project configuration → Environment variables), then redeploy.

## Deploy
`npx netlify-cli deploy --prod --dir .`

## Local
`npx netlify-cli dev` then open http://localhost:8888/admin/
