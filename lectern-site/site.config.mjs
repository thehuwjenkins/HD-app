// Everything that changes when the name is chosen or the site goes live. Then run: node build.mjs
export default {
  name: 'HD Digital Builds',
  domain: 'https://www.digitallecterns.co.uk',  // free on 30 December 2026, not registered yet
  live: false,                                  // false: search engines are told to stay away
  orders: '',                                   // live: 'https://hq.hd-events.co.uk/q/enquiry'. Empty: the form offers a ready-written email instead
  analytics: '',                                // Google Analytics ID (G-...). Empty: no analytics and no cookie banner
  searchConsole: '',                            // Google Search Console verification code
  email: 'hello@hd-events.co.uk',
  phone: '07487 650010', phoneLink: '+447487650010',
  legal: '',                                    // trader's legal name and address, shown in the footer. Needed before launch
  updated: '2026-12-30',
  base: 750, hire: 100,                         // ex VAT
  get paysBack() { return Math.ceil(this.base / this.hire); } // days of hire that cost as much as buying
};
