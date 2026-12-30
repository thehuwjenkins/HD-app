// Builds the site into public/. `node build.mjs --preview <folder>` builds a copy whose links end in .html.
import {mkdirSync, rmSync, cpSync, writeFileSync, readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
import c from './site.config.mjs';
import options from './options.mjs';
import makePages, {homeFaq} from './pages.mjs';
import home from './home.mjs';

const root = fileURLToPath(new URL('.', import.meta.url));
const at = process.argv.indexOf('--preview'), preview = at > 0;
if (preview && !process.argv[at + 1]) throw new Error('--preview needs a folder');
const out = preview ? process.argv[at + 1] : join(root, 'public');
const gbp = n => '£' + n.toLocaleString('en-GB');
const esc = s => String(s).replace(/[&<>"]/g, x => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'})[x]);
const u = (slug = '', hash = '') => (preview ? (slug || 'index') + '.html' : '/' + slug) + (hash && '#' + hash);
const full = slug => c.domain + '/' + slug;
const asset = f => (preview ? '' : '/') + 'assets/' + f;
const ver = f => (preview ? '' : '/') + f + (preview ? '' : '?v=' + createHash('sha256').update(readFileSync(join(root, 'src', f))).digest('hex').slice(0, 8));
const priceText = i => i.price ? gbp(i.price) : "We'll quote";
const standard = ['Full-height front display for logos, slides and video', 'Solid, stage-ready black cabinet', 'Rear connection panel with HDMI and powerCON power', 'Hidden cable management'];
const optionGroup = g => `<fieldset class="opts"><legend>${g.group}${g.hint ? ` <small>${g.hint}</small>` : ''}</legend>${g.items.map(i => `
          <label><input type="checkbox" id="${i.id}"${i.screen ? ' data-screen' : ''}${i.price ? ` data-price="${i.price}"` : ''} data-name="${esc(i.name)}"><span><b>${i.name}</b>${i.text}</span><em>${priceText(i)}</em></label>`).join('')}
        </fieldset>`;
const priceTable = `<table><thead><tr><th scope="col">Item</th><th scope="col">Price ex VAT</th></tr></thead><tbody><tr><th scope="row">Standard lectern<small>${standard.join('. ')}</small></th><td>${gbp(c.base)}</td></tr>${options.flatMap(g => g.items).map(i => `<tr><th scope="row">${i.name}<small>${i.text}</small></th><td>${priceText(i)}</td></tr>`).join('')}<tr><th scope="row">Hire<small>Per lectern, plus delivery</small></th><td>${gbp(c.hire)} a day</td></tr></tbody></table>`;
const img = (f, w, h, alt, cap) => `<figure><img src="${asset(f)}" width="${w}" height="${h}" loading="lazy" alt="${esc(alt)}">${cap ? `<figcaption>${cap}</figcaption>` : ''}</figure>`;
const priceOf = id => gbp(options.flatMap(g => g.items).find(i => i.id === id).price);
// Tappable points on the photos. x and y are percentages of the picture.
const closer = [
  {img: ['lectern-top-monitor.webp', 738, 922, 'Top of a digital lectern, with a monitor, microphone and pull-out shelf'], points: [
    [57, 18, 'Comfort monitor', `The speaker sees slides, notes or a timer. Option: ${priceOf('oComfort')}, or ${priceOf('oTouch')} for touch.`],
    [50, 5, 'Gooseneck microphone', `Fitted at the front edge, clear of the screen. Option: ${priceOf('oGoose')} for a pair.`],
    [27, 61, 'Pull-out laptop shelf', "Slides out for the speaker's laptop, then away again. Option: we'll quote."],
    [77, 94, 'Connections', 'Cables plug in low down, out of the audience\'s view.']]},
  {img: ['lectern-rear-panel.webp', 720, 540, 'Connection panel with HDMI, blue powerCON and XLR connectors'], points: [
    [22, 28, 'HDMI', 'One for each screen, so the front can show branding while the speaker sees slides.'],
    [41, 40, 'powerCON', 'One locking power lead runs everything in the lectern.'],
    [71, 49, 'XLR', `Microphones go straight to the sound desk. Comes with built-in microphone inputs, ${priceOf('oMicIn')}.`]]}
];
const spots = ({img: [f, w, h, alt], points}, n) => `<div class="spots"><div class="pic"><img src="${asset(f)}" width="${w}" height="${h}" loading="lazy" alt="${esc(alt)}">${points.map(([x, y], i) => `<button type="button" class="dot" data-p="${n}-${i}" style="left:${x}%;top:${y}%" tabindex="-1" aria-hidden="true"></button>`).join('')}</div><ul>${points.map(([, , t, d], i) => `<li><button type="button" class="item" data-p="${n}-${i}" aria-pressed="${!i}"><b>${t}</b><span>${d}</span></button></li>`).join('')}</ul></div>`;
const faqSection = faq => faq.length ? `<section class="faq" id="questions"><h2>Questions</h2><div>${faq.map(([q, a], i) => `<details${i ? '' : ' open'}><summary>${q}</summary><p>${a}</p></details>`).join('')}</div></section>` : '';

const waLink = (text = `Hi ${c.name}, I'd like to ask about `) => `https://wa.me/${c.whatsapp}?text=${encodeURIComponent(text)}`;
const waIcon = '<svg viewBox="0 0 32 32" width="26" height="26" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2.4" d="M5 22a12 12 0 1 1 5 5l-7 2z"/><path fill="currentColor" d="M11 9c-2 0-3 2-2 5 2 5 5 8 10 9 2 0 4-1 4-4l-4-2-2 2c-2-1-4-3-5-5l1-2-1-3z"/></svg>';
const TOPICS = ['Digital lecterns', 'Comfort monitors', 'Custom builds', 'Something else'];
// One enquiry form, used on the home page and on pages with an `enquire` topic.
const enquiry = (topic = TOPICS[0], ask = `I'd like to ask about `) => `<section class="enquire" id="enquire">
  <div><h2>Ask us a question</h2><p>Tell us what you're after and we'll come back to you. For a priced lectern, the <a href="${u('', 'build')}">order form</a> is quicker.</p>
    <p><a class="btn wa" href="${waLink(`Hi ${c.name}, ${ask}`)}" target="_blank" rel="noopener">${waIcon}Ask on WhatsApp</a></p>
    <p class="note">Or call <a href="tel:${c.phoneLink}">${c.phone}</a>, or email <a href="mailto:${c.email}">${c.email}</a>.</p></div>
  <form id="enquiry" class="details" novalidate>
    <p><label for="qName">Your name</label><input id="qName" name="name" autocomplete="name" maxlength="80" required></p>
    <p><label for="qCompany">Company or venue</label><input id="qCompany" name="company" autocomplete="organization" maxlength="120"></p>
    <p><label for="qEmail">Email</label><input id="qEmail" name="email" type="email" autocomplete="email" maxlength="254" required></p>
    <p><label for="qPhone">Phone</label><input id="qPhone" name="phone" type="tel" autocomplete="tel" maxlength="30"></p>
    <p class="wide"><label for="qAbout">What's it about?</label><select id="qAbout" name="about">${TOPICS.map(t => `<option${t === topic ? ' selected' : ''}>${t}</option>`).join('')}</select></p>
    <p class="wide"><label for="qMessage">Your message</label><textarea id="qMessage" name="message" rows="5" maxlength="2000" required></textarea></p>
    <p class="trap" aria-hidden="true"><label for="qWebsite">Leave this empty</label><input id="qWebsite" name="website" tabindex="-1" autocomplete="off"></p>
    <div class="wide"><button class="btn">Send enquiry</button> <span class="note">See our <a href="${u('privacy')}">privacy notice</a>.</span><p id="enquirySaid" role="status"></p></div>
  </form>
</section>`;

const pages = makePages({c, u, gbp, img, priceTable, asset});
const org = {'@type': 'Organization', '@id': c.domain + '/#org', name: c.name, url: c.domain + '/', logo: c.domain + '/assets/apple-touch-icon.png', email: c.email, telephone: c.phoneLink, parentOrganization: {'@type': 'Organization', name: 'HD Events', url: 'https://www.hd-events.co.uk/'}};
const faqLd = faq => faq.length ? [{'@type': 'FAQPage', mainEntity: faq.map(([q, a]) => ({'@type': 'Question', name: q, acceptedAnswer: {'@type': 'Answer', text: a}}))}] : [];
const ld = p => {
  const g = [org];
  if (!p.slug) g.push({'@type': 'WebSite', '@id': c.domain + '/#site', url: c.domain + '/', name: c.name, publisher: {'@id': org['@id']}, inLanguage: 'en-GB'},
    {'@type': 'Product', name: 'Digital lectern', description: p.desc, image: [c.domain + '/assets/hero.webp'], brand: {'@type': 'Brand', name: c.name}, category: 'Lecterns',
      offers: {'@type': 'Offer', url: full('') + '#build', priceCurrency: 'GBP', price: c.base, availability: 'https://schema.org/MadeToOrder', seller: {'@id': org['@id']},
        priceSpecification: {'@type': 'UnitPriceSpecification', price: c.base, priceCurrency: 'GBP', valueAddedTaxIncluded: false}}});
  else {
    const trail = [['Home', ''], ...(p.parent ? [[pages.find(x => x.slug === p.parent).h1, p.parent]] : []), [p.h1, p.slug]];
    g.push({'@type': 'BreadcrumbList', itemListElement: trail.map(([name, s], i) => ({'@type': 'ListItem', position: i + 1, name, item: full(s)}))});
  }
  if (p.type === 'hire') g.push({'@type': 'Service', name: p.h1, serviceType: 'Digital lectern hire', description: p.desc, url: full(p.slug), provider: {'@id': org['@id']}, areaServed: p.area || 'United Kingdom',
    offers: {'@type': 'Offer', priceCurrency: 'GBP', priceSpecification: {'@type': 'UnitPriceSpecification', price: c.hire, priceCurrency: 'GBP', unitCode: 'DAY', valueAddedTaxIncluded: false}}});
  if (p.type === 'article') g.push({'@type': 'Article', headline: p.h1, description: p.desc, dateModified: c.updated, author: {'@id': org['@id']}, publisher: {'@id': org['@id']}, image: c.domain + '/assets/share.jpg', mainEntityOfPage: full(p.slug)});
  return JSON.stringify({'@context': 'https://schema.org', '@graph': [...g, ...faqLd(p.faq || [])]}).replace(/</g, '\\u003c');
};

const nav = pages.filter(p => p.nav);
const shell = (p, main) => `<!doctype html>
<html lang="en-GB">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(p.title.includes(c.name) ? p.title : `${p.title} | ${c.name}`)}</title>
${preview ? `<meta name="claude:search" content="Preview of a shop website for digital lecterns, also called LED lecterns or digital podiums. Visitors try a name or logo on a lectern photo, choose options with a running price, and fill in an order to buy or hire. White pages with stage photography and cyan and purple accents.">\n` : ''}<meta name="description" content="${esc(p.desc)}">
<meta name="robots" content="${c.live && !p.noindex ? 'index,follow,max-image-preview:large' : 'noindex'}">
${p.noindex ? '' : `<link rel="canonical" href="${full(p.slug)}">\n`}${c.searchConsole ? `<meta name="google-site-verification" content="${esc(c.searchConsole)}">\n` : ''}<meta property="og:type" content="website">
<meta property="og:site_name" content="${esc(c.name)}">
<meta property="og:title" content="${esc(p.title)}">
<meta property="og:description" content="${esc(p.desc)}">
<meta property="og:url" content="${full(p.slug)}">
<meta property="og:image" content="${c.domain}/assets/share.jpg">
<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="#ffffff">
<link rel="icon" href="${asset('favicon.svg')}" type="image/svg+xml">
<link rel="apple-touch-icon" href="${asset('apple-touch-icon.png')}">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600&amp;display=swap">
<link rel="stylesheet" href="${ver('style.css')}">
<script type="application/ld+json">${ld(p)}</script>
</head>
<body>
<a class="skip" href="#main">Skip to content</a>
<header>
  <a href="${u()}" class="logo"><img src="${asset('logo-dark.svg')}" alt="${esc(c.name)}" width="297" height="100"></a>
  <nav aria-label="Main">${nav.map(n => `<a href="${u(n.slug)}"${n === p ? ' aria-current="page"' : ''}>${n.nav}</a>`).join('')}</nav>
  <a class="btn small" href="${u('', 'build')}">Order</a>
</header>
<main id="main">
${main}
</main>
<footer>
  <div class="cols">
    <div><img src="${asset('logo-dark.svg')}" alt="${esc(c.name)}" width="297" height="100" loading="lazy"><p>Digital lecterns and custom screen builds, made in the UK by <a href="https://www.hd-events.co.uk/">HD Events</a>.${c.legal ? `<br>${esc(c.legal)}` : ''}</p></div>
    ${[['Buy', [['', 'Build and order'], 'digital-lectern-prices', 'comfort-monitors', 'custom-digital-builds', 'lecterns-for-av-companies', 'lecterns-for-venues']], ['Hire', ['digital-lectern-hire', 'digital-lectern-hire-london', 'digital-lectern-hire-south-wales']], ['Learn', ['digital-lectern-guide', 'led-lectern-digital-podium', 'brangwyn-hall-lecterns']], ['Company', ['about', 'contact', 'privacy']]]
      .map(([t, l]) => `<nav aria-label="${t}"><h2>${t}</h2>${l.map(s => Array.isArray(s) ? `<a href="${u('', 'build')}">${s[1]}</a>` : `<a href="${u(s)}">${pages.find(x => x.slug === s).h1}</a>`).join('')}</nav>`).join('')}
  </div>
  <p class="fine"><a href="mailto:${c.email}">${c.email}</a> <a href="tel:${c.phoneLink}">${c.phone}</a>${c.analytics ? ' <button id="cookieSettings" type="button">Cookie settings</button>' : ''}</p>
</footer>
<a class="wafix" href="${waLink(p.ask && `Hi ${c.name}, ${p.ask}`)}" target="_blank" rel="noopener" aria-label="Message ${esc(c.name)} on WhatsApp">${waIcon}<span>WhatsApp</span></a>
${c.analytics ? '<div id="cookies" role="region" aria-label="Cookies" hidden><p>Can we use Google Analytics cookies to see how the site is used?</p><button class="btn small" id="cookieYes">Accept</button><button class="btn small line" id="cookieNo">Decline</button></div>\n' : ''}<script>window.SHOP = ${JSON.stringify({name: c.name, endpoint: preview ? '' : c.orders, email: c.email, analytics: c.analytics}).replace(/</g, '\\u003c')};</script>
${c.analytics ? `<script src="${ver('consent.js')}"></script>\n` : ''}${p.slug === '' && !p.noindex ? `<script src="${ver('app.js')}"></script>\n` : ''}${p.enquire || (p.slug === '' && !p.noindex) ? `<script src="${ver('enquire.js')}"></script>\n` : ''}${p.spin || (p.slug === '' && !p.noindex) ? `<script src="${ver('spin.js')}"></script>\n` : ''}</body>
</html>
`;

const CTA = {hire: ['hire-form', 'Request a hire', 'Got a date in mind?', 'Check your date'], custom: ['custom-form', 'Tell us your idea', 'Got something in mind?', 'Send us your idea'], ask: ['enquire', 'Send an enquiry'], buy: ['build', 'Build and price yours', 'Ready to price yours?', 'Choose your options']};
const inner = p => `<section class="phead${p.photo ? ' has' : ''}">
  <img class="wave" src="${asset('wave.svg')}" alt="" width="1200" height="300">
  <div class="copy">
    ${p.noindex ? '' : `<p class="crumbs"><a href="${u()}">Home</a>${p.parent ? ` / <a href="${u(p.parent)}">${pages.find(x => x.slug === p.parent).h1}</a>` : ''}</p>`}
    <h1>${p.h1}</h1><p>${p.lead}</p>
    ${p.cta ? `<div class="acts"><a class="btn" href="${p.enquire ? '#enquire' : u('', CTA[p.cta][0])}">${CTA[p.cta][1]}</a>${p.enquire ? `<a class="btn line" href="${waLink(`Hi ${c.name}, ${p.ask || "I'd like to ask about "}`)}" target="_blank" rel="noopener">WhatsApp us</a>` : ''}</div>` : ''}
  </div>${p.photo ? `\n  <img class="shot" src="${asset(p.photo[0])}" width="${p.photo[1]}" height="${p.photo[2]}" fetchpriority="high" alt="${esc(p.photo[3])}">` : ''}
</section>
${p.body ? `<section class="pale"><div class="text">${p.body}</div></section>` : ''}
${p.enquire ? enquiry(p.enquire, p.ask) : ''}
${faqSection(p.faq || [])}
${p.cta && !p.enquire ? `<section class="end"><h2>${CTA[p.cta][2]}</h2><a class="btn" href="${u('', CTA[p.cta][0])}">${CTA[p.cta][3]}</a></section>` : ''}`;

rmSync(out, {recursive: true, force: true});
mkdirSync(out, {recursive: true});
cpSync(join(root, 'src/assets'), join(out, 'assets'), {recursive: true});
for (const f of ['style.css', 'app.js', 'spin.js', 'enquire.js', ...(c.analytics ? ['consent.js'] : [])]) cpSync(join(root, 'src', f), join(out, f));
const put = (f, s) => writeFileSync(join(out, f), s);
const hp = {slug: '', title: `${c.name}: digital lecterns to buy or hire, built in the UK`, desc: `Digital lecterns with a full-height front screen, built to order in the UK. From ${gbp(c.base)} ex VAT or ${gbp(c.hire)} a day to hire. Choose options and order online.`, faq: homeFaq(c)};
put('index.html', shell(hp, home({c, u, asset, gbp, options, optionGroup, standard, faqSection, homeFaq: hp.faq, closer, spots, enquiry})));
for (const p of pages) put(p.slug + '.html', shell(p, inner(p)));
put('404.html', shell({slug: '', noindex: true, title: 'Page not found', desc: 'That page does not exist.'}, inner({noindex: true, h1: "We can't find that page", lead: 'It may have moved. The order form and prices are a click away.', cta: 'buy'})));
if (!preview) {
  put('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${[hp, ...pages].map(p => `  <url><loc>${full(p.slug)}</loc><lastmod>${c.updated}</lastmod></url>`).join('\n')}\n</urlset>\n`);
  put('robots.txt', c.live ? `User-agent: *\nAllow: /\n\nSitemap: ${c.domain}/sitemap.xml\n` : 'User-agent: *\nDisallow: /\n');
  put('llms.txt', `# ${c.name}\n\n> ${hp.desc}\n\nAlso called: LED lectern, screen lectern, digital podium.\n\n## Pages\n${[hp, ...pages].map(p => `- [${p.h1 || 'Home and order form'}](${full(p.slug)}): ${p.desc}`).join('\n')}\n`);
  put('_headers', `/assets/*\n  Cache-Control: public, max-age=604800\n/*\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: strict-origin-when-cross-origin\n  X-Frame-Options: DENY\n`);
}
console.log(`Built ${pages.length + 2} pages into ${out}`);
