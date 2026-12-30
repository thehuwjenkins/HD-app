// Every page except the home page. Each targets one thing people search for.
// body gets helpers: u(slug) links to a page, img(...) places a photo.
export const homeFaq = c => [
  ['What happens after I send an order?', 'We check your options, then reply with a fixed price, the delivery cost and a build date. Nothing is built or charged until you approve it.'],
  ['How long does a build take?', "It depends on the specification. We confirm the timescale when we quote. If you're working to a date, put it on the order."],
  ['What can the front screen show?', 'Anything you can send to a display: a logo, sponsor slides, speaker names, video or a live feed. The optional media player runs it without a laptop.'],
  ['Do prices include VAT and delivery?', 'No. Prices are ex VAT, and delivery and installation are quoted for your location.'],
  ['Can you put our branding on it?', 'Yes. The front screen shows any artwork you send it, and custom branding on the cabinet is a £399 option.'],
  ['Do you install as well as deliver?', 'Yes, across the UK, including London.']
];

export default ({c, u, gbp, img, priceTable, asset}) => [
{
  slug: 'digital-lectern-hire', nav: 'Hire', type: 'hire',
  title: `Digital lectern hire from ${gbp(c.hire)} a day, UK-wide`,
  desc: `Hire a digital lectern with a full-height front screen from ${gbp(c.hire)} a day plus delivery. For conferences, awards nights and AGMs across the UK.`,
  h1: 'Digital lectern hire',
  lead: `Hire a lectern with a full-height front screen from ${gbp(c.hire)} a day, plus delivery. We bring it anywhere in the UK, for a conference, awards night, AGM or launch.`,
  cta: 'hire', photo: ['lectern-in-use.webp', 900, 1125, 'Speaker on stage behind a digital lectern with a lit front screen'],
  body: `<h2>What you get</h2>
<ul><li>A black digital lectern with a full-height front display</li><li>HDMI for your content and powerCON for power, on one connection panel</li><li>Delivery and collection, quoted for your venue</li></ul>
<p>Need microphones or a screen for the speaker as well? Say so in the notes and we'll include them in the quote.</p>
<h2>How hire works</h2>
<ol><li><b>Send the date and venue.</b> Use the order form and choose hire.</li><li><b>We confirm the price.</b> You get the hire and delivery cost together, and a yes or no on the date.</li><li><b>We deliver it.</b> Our technicians can set it up and connect it to the venue's system.</li></ol>
<h2>What to send us for the screen</h2>
<p>The front screen is portrait, taller than it is wide. Logos and speaker names work best with plenty of space around them. Slides made for a widescreen projector will look small, so make a portrait version if you can.</p>
<h2>Hire or buy?</h2>
<p>The standard lectern costs ${gbp(c.base)} to buy, so if you need one for ${c.paysBack} days or more a year, buying usually works out cheaper. <a href="${u('digital-lectern-prices')}">Compare the prices</a>.</p>`,
  faq: [['How much does it cost to hire a digital lectern?', `From ${gbp(c.hire)} per lectern per day, plus delivery. Delivery depends on where the venue is.`],
    ['Can AV companies hire from you?', 'Yes. We hire to AV and events companies as well as to venues and organisers.'],
    ['Can I hire two matching lecterns?', 'Ask for the number you need on the order form and we will confirm what is available on your date.']]
},
{
  slug: 'digital-lectern-hire-london', type: 'hire', area: 'London', parent: 'digital-lectern-hire',
  title: 'Digital lectern hire in London',
  desc: `Digital lectern hire for London conferences, awards and AGMs from ${gbp(c.hire)} a day plus delivery. Delivered and set up by technicians.`,
  h1: 'Digital lectern hire in London',
  lead: `Digital lecterns for London conferences, awards ceremonies and AGMs, from ${gbp(c.hire)} a day plus delivery. Our technicians deliver and set them up.`,
  cta: 'hire', photo: ['lectern-steel-awards.webp', 698, 872, 'Digital lectern showing awards night branding'],
  body: `<h2>Planning a London delivery</h2>
<p>London venues often have fixed loading times. When you send your request, tell us:</p>
<ul><li>the venue and its postcode</li><li>when we can load in, and when it has to be out</li><li>whether there's a goods lift or step-free route to the stage</li><li>who is running the sound and screens on the day</li></ul>
<h2>Works with the AV team already there</h2>
<p>The lectern takes HDMI and powerCON on its connection panel. If you add built-in microphone inputs, they come out on XLR for the sound desk. That makes it simple to hand over to a venue's in-house team or your own supplier.</p>`,
  faq: [['Do you deliver to all of London?', 'Yes. Send the venue postcode and we will quote delivery with the hire.'],
    ['Can you set it up?', 'Yes. Our technicians deliver and set up lecterns in London.']]
},
{
  slug: 'digital-lectern-hire-south-wales', type: 'hire', area: 'South Wales', parent: 'digital-lectern-hire',
  title: 'Digital lectern hire in South Wales: Cardiff and Swansea',
  desc: `Hire a digital lectern in Cardiff, Swansea and across South Wales from ${gbp(c.hire)} a day plus delivery, from the team that builds them.`,
  h1: 'Digital lectern hire in South Wales',
  lead: `We're based in South Wales, so Cardiff, Swansea and Neath are our home ground. Hire from ${gbp(c.hire)} a day plus delivery.`,
  cta: 'hire', photo: ['digital-lecterns.webp', 1200, 900, 'Two digital lecterns on stage at the Brangwyn Hall, Swansea'],
  body: `<h2>Already on stage in Swansea</h2>
<p>We built the pair of lecterns at the Brangwyn Hall, where they've been used for conferences. <a href="${u('brangwyn-hall-lecterns')}">See what went into them</a>.</p>
<h2>Hire from the people who build them</h2>
<p>The team that delivers your lectern is the team that makes it, so you can ask about connections, artwork or a custom finish and get a straight answer.</p>`,
  faq: [['Which areas do you cover?', 'All of South Wales, including Cardiff, Swansea and Neath, and the rest of the UK.'],
    ['Can I see one before I hire?', 'Ask us when you send your request and we will tell you what we can arrange.']]
},
{
  slug: 'digital-lectern-prices', nav: 'Prices', type: 'article',
  title: 'How much does a digital lectern cost? UK prices',
  desc: `Digital lectern prices in the UK: ${gbp(c.base)} ex VAT for our standard build, ${gbp(c.hire)} a day to hire, and the price of every option.`,
  h1: 'How much does a digital lectern cost?',
  lead: `Our standard digital lectern is ${gbp(c.base)} ex VAT. Hiring one starts at ${gbp(c.hire)} a day plus delivery. Here is every option and its price.`,
  cta: 'buy',
  body: `${priceTable}
<p>All prices are ex VAT. Delivery and installation are quoted for your location.</p>
<h2>Example builds</h2>
<ul class="builds"><li><span>Standard lectern<small>Screen, cabinet, connection panel</small></span><b>${gbp(c.base)}</b></li>
<li><span>Conference build<small>Add a comfort monitor and microphone inputs</small></span><b>${gbp(c.base + 300 + 125)}</b></li>
<li><span>Touring build<small>Add a touch monitor, microphone inputs, two goosenecks and a flight case</small></span><b>${gbp(c.base + 450 + 125 + 495 + 995)}</b></li></ul>
<h2>What moves the price</h2>
<p>The speaker's screen, microphones and case make the biggest difference. A flight case is worth it if the lectern travels every week. If it stays in one building, a padded case costs less and is easier to store.</p>
<h2>When buying beats hiring</h2>
<p>${c.paysBack} days' hire costs ${gbp(c.hire * c.paysBack)} before delivery, ${c.hire * c.paysBack > c.base ? 'which is more than' : 'the same as'} the standard lectern. For one event a year, hire. For regular events, buy.</p>`,
  faq: [['Why are some options priced on request?', "Brushed steel, laptop shelves, CAT6 converters and media players depend on the rest of your specification, so we price them with your order."],
    ['Is there a deposit?', 'We set out payment terms with your quote. Nothing is charged when you send an order.']]
},
{
  slug: 'lecterns-for-av-companies', nav: 'For AV companies', type: 'article',
  title: 'Digital lecterns for AV and event hire companies',
  desc: 'Digital lecterns for AV hire stock: HDMI, powerCON and XLR on one panel, flight case option, custom branding and UK-wide delivery.',
  h1: 'Digital lecterns for AV companies',
  lead: 'Add a digital lectern to your hire stock, or hire ours for a single job. Built by people who work on shows, with the connectors your crew already carries.',
  cta: 'buy', photo: ['lectern-rear-panel.webp', 720, 540, 'Connection panel with HDMI, powerCON and XLR'],
  body: `<h2>Made for quick changeovers</h2>
<ul><li><b>One panel.</b> HDMI and powerCON as standard, XLR when you add microphone inputs.</li><li><b>One network cable for long runs.</b> Optional Kramer CAT6 converters carry video from the control position.</li><li><b>Separate feeds.</b> Add a comfort monitor and send branding to the front and slides to the speaker.</li><li><b>Ready for the van.</b> Choose a padded case or a full flight case.</li></ul>
<h2>When it pays for itself</h2>
<p>The standard lectern is ${gbp(c.base)} ex VAT. At our own hire rate of ${gbp(c.hire)} a day, that's ${c.paysBack} days out. Your own rate and costs will differ, but that's the scale of it.</p>
<h2>Your brand or your client's</h2>
<p>The front screen takes any artwork you send it, so each client sees their own branding. Custom branding on the cabinet is £399 if you want your company name on it.</p>
<h2>More than one?</h2>
<p>Put the quantity on the order form. We quote pairs and larger orders together.</p>`,
  faq: [['Do you sell to other AV companies?', 'Yes. AV and event companies are who this site is for.'],
    ['What connectors does it use?', 'HDMI for video and powerCON for power. Built-in microphone inputs add XLR.'],
    ['Can we specify our own build?', 'Yes. Tell us what you need in the notes and we will quote for it.']]
},
{
  slug: 'comfort-monitors', type: 'article', spin: true,
  title: 'Custom comfort monitors: screens built into stage wedges',
  desc: 'We turn old stage monitors into comfort monitors, with a fitted screen and SDI, HDMI and USB inputs. Custom built in the UK for AV companies and venues.',
  h1: 'Custom comfort monitors',
  lead: 'We take an old stage monitor, remove the grille and fit a screen in its place. You get a comfort monitor that looks like it belongs on stage, with SDI, HDMI and USB inputs and a TRUE1 power connector.',
  cta: 'custom', enquire: 'Comfort monitors', ask: "I'd like to ask about a comfort monitor. We have these monitors: ", photo: ['comfort-monitor.webp', 1920, 1080, 'Design for a wedge comfort monitor showing slides, notes and a countdown'],
  body: `<h2>Turn it round</h2>
<div class="spin" data-frames="36" data-src="${asset('spin/00.webp')}"><div class="turn"><img src="${asset('spin/00.webp')}" width="960" height="720" draggable="false" alt="Wedge comfort monitor with a flat screen between curved black sides, and TRUE1 power, SDI, HDMI and USB sockets on the back"></div>
<label>Drag the picture or use the slider<input type="range" min="0" max="35" value="0"></label></div>
<p class="note">This is a computer-generated design, not a photo. The finished monitor depends on the cabinet we start with.</p>
<h2>What the speaker sees</h2>
<p>Whatever you send it: the current slide, the next one, notes, a countdown or a camera feed. It sits on the floor at the front of the stage, so they can glance down instead of turning round.</p>
<h2>Inputs and power</h2>
<ul><li><b>powerCON TRUE1</b> locking mains power</li><li><b>SDI</b> for long cable runs and broadcast kit</li><li><b>HDMI</b> for laptops and switchers</li><li><b>USB</b>: tell us what you want to plug in and we'll specify it to suit</li></ul>
<figure class="wide"><img src="${asset('comfort-monitor-inputs.webp')}" width="900" height="580" loading="lazy" alt="Back of the comfort monitor design, with sockets labelled TRUE1, SDI, HDMI and USB"><figcaption>The input panel on our design</figcaption></figure>
<h2>Have some old monitors?</h2>
<p>Tell us the make and model, how many you have and what you'd plug into them. We'll check what size of screen fits and send you a price. If you're converting several, we can quote for them as a matching set.</p>`,
  faq: [['How much does a comfort monitor cost?', 'It depends on the cabinet, the screen size and the inputs. We price each one from your description before any work starts.'],
    ['Will it still work as a speaker?', 'No. The screen takes the place of the grille and the speaker behind it.'],
    ['Which monitors can you convert?', 'Tell us the make and model. We need to check that a screen fits the front and that there is enough depth behind it.']]
},
{
  slug: 'custom-digital-builds', nav: 'Custom builds', type: 'article',
  title: 'Custom digital builds: comfort monitors and screen boxes',
  desc: 'Comfort monitors, screens in cabinets and custom digital boxes for AV companies, venues and events. Tell us what you need and we will price it.',
  h1: 'Custom digital builds',
  lead: "If it needs a screen, a cabinet and tidy connections, we can look at building it. Tell us the job it has to do and we'll tell you whether we can make it, and for how much.",
  cta: 'custom', enquire: 'Custom builds', ask: "I'd like to ask about a custom build. It's for ", photo: ['comfort-monitor.webp', 1920, 1080, 'Design for a wedge-shaped comfort monitor showing slides, notes and a countdown'],
  body: `<h2>Comfort monitors</h2>
<p>We fit a screen into an old stage monitor, with SDI, HDMI and USB inputs and TRUE1 power on the back. <a href="${u('comfort-monitors')}">See the comfort monitor and turn it round</a>.</p>
<h2>Things we can price for you</h2>
<ul><li><b>Comfort monitors.</b> A screen fitted into an old stage monitor, for the speaker or performer.</li><li><b>Screens in cabinets.</b> A display built into a plinth, counter or stand for branding or information.</li><li><b>Connection and control boxes.</b> Your video, audio and power connectors on one tidy panel.</li><li><b>Changes to a lectern.</b> A different finish, layout or set of connections from our standard build.</li></ul>
<h2>What we need to know</h2>
<ul><li>What it's for and where it will be used</li><li>Rough size, and the screen size if you know it</li><li>What plugs into it</li><li>Whether it stays put or travels</li><li>Any date you're working to</li></ul>
<p>A rough sketch is fine. Describe it on the form and we'll ask for pictures when we reply, or send them on WhatsApp.</p>
<h2>Custom work we've done</h2>
<p>The <a href="${u('brangwyn-hall-lecterns')}">Brangwyn Hall lecterns</a> were built to the hall's own list: two screens in each, microphone wiring, branded cases and custom wheel boards. When they needed somewhere for a laptop, we added a shelf.</p>`,
  faq: [['How much does a custom build cost?', 'It depends on the size, the screen and the connections. We price each one from your description before any work starts.'],
    ['Can I order just one?', 'Yes. Send us the details and we will quote for a single unit or several.']]
},
{
  slug: 'lecterns-for-venues', type: 'article',
  title: 'Digital lecterns for conference venues, hotels and universities',
  desc: 'Digital lecterns for conference centres, hotels, universities, council chambers and places of worship. Built to order in the UK, delivered and installed.',
  h1: 'Digital lecterns for venues',
  lead: 'One lectern that carries your branding on a normal day and your client\'s on the day of their event.',
  cta: 'buy', photo: ['lectern-top-monitor.webp', 738, 922, 'Lectern with built-in comfort monitor and pull-out laptop shelf'],
  body: `<h2>Conference centres and hotels</h2><p>Offer the front screen to clients as part of a room package. Add a comfort monitor so visiting speakers can see their slides without turning round.</p>
<h2>Universities and schools</h2><p>Switch between department branding, graduation artwork and guest speaker names. A pull-out shelf keeps the speaker's own laptop out of sight.</p>
<h2>Councils and civic halls</h2><p>Show the crest for meetings and the hirer's branding for events. The <a href="${u('brangwyn-hall-lecterns')}">Brangwyn Hall in Swansea</a> has a matching pair.</p>
<h2>Places of worship</h2><p>Show service details, readings or a simple image, and change them week to week.</p>
<h2>Connecting it to your room</h2><p>Tell us what your room already has: where the HDMI or network points are, and how microphones reach the sound system. We'll specify the lectern to match and can install it for you.</p>`,
  faq: [['Can you install it?', 'Yes. We deliver and install across the UK. Installation is quoted with your order.'],
    ['Can staff change the screen themselves?', 'Yes. It works like any other display: send it a picture from a laptop, or add the built-in media player.']]
},
{
  slug: 'digital-lectern-guide', nav: 'Guide', type: 'article',
  title: "Digital lectern buyer's guide",
  desc: 'What a digital lectern is, what to check before you buy, and which options matter. A plain-English guide from a UK maker.',
  h1: "A buyer's guide to digital lecterns",
  lead: "A digital lectern is a speaker's stand with a screen built into the front. The audience sees your branding, and the speaker can have a second screen on top. Here's what to check before you buy.",
  cta: 'buy',
  body: `<h2>Front screen</h2><p>Check that it's bright enough for a lit stage and looks clean on camera. A portrait screen suits logos and speaker names. Ask how you change what's on it, and whether you need a laptop to do that.</p>
<h2>Speaker's screen</h2><p>A comfort monitor sits in the top surface and shows slides, notes or a timer. It should take its own feed, so the audience can see branding while the speaker sees notes. Touch is useful if people present straight from the lectern.</p>
<h2>Microphones</h2><p>A gooseneck microphone suits most speeches. Check that it plugs into your sound system properly, ideally on XLR, and keep a wireless microphone for speakers who walk about.</p>
<h2>Connections</h2><p>Look for one labelled panel for power, video and audio. For long cable runs, ask about sending video over network cable. Long HDMI leads are a common cause of faults.</p>
<h2>Moving and storing it</h2><p>Think about doors, lifts and where it lives between events. A lectern that travels needs a flight case. One that stays put needs a cover and wheels.</p>
<h2>Support</h2><p>Ask who built it and who you call when something stops working. Buying from the maker makes repairs and upgrades simpler.</p>
<h2>Questions to ask any supplier</h2>
<ul><li>Is the price ex VAT, and what does delivery cost?</li><li>What size is the front screen?</li><li>Which connectors are fitted as standard?</li><li>Can the two screens show different things?</li><li>How long is the build time?</li><li>Can a failed screen be replaced?</li></ul>`,
  faq: [['Should I buy or hire?', `Buy if you hold events regularly. Hire for one or two a year. Hire starts at ${gbp(c.hire)} a day and the standard lectern is ${gbp(c.base)} ex VAT.`],
    ['Is a digital lectern the same as an LED lectern?', 'Usually, yes. Sellers use several names for a lectern with a screen in the front.']]
},
{
  slug: 'led-lectern-digital-podium', type: 'article', parent: 'digital-lectern-guide',
  title: 'LED lectern, screen lectern or digital podium: the difference',
  desc: 'LED lectern, screen lectern, digital podium and digital lectern: what each name means and which one to search for.',
  h1: 'LED lectern, screen lectern or digital podium?',
  lead: 'They often mean the same thing: a speaker\'s stand with a screen. But a few sellers use the names for different products, so check what you\'re getting.',
  cta: 'buy',
  body: `<dl class="terms"><div><dt>Digital lectern</dt><dd>A lectern with a screen facing the audience, often with a second screen for the speaker. This is the name we use.</dd></div>
<div><dt>LED lectern</dt><dd>Usually the same product. Sometimes it means a front made of LED wall tiles, which look coarser up close than a display panel. Ours use a display panel.</dd></div>
<div><dt>Screen lectern</dt><dd>Another name for a digital lectern.</dd></div>
<div><dt>Digital podium</dt><dd>Common in America. It can also mean a teaching desk with a computer and touchscreen inside and nothing facing the audience.</dd></div>
<div><dt>Lectern or podium?</dt><dd>Strictly, you stand behind a lectern and on a podium. Plenty of people use both words for the stand.</dd></div></dl>
<h2>One question settles it</h2><p>Ask the seller: "Is there a screen facing the audience, and what kind?" That tells you more than the name does.</p>`,
  faq: [['Which is better on camera, an LED wall or a display panel?', 'For something as small as a lectern, a display panel usually looks sharper because its pixels are much closer together.']]
},
{
  slug: 'brangwyn-hall-lecterns', nav: 'Case study', type: 'article',
  title: 'Case study: two digital lecterns for the Brangwyn Hall, Swansea',
  desc: 'How we built a matching pair of digital lecterns for the Brangwyn Hall in Swansea, with 40-inch front screens and comfort monitors.',
  h1: 'Two digital lecterns for the Brangwyn Hall',
  lead: 'The Brangwyn Hall in Swansea wanted a matching pair: a front screen for branding, a screen for the speaker, built-in microphone connections, and a safe way to move and store them.',
  cta: 'buy', photo: ['digital-lecterns.webp', 1200, 900, 'The two finished lecterns on the Brangwyn Hall stage'],
  body: `<h2>What we built</h2>
<ul><li>Two matching lecterns in a matte black wrap</li><li>A 40-inch front display in each</li><li>A comfort monitor in both, one of them a touchscreen</li><li>Two HDMI inputs on each, so the screens can show different things</li><li>One powerCON lead that powers everything</li><li>XLR microphone inputs wired to two XLR outputs for the sound desk</li><li>A custom wheel board for each</li></ul>
${img('brangwyn-lectern-cases.webp', 1200, 1274, 'Two lecterns in padded Brangwyn-branded cases on wheel boards', 'Padded cases with the hall\'s own branding')}
<h2>The hard part</h2><p>Fitting the comfort monitors brought problems we hadn't expected. We solved them, and both lecterns were finished with their monitors built in.</p>
<h2>After delivery</h2><p>The hall asked for somewhere to put a laptop, so we added a pull-out shelf to the lecterns.</p>
${img('lectern-top-monitor.webp', 738, 922, 'Comfort monitor and pull-out laptop shelf', 'The comfort monitor and the shelf we added later')}
<p>The lecterns were in use for the British Nuclear Medicine Society Autumn Meeting in September 2026, with event branding on the front and slides on the comfort monitor.</p>`,
  faq: []
},
{
  slug: 'about', type: 'plain', title: `About ${c.name}`,
  desc: `${c.name} designs and builds digital lecterns and custom screen products in the UK for AV companies, venues and events.`,
  h1: `About ${c.name}`,
  lead: `${c.name} is the workshop side of HD Events, an AV company based in South Wales that works across the UK. Digital lecterns are our main product, and we take on custom builds too.`,
  cta: 'buy', photo: ['lectern-in-use.webp', 900, 1125, 'Speaker using one of our lecterns'],
  body: `<h2>Why we build lecterns</h2><p>We work on conferences, awards nights and live shows, so we know what a lectern goes through: quick changeovers, tight stages, and a different logo every time. We build ours to cope with that.</p>
<h2>Who we build for</h2><p>AV and events companies, conference venues, hotels, universities, councils and places of worship. Every lectern is built to order in the UK.</p>`,
  faq: []
},
{
  slug: 'contact', nav: 'Contact', type: 'plain', enquire: 'Digital lecterns', title: `Contact ${c.name}`,
  desc: `Contact ${c.name} about buying or hiring a digital lectern. Send an enquiry, WhatsApp, call or email.`,
  h1: 'Contact us', lead: 'Send an enquiry, message us on WhatsApp, or give us a call.', cta: 'ask',
  body: `<dl class="terms"><div><dt>Email</dt><dd><a href="mailto:${c.email}">${c.email}</a></dd></div><div><dt>Phone</dt><dd><a href="tel:${c.phoneLink}">${c.phone}</a></dd></div><div><dt>Order or hire</dt><dd><a href="${u('', 'build')}">Use the order form</a></dd></div></dl>
<h2>Helpful to include</h2><ul><li>Whether you want to buy or hire</li><li>The venue or delivery town</li><li>Any date you're working to</li><li>What the lectern needs to connect to</li></ul>`,
  faq: []
},
{
  slug: 'privacy', type: 'plain', title: 'Privacy notice', desc: `How ${c.name} uses your information.`, h1: 'Privacy notice',
  lead: `${c.name} is run by HD Events, which is the data controller for the information you give us here.`,
  body: `<h2>What we collect</h2><p>When you send an order, hire request or enquiry we keep your name, contact details, company, delivery location and what you asked for, so we can quote, build and deliver. Our lawful basis is taking steps at your request before a contract, and then performing that contract.</p>
<p>A logo you try on the lectern picture stays on your device. Fonts load from Google, which receives your IP address when they do.</p>
<p>If you message us on WhatsApp, we see your number, your WhatsApp name and what you send. WhatsApp handles it under its own privacy policy.</p>
<h2>Cookies</h2><p>${c.analytics ? 'We use Google Analytics to see how the site is used, only if you accept. You can change your choice with the Cookie settings link at the bottom of any page.' : 'This site sets no cookies and has no analytics.'}</p>
<h2>Who we share it with</h2><p>We don't sell your information. Cloudflare hosts this site and our order system, and Google provides our email. We share delivery details with a courier or venue where needed.</p>
<h2>How long we keep it</h2><p>Enquiries and orders that don't go ahead: up to 2 years. Orders, invoices and payment records: 6 years after the end of the financial year, as UK tax law requires.</p>
<h2>Your rights</h2><p>You can ask for a copy of your information, ask us to correct or delete it, or object to how we use it. Email <a href="mailto:${c.email}">${c.email}</a>. You can also complain to the <a href="https://ico.org.uk/make-a-complaint/">Information Commissioner's Office</a>.</p>`,
  faq: []
}];
