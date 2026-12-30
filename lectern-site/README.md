# Digital lectern website

Standalone shop site for digital lecterns. Trades as HD Digital Builds. The logo in use is `brand/hd-digital-builds-screen-box`; the other logo options are kept in `brand/`.

- `site.config.mjs`: name, domain, contact details, prices, live switch
- `options.mjs`: order options and prices (feeds the form, price page and totals)
- `home.mjs`, `pages.mjs`: page content
- `src/`: styles, scripts and images. `build.mjs` writes the finished site to `public/`

`node build.mjs` builds it. `node build.mjs --preview <folder>` makes a copy that works from any folder.

Orders go to HQ's public enquiry form (`/q/enquiry`) and arrive as an Enquiry-stage job plus an email to the owner. No payment is taken.

## Built in for search
One page per search topic, titles and descriptions, canonical links, sitemap, robots.txt, llms.txt, share image, and structured data (Organization, Product, Service, Article, FAQ, breadcrumbs).

## Changing the name
Set `name` and `domain` in `site.config.mjs`, copy `brand/<name>-dark.svg` over `src/assets/logo-dark.svg`, and redraw `favicon.svg` and `apple-touch-icon.png` (they carry the boxed HD screen). The photos carry no brand name.

## Going live
1. Main address: www.hd-digital.co.uk (registered at Squarespace). Turn off DNSSEC there if it is on, add the domain to Cloudflare, switch nameservers, then attach both the bare and www addresses to the `hd-digital-builds` Worker. Forward from Squarespace (301): digitallecterns.com, digitallectern.co.uk, customlecterns.co.uk and customslecterns.com to the home page, digitallecternhire.co.uk to `/digital-lectern-hire`.
2. `SHOP_ORIGINS` in HQ's `wrangler.toml` already lists the workers.dev and hd-digital.co.uk addresses.
3. In `site.config.mjs` set `legal` (a sole trader using a business name must show their own name and address) and `live: true`.
4. `node build.mjs && node worker.mjs && npx wrangler deploy`, attach the domain, and send one test order.
5. Google Search Console and Bing Webmaster Tools: verify and submit `/sitemap.xml`.
6. Link to the new site from the digital lectern pages on hd-events.co.uk. Both sites cover the same searches, so decide which one should lead.
7. Optional: set `analytics`. That adds the cookie banner and tracks orders and hire requests.

`render/` holds the Blender scripts behind the comfort monitor pictures: `screen.py <font.ttf>` draws the screen, `mon.py` renders, `frames.py` makes the 36 spin pictures.

Uploaded on 30 December 2026 to https://hd-digital-builds.huw-ae7.workers.dev, hidden from search engines until `live: true`. To update it: `node build.mjs && node worker.mjs && npx wrangler deploy`. `worker.mjs` packs the files into the Worker.
