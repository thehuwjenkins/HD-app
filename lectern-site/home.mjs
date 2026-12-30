// Home page, including the order form.
export default ({c, u, asset, gbp, options, optionGroup, standard, faqSection, homeFaq, closer, spots, enquiry}) => `<section class="hero" id="top">
  <img class="wave" src="${asset('wave.svg')}" alt="" width="1200" height="300">
  <div class="copy">
    <h1>Digital lecterns, built for the stage</h1>
    <p>A full-height screen on the front, a solid black cabinet behind it, and every connection on one panel. Built to order in the UK for AV companies and venues.</p>
    <div class="acts"><a class="btn" href="#build">Build and price yours</a><a class="btn line" href="#hire">Hire one instead</a></div>
    <dl>
      <div><dt>To buy</dt><dd>From ${gbp(c.base)} <small>ex VAT</small></dd></div>
      <div><dt>To hire</dt><dd>From ${gbp(c.hire)} <small>a day + delivery</small></dd></div>
      <div><dt>Delivery</dt><dd>UK-wide</dd></div>
    </dl>
  </div>
  <div class="live" id="live">
    <img src="${asset('hero-blank.webp')}" width="1122" height="1402" fetchpriority="high" alt="Black digital lectern with a full-height front screen and two gooseneck microphones, in a hall lit purple">
    <div class="face" id="face" aria-hidden="true">
      <div class="s-event on"><small>Welcome</small><b>Annual Conference 2027</b><i></i></div>
      <div class="s-speaker"><small>Now speaking</small><b>Dr Maya Patel</b><span>Opening keynote</span></div>
      <div class="s-awards"><small>And the winner is</small><b>Event of the Year</b><span>Annual Awards 2027</span></div>
      <div class="s-sponsor"><b>Thank you to our sponsors</b><u>Your logo</u><u>Your logo</u><u>Your logo</u></div>
    </div>
    <div class="picker" role="group" aria-label="Change what the lectern screen shows">${['Event', 'Speaker', 'Awards', 'Sponsors'].map((t, i) => `<button type="button" aria-pressed="${!i}">${t}</button>`).join('')}</div>
  </div>
</section>

<section class="monitor" id="comfort-monitor">
  <div class="spin" data-frames="36" data-src="${asset('spin/00.webp')}"><div class="turn"><img src="${asset('spin/00.webp')}" width="960" height="720" draggable="false" alt="Wedge comfort monitor with a flat screen between curved black sides, and TRUE1 power, SDI, HDMI and USB sockets on the back"></div>
  <label>Drag to turn it round<input type="range" min="0" max="35" value="0"></label></div>
  <div><h2>Custom comfort monitors</h2><p>We take an old stage monitor and fit a screen where the grille was. The speaker sees slides, notes and the time left without turning round.</p>
  <ul><li>SDI, HDMI and USB inputs</li><li>powerCON TRUE1 power</li><li>Built from your old monitors, or tell us what you need</li></ul>
  <a class="btn dark" href="${u('comfort-monitors')}">More about comfort monitors</a><p class="note">Computer-generated design. The finished monitor depends on the cabinet we start with.</p></div>
</section>

<section class="try pale" id="try">
  <div class="stage" id="stage"><img src="${asset('lectern-blank.webp')}" width="1122" height="1402" alt="Digital lectern showing your text or logo on its screen"><div id="screen" aria-hidden="true"><img id="shownLogo" alt="" hidden><span id="shownText"></span></div></div>
  <div class="copy">
    <h2>See your event on it</h2>
    <p>The lectern is in almost every photo and stream. Type an event name or add a logo to see how it looks on the front screen.</p>
    <label for="tryText">Event or company name</label>
    <input id="tryText" maxlength="60" value="Annual Awards 2027" autocomplete="off">
    <label for="tryLogo">Logo</label>
    <input id="tryLogo" type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml">
    <fieldset class="swatches"><legend>Screen colour</legend>
      <label><input type="radio" name="bg" id="bgNavy" value="#0c1a38" checked><i style="background:#0c1a38"></i>Navy</label>
      <label><input type="radio" name="bg" id="bgPurple" value="#5a1fb0"><i style="background:#5a1fb0"></i>Purple</label>
      <label><input type="radio" name="bg" id="bgCyan" value="#007f88"><i style="background:#007f88"></i>Teal</label>
      <label><input type="radio" name="bg" id="bgWhite" value="#f4f4f2"><i style="background:#f4f4f2"></i>White</label>
    </fieldset>
    <p class="note">Your logo stays on your device. It isn't uploaded. Microphones shown are an option.</p>
  </div>
</section>

<section class="closer" id="closer">
  <div class="head"><h2>Take a closer look</h2><p>Tap a point on the photo, or an item in the list. These are lecterns we built for the Brangwyn Hall, so they include some optional extras.</p></div>
  ${closer.map(spots).join('\n  ')}
</section>

<section class="build" id="build"><span id="hire-form"></span><span id="custom-form"></span>
  <div class="head"><h2>Build and order yours</h2><p>Start with the standard lectern and tick what you need. You don't pay anything now: we confirm the final price, delivery cost and build date before you commit.</p></div>
  <form id="order" novalidate data-base="${c.base}" data-hire="${c.hire}">
    <div class="fields">
      <fieldset class="mode"><legend>What do you need?</legend>
        <label><input type="radio" name="mode" id="modeBuy" value="buy" checked><span><b>Buy</b>Built to order for you</span></label>
        <label><input type="radio" name="mode" id="modeHire" value="hire"><span><b>Hire</b>For a single event</span></label>
        <label><input type="radio" name="mode" id="modeCustom" value="custom"><span><b>Something else</b>A custom build</span></label>
      </fieldset>

      <div id="buyOptions">
        <div class="std"><h3>Standard lectern <span>${gbp(c.base)}</span></h3>
          <ul>${standard.map(x => `<li>${x}</li>`).join('')}</ul></div>
        ${options.map(optionGroup).join('\n        ')}
      </div>
      <p id="hireNote" class="std" hidden>Hire is from ${gbp(c.hire)} per lectern per day, plus delivery. Tell us in the notes if you need microphones or a speaker screen.</p>

      <p id="customNote" class="std" hidden>Comfort monitors, screens in cabinets, control boxes: describe what you need and we'll come back with questions or a price.</p>

      <fieldset class="details"><legend>Your details</legend>
        <p><label for="qty" id="qtyLabel">How many lecterns</label><input id="qty" type="number" inputmode="numeric" min="1" max="50" value="1" required></p>
        <p id="daysWrap" hidden><label for="days">How many days</label><input id="days" type="number" inputmode="numeric" min="1" max="60" value="1"></p>
        <p><label for="name">Your name</label><input id="name" autocomplete="name" maxlength="80" required></p>
        <p><label for="company">Company or venue</label><input id="company" autocomplete="organization" maxlength="120"></p>
        <p><label for="email">Email</label><input id="email" type="email" autocomplete="email" maxlength="254" required></p>
        <p><label for="phone">Phone</label><input id="phone" type="tel" autocomplete="tel" maxlength="30"></p>
        <p><label for="place">Delivery town and postcode</label><input id="place" maxlength="160" required></p>
        <p><label for="date" id="dateLabel">Date needed, if you have one</label><input id="date" type="date"></p>
        <p class="wide"><label for="notes" id="notesLabel">Anything else</label><textarea id="notes" rows="4" maxlength="1500"></textarea></p>
        <p class="trap" aria-hidden="true"><label for="website">Leave this empty</label><input id="website" tabindex="-1" autocomplete="off"></p>
      </fieldset>
    </div>

    <aside aria-label="Your order">
      <h3>Your order</h3>
      <ul id="lines" aria-live="polite"></ul>
      <p class="total"><span>Estimated total</span><strong id="total">${gbp(c.base)}</strong></p>
      <p class="note" id="extra">Ex VAT. Delivery is quoted separately.</p>
      <button class="btn" id="send">Send order</button>
      <p class="note">No payment now. We reply with a fixed price and build date for you to approve. See our <a href="${u('privacy')}">privacy notice</a>.</p>
      <p id="msg" role="status"></p>
    </aside>
  </form>
  <div id="done" tabindex="-1" hidden></div>
</section>

<section class="photos" id="photos">
  <h2>Our lecterns at work</h2>
  <div class="grid">
    <figure><img src="${asset('lectern-steel-awards.webp')}" loading="lazy" width="698" height="872" alt="Brushed steel lectern showing 2026 Player Awards on its front screen"><figcaption>Brushed steel finish, branded for a player awards night</figcaption></figure>
    <figure><img src="${asset('brangwyn-lectern-cases.webp')}" loading="lazy" width="1200" height="1274" alt="Two lecterns in padded branded cases on wheel boards"><figcaption>Padded cases with the venue's own branding</figcaption></figure>
    <figure><img src="${asset('lectern-in-use.webp')}" loading="lazy" width="900" height="1125" alt="Speaker on stage behind a digital lectern"><figcaption>In use at the British Nuclear Medicine Society Autumn Meeting 2026</figcaption></figure>
  </div>
</section>

<section class="case">
  <img src="${asset('digital-lecterns.webp')}" loading="lazy" width="1200" height="900" alt="Two black digital lecterns on the stage at the Brangwyn Hall, Swansea">
  <div class="copy">
    <h2>A matching pair for the Brangwyn Hall</h2>
    <p>The Swansea concert hall commissioned two custom lecterns for branding and speaker content, with a way to move and store them safely between events.</p>
    <ul><li>40-inch front display in each</li><li>Comfort monitor in both, one of them a touchscreen</li><li>Separate HDMI input for each screen</li><li>One powerCON lead powers everything</li><li>XLR microphone inputs wired to two XLR outputs</li><li>Branded padded cases on custom wheel boards</li></ul>
    <p><a href="${u('brangwyn-hall-lecterns')}">Read the full story</a></p>
  </div>
</section>

<section class="more"><div><h2>Need something other than a lectern?</h2><p>We also take on custom digital boxes, built around the screen and connections you need.</p></div><a class="btn" href="${u('custom-digital-builds')}">Custom builds</a></section>

<section class="hire pale" id="hire">
  <div class="copy">
    <h2>Need one for a single job?</h2>
    <p>Hire from ${gbp(c.hire)} a day plus delivery, anywhere in the UK including London. If you need a lectern for ${c.paysBack} days or more a year, buying usually works out cheaper.</p>
    <div class="acts"><a class="btn dark" href="#build" data-hire-link>Request a hire</a><a class="btn darkline" href="${u('digital-lectern-hire')}">How hire works</a></div>
  </div>
</section>

${enquiry()}

${faqSection(homeFaq)}
`;
