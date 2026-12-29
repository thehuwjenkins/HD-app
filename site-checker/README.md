# Site checker

Visits every page of the website once a day, stores the results in PostgreSQL and shows them on a dashboard. It also has a strength test you start by hand. It is separate from the HQ app.

## Start it

You need a computer or server that stays on, with [Docker](https://www.docker.com/products/docker-desktop/).

1. In this folder, create a file called `.env` holding one line: `DASHBOARD_PASSWORD=choose-a-password`
2. Run `docker compose up -d --build`
3. Open <http://localhost:8090>. Any username works, with your password.

The first check starts straight away if today's check time has passed. If the computer was off at the set time, the check runs when it is back on, provided it is still the same day.

The dashboard opens only on that computer. To reach it from elsewhere, put it behind something that adds HTTPS, such as Cloudflare Tunnel with Access. Do not open the port directly.

## Settings (in `.env`)

| Setting | Default | Meaning |
|---|---|---|
| `DASHBOARD_PASSWORD` | none, required | Dashboard password |
| `SITE_URL` | `https://www.hd-events.co.uk` | Site to check. Only use a site you own |
| `CHECK_TIME` | `06:30` | Daily check time, UK time |

## What the daily check covers

- Pages that fail, links to broken pages, redirects and load times
- Titles, descriptions, headings, canonical addresses, structured data, alt text and phone setup
- Pages accidentally hidden from search, missing sitemap entries, and robots.txt blocking Google, Bing or AI crawlers

It reads the page as delivered and does not run JavaScript, so it cannot test forms or buttons.

## Strength test

Builds up to the number of visitors you choose in four steps of 20 seconds. Hard limits: 100 visitors and 5,000 requests. It stops early if over 5% of requests fail or the slowest 5% take over 3 seconds. The requests may count towards your hosting plan's allowance. It all comes from one internet connection, so a poor result can also mean that connection is slow, or that the host is limiting it.

## Keeping it out of visitor figures

Every request carries the user agent `HDSiteChecker/1.0 (synthetic monitoring; …)` and the header `X-Synthetic-Traffic`. It runs no JavaScript, so tag-based tools such as Google Analytics do not see it. Server-side figures, such as Cloudflare's traffic totals, do count it; filter on the user agent there.

These visits do not improve search ranking. The value is in finding and fixing faults.

## For developers

`npm run check` and `npm run load -- 25` run from the command line, using `DATABASE_URL`. For all the tests, point `TEST_DATABASE_URL` at an empty database (its tables are wiped) and run `npm test`.
