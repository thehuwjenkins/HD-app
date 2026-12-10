# HD Events HQ

Cloudflare Worker app: owner dashboard, crew portal, stock and shortage checker, CRM, packages, cross-hire.

## Layout
| Path | Purpose |
|---|---|
| `src/worker.js` | Request routing, sign-in check, daily backup schedule |
| `src/access.js` | Cloudflare Access sign-in check |
| `src/store.js` | Table storage: per-record saves, history, undo |
| `src/safety.js` | Backups, restore, audit log, backup status |
| `src/migrate.js` | One-off move from the old single record to tables |
| `src/files.js` | Photo and logo storage (R2) |
| `src/pages.js` | Crew page and upgrade screen |
| `src/ai.js` | AI image generation (Cloudflare Workers AI) |
| `src/owner.html` | Owner page shell |
| `public/app/` | Owner app in the browser, one file per area: overview, pipeline, calendar, jobs, inventory, CRM, … |
| `public/app/planner*.js`, `sitemap.js`, `creative.js` | Event planner: checklist and documents, site map, creative board and poster studio |
| `public/app/showdesigner.js`, `showfile.js` | Show Designer: lighting looks and chases on a stage view, exported as a QLC+ workspace (.qxw); show sheets for mixing desks (inputs 1–48, outputs 1–16, matrix 1–6, groups 1–8; printed, blank or filled in, CSV, X32/M32 scene); AI helper (`src/ai.js`) |
| `public/app/styles.css` | Styles, with colour and spacing tokens at the top |
| `public/app/stock.js` | Stock checks, shared by server and browser |
| `migrations/` | D1 database schema |
| `showcaller/` | Show Caller: separate laptop tool that follows a show script by ear and fires X32/M32 mutes and scene changes (see `showcaller/README.md`) |

## Docs
- `docs/BUILD_PLAN.md`: the plan and status
- `docs/DEPLOY.md`: how to deploy (Phases 1 to 4)
- `docs/RESTORE.md`: getting data back, and the restore drill
- `docs/DATA_MODEL.md`: tables, saving and history
- `docs/SECURITY_REVIEW.md`: security review

## Tests
`npm test` (Node 22+, no dependencies). Covers the upgrade, per-record saves and conflicts, undo, backups,
restore, uploads and access rules, against a real SQLite database and signed Access tokens.
