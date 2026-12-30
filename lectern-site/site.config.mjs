// Everything that changes when the name is chosen or the site goes live. Then run: node build.mjs
export default {
  name: 'HD Digital Builds',
  domain: 'https://www.digitallecterns.com',    // main address; the bare domain redirects to www
  live: false,                                  // false: search engines are told to stay away
  orders: 'https://hq.hd-events.co.uk/q/enquiry',                                   // HQ takes orders and enquiries; this site's address must be in HQ's SHOP_ORIGINS. Empty: forms offer an email instead
  analytics: '',                                // Google Analytics ID (G-...). Empty: no analytics and no cookie banner
  searchConsole: '',                            // Google Search Console verification code
  email: 'hello@hd-events.co.uk',
  phone: '07487 650010', phoneLink: '+447487650010', whatsapp: '447487650010',
  legal: '',                                    // trader's legal name and address, shown in the footer. Needed before launch
  updated: '2026-12-30',
  base: 750, hire: 100,                         // ex VAT
  get paysBack() { return Math.ceil(this.base / this.hire); } // days of hire that cost as much as buying
};
