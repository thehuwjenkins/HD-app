// Everything that changes when the name is chosen or the site goes live. Then run: node build.mjs
export default {
  name: 'HD Lecterns',                          // working name
  domain: 'https://www.hdlecterns.co.uk',       // not registered yet
  live: false,                                  // false: search engines are told to stay away
  orders: '',                                   // live: 'https://hq.hd-events.co.uk/q/enquiry'. Empty: preview, nothing is sent
  analytics: '',                                // Google Analytics ID (G-...). Empty: no analytics and no cookie banner
  searchConsole: '',                            // Google Search Console verification code
  email: 'hello@hd-events.co.uk',
  phone: '07487 650010', phoneLink: '+447487650010',
  legal: '',                                    // trader's legal name and address, shown in the footer. Needed before launch
  updated: '2026-12-30',
  base: 1465, hire: 250                         // ex VAT
};
