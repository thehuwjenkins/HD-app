# Digital lectern website

Standalone shop site for digital lecterns. "HD Lecterns" is a working name; 15 options with logos are in `brand/`.

- `site.config.mjs`: name, domain, contact details, prices, live switch
- `options.mjs`: order options and prices (feeds the form, price page and totals)
- `home.mjs`, `pages.mjs`: page content
- `src/`: styles, scripts and images. `build.mjs` writes the finished site to `public/`

`node build.mjs` builds it. `node build.mjs --preview <folder>` makes a copy that works from any folder.

Orders go to HQ's public enquiry form (`/q/enquiry`) and arrive as an Enquiry-stage job plus an email to the owner. No payment is taken.

## Built in for search
One page per search topic, titles and descriptions, canonical links, sitemap, robots.txt, llms.txt, share image, and structured data (Organization, Product, Service, Article, FAQ, breadcrumbs).

## Changing the name
Set `name` and `domain` in `site.config.mjs`, copy `brand/<name>-light.svg` over `src/assets/logo-light.svg`, and redraw `favicon.svg` and `apple-touch-icon.png` (they say "HD"). The photos carry no brand name.

## Going live
1. Register the domain and add it to Cloudflare. Pick www or non-www and redirect the other to it.
2. Set `SHOP_ORIGINS` in HQ's `wrangler.toml` `[vars]` to the site's address (comma-separated if more than one) and deploy HQ.
3. In `site.config.mjs` set `orders`, `legal` (a sole trader using a business name must show their own name and address) and `live: true`.
4. `node build.mjs && npx wrangler deploy`, attach the domain, and send one test order.
5. Google Search Console and Bing Webmaster Tools: verify and submit `/sitemap.xml`.
6. Link to the new site from the digital lectern pages on hd-events.co.uk. Both sites cover the same searches, so decide which one should lead.
7. Optional: set `analytics`. That adds the cookie banner and tracks orders and hire requests.
