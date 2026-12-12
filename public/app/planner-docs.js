// Event planner: full starting text for every safety document.
// Each document is complete HD Events wording (taken from the HD Events health and safety
// policy, risk assessments and method statements, December 2026) with only the EVENT DETAILS
// left to fill in. The event name, dates, venue, capacity and approver are filled in from the
// plan when the document is first opened; everything stays editable until it is approved.
// Freelance crew are referred to by role, never by name.
// This is a planning aid, not legal advice: a competent person must review each document.

const DOC_RISK_KEY =
  "Risk rating: likelihood (1 low to 3 high) x severity (1 minor to 3 major). 1-2 Low, 3-4 Medium, 6-9 High. 'After' is the rating with the controls in place.\n" +
  "Who might be harmed: C = HD Events crew and freelancers, V = venue staff and other contractors, P = public, performers and clients.";

const DOC_SIGN = "\n\nSIGN-OFF\nPrepared by:\nApproved by:\nDate:\nReview: before the next event, after any incident, or if the event changes.\n";

const DOC_JOB_EXTRAS =
  "\nJOB-SPECIFIC HAZARDS (add anything particular to this site or event)\nHazard | Who | Controls | After\n- \n- \n- \n";

// Extra event-detail questions per document, added under the common EVENT DETAILS block.
const DOC_DETAIL_EXTRAS = {
  ra: [],
  fra: ["Fire safety lead on site:", "Fire alarm system (venue / none / temporary):", "Number of fire points:"],
  ms: ["Task(s) covered:", "Crew numbers (by role):", "Equipment summary:", "Power supply (venue sockets / own distribution / generator by others):", "Access and parking for unloading:"],
  hs: ["Event type and programme:", "Audience profile (age, alcohol, families):", "Licence / TEN reference and conditions:", "Safety Advisory Group (SAG) involved: yes / no"],
  evac: ["Event control location:", "Radio channel(s) and call signs:", "Code words:", "Assembly point(s):", "Emergency vehicle rendezvous point (RVP):"],
  medical: ["Hours open to the public:", "Audience profile (age, alcohol, activities):", "Medical provider (name, CQC registration if applicable):", "Treatment area location:"],
  crowd: ["Usable area (m2):", "Number and width of exits:", "Number of stewards / security (SIA):", "Search policy:"],
  traffic: ["Site access points:", "Parking areas (public / crew / traders / accessible):", "Road closures and highway authority reference:"],
  noise: ["Hours of amplified sound:", "Curfew:", "Agreed off-site limit (dB LAeq 15 min) and monitoring points:", "Agreed mix-position limit:", "Nearest noise-sensitive neighbours:"],
  bar: ["Bar operator:", "Personal licence holder / DPS:", "Premises licence or TEN reference:", "Licensable hours:"],
  other: [],
};

const DOC_BODIES = {
  // ---------------------------------------------------------------- risk assessment (event)
  ra: `EVENT RISK ASSESSMENT
Management of Health and Safety at Work Regulations 1999, regulation 3.

${DOC_RISK_KEY}

HAZARD | WHO | CONTROLS | AFTER
1. Manual handling of heavy cases, speakers, screens and staging | C | Trolleys, wheels and ramps; two-person lifts for heavy items; plan routes; brief on safe lifting; no lifting above shoulder height alone | Low
2. Slips, trips and falls on cables and cases | C, V, P | Route cables away from walkways; cable covers or ramps on crossings; tape down; cases kept in a defined area; routes checked during the event | Low
3. Electric shock or fire from equipment | C, V, P | PAT-tested equipment; visual check before use; RCD protection; no damaged leads; distribution inspected before use; venue circuits not overloaded; liquids kept away | Low
4. Temporary power and generators (supplied by others) | C, V, P | Generator installed and earthed by a competent person; HD Events distribution connected only after the BS 7909 temporary power check; cable routes protected; refuelling by the generator supplier only | Low
5. Falling objects from stands, staging or structures | C, P | Stands used within rated load; outriggers extended; safety pins and bonds fitted; placed away from crowd pressure; barriers or sandbags where needed; structures erected by competent contractors | Low
6. Work at height (ladders, steps, towers, wind-up stands) | C | Avoided where possible; ladders for short light work only; towers by PASMA-trained persons; inspected before use; exclusion zone below | Low
7. Noise exposure | C, P | Show levels agreed with client and venue; hearing protection for crew near speakers; levels monitored; speakers positioned away from audience ears; licence limits followed | Low
8. Fire and blocked escape routes | C, V, P | Exits, routes and extinguishers kept clear; venue fire procedure followed; assembly point known; see fire risk assessment | Low
9. Crowd pressure and overcrowding | P | Capacity set and monitored; barriers at front of stage where needed; stewarding; see crowd management plan | Low
10. Weather: wind, rain, lightning, heat and cold | C, P | Forecast checked; wind limits agreed; stands lowered or ballasted; equipment protected from rain; stop work at height and leave exposed stages when lightning is near; water, shade and breaks | Medium
11. Vehicles moving on site | C, P | Site traffic plan; banksman when reversing; walking pace; no vehicle movements in public areas during open hours unless escorted | Medium
12. Working around the public during build and derig | P | Build and derig before or after public access where possible; working areas cordoned; a crew member in charge of each area | Low
13. Haze, smoke and special effects | C, P | COSHH assessment and safety data sheets followed; fire alarm isolated only by the venue's responsible person; machines away from exits; lasers and pyro only by competent operators | Low
14. Alcohol and anti-social behaviour | C, P | Licensed bar management; security / stewards; refusal policy; welfare point | Low
15. Medical emergency | C, P | First aider at work on site; first aid kit in every vehicle; event medical provision per the medical needs assessment; nearest A&E known | Low
16. Children, lost children and adults at risk | P | HD Events safeguarding policy; backstage and equipment areas closed; DBS-checked crew where required; lost-child point and procedure agreed with the organiser | Low
17. Lone working during deliveries or early set-up | C | Check-in calls with the Proprietor; no high-risk tasks alone | Low
18. Fatigue from long days | C | Planned breaks; tasks rotated; no long drives after late finishes; accommodation arranged where needed | Medium
${DOC_JOB_EXTRAS}${DOC_SIGN}`,

  // ---------------------------------------------------------------- fire risk assessment
  fra: `FIRE RISK ASSESSMENT
Regulatory Reform (Fire Safety) Order 2005.

1. FIRE HAZARDS
Sources of ignition: electrical equipment and distribution, lighting fixtures, generators (supplied by others), catering equipment, smoking, haze and special effects.
Fuel: packaging and cases, staging materials, marquees and drapes, decorations, waste, fuel for generators and cooking gas.
Oxygen: open air or natural ventilation; no oxygen cylinders or oxidisers used unless listed here:

2. PEOPLE AT RISK
Crew, contractors, performers, traders, venue staff and the public, including disabled people, children, people affected by alcohol, and anyone unfamiliar with the site.

3. EVALUATE, REMOVE, REDUCE, PROTECT
- All HD Events electrical equipment PAT tested and checked before use; RCD protection on temporary circuits; loads within supply ratings.
- Lighting fixtures kept clear of drapes and combustible materials.
- Cases, packaging and waste removed from public and escape routes; waste cleared regularly.
- Generators sited by the supplier away from structures and the public, with fuel stored safely; refuelling only by the supplier, with the generator off.
- Marquees, drapes and scenery to be flame retardant (certificates to be collected from suppliers).
- No smoking in structures, backstage or near fuel.
- Haze only with the venue's agreement; detector isolation only by the venue's responsible person.

4. DETECTION AND WARNING
Venue alarm system where present; otherwise warning by radio, PA announcement from the stage (show stop) and stewards.

5. FIREFIGHTING EQUIPMENT AND FIRE POINTS
Fire points (CO2 and water / foam extinguishers, fire blanket at catering) positioned at: stage, front of house, generator, catering and bars. Extinguishers checked and in date. Staff shown where they are at the briefing. Staff use extinguishers only if it is safe to do so.

6. ESCAPE ROUTES, EXITS AND ASSEMBLY POINTS
Exits and routes kept clear, signed and lit; cables never run across exits without flat covers; assembly point(s) as listed in the event details.

7. EMERGENCY PLAN AND TRAINING
See the emergency and evacuation plan. All crew briefed on the fire procedure, exits, fire points and assembly point before work starts; briefings recorded on the toolbox talk form.

8. RECORD, REVIEW, UPDATE
Findings recorded here; reviewed before each event and after any incident.
${DOC_JOB_EXTRAS}${DOC_SIGN}`,

  // ---------------------------------------------------------------- method statement (AV build/show/derig)
  ms: `METHOD STATEMENT: BUILD, SHOW AND DERIG
To be read with the event risk assessment. Crew are listed by role.

PEOPLE AND COMPETENCE
- Proprietor: overall responsibility for health and safety, planning and sign-off.
- Crew chief / lead technician: runs the job safely on the day, gives the briefing, stops work if unsafe.
- Technicians and crew: follow this method statement, the risk assessment and site rules.
- First aider at work on site. Towers erected only by PASMA-trained crew.

EQUIPMENT AND PLANT
Sound, microphones, screens and lighting as per the job kit list; wind-up stands; ladders, steps and towers; trolleys and ramps; HD Events power distribution with RCD protection; vehicles up to 3.5 tonnes and trailer.

SEQUENCE OF WORK
1. Planning: site visit or venue information; power and access confirmed; kit list and job-specific risks added to the risk assessment.
2. Preparation: equipment checked, PAT status confirmed, faulty items removed; vehicle and trailer daily checks; loads secured.
3. Arrival: sign in with the venue or event control; confirm load-in route, exits, first aid and fire points; crew briefing (toolbox talk) recorded.
4. Load in: trolleys and ramps; two-person lifts; cases staged in an agreed area away from exits.
5. Power: visual check of the venue supply or generator connection by others; distribution laid out and inspected; RCD tested; BS 7909 temporary power check sheet completed before energising.
6. Install: stands raised with outriggers out, safety pins and bonds fitted; speakers and screens secured; cables routed, covered or ramped; work at height as per the risk assessment.
7. Line check and sound check: levels agreed with the client; hearing protection available.
8. Show: crew stays with the system; trip hazards and stands checked; faults isolated safely; stop if unsafe.
9. Derig: wait until the area is clear of the public where possible; power off and isolated before disconnecting; lower stands before removing loads; coil cables; reload safely.
10. Handover: site left clean and safe; handover sheet signed by the client or venue; damage or incidents reported.

PPE
Safety footwear, gloves, hi-vis where required (outdoor sites, vehicle areas), hearing protection.

HAZARDS AND CONTROLS
See the event risk assessment.

EMERGENCY ARRANGEMENTS
Stop work, make equipment safe if it can be done without risk, follow the venue or event evacuation procedure, go to the assembly point and report to the crew chief. Call 999 in an emergency. Accidents and near misses reported the same day on the accident and near-miss form.
${DOC_SIGN}`,

  // ---------------------------------------------------------------- event safety management plan
  hs: `EVENT SAFETY MANAGEMENT PLAN

1. EVENT OVERVIEW
See event details above. This plan brings together the risk assessments, fire, medical, crowd, traffic, noise and emergency arrangements for the event.

2. ROLES AND RESPONSIBILITIES
- Event organiser: overall responsibility for the event and this plan.
- Event safety officer / person in charge: day-to-day safety on site, can stop the show.
- HD Events Proprietor: technical production, power and AV safety; approves HD Events safety documents.
- Crew chief / lead technician: technical crew on the day.
- Head steward / security supervisor: crowd management and stewarding.
- Medical provider: first aid and medical cover.
- Bar operator / DPS: licensed bars.

3. SITE PLAN AND LAYOUT
See the site map in the HQ planner. Shows stage, front of house, power, generators, bars, traders, toilets, first aid, exits, assembly points, emergency routes and vehicle routes.

4. CROWD MANAGEMENT
See the crowd management plan. Capacity is set from the usable area and exit widths and monitored throughout.

5. MEDICAL AND FIRST AID
See the medical needs assessment. First aider at work on the HD Events crew; event medical provider as listed.

6. FIRE SAFETY
See the fire risk assessment. Fire points at stage, front of house, generator, catering and bars.

7. EMERGENCY AND EVACUATION
See the emergency and evacuation plan, including show stop procedure and severe weather actions.

8. COMMUNICATIONS
Radios for key staff on the agreed channels; event control location; PA from stage for announcements; mobile numbers of key staff shared at the briefing.

9. WELFARE AND ACCESSIBILITY
Toilets (including accessible), free drinking water, shade and shelter, accessible viewing area and routes, lost child / vulnerable person point, welfare for crew (breaks, food, water).

10. BUILD AND DERIG SAFETY
See the method statements. Build and derig areas are closed to the public; contractors provide their own risk assessments, method statements and insurance.

11. WEATHER PLAN
Forecast checked daily. Wind limits for stage, screens and stands agreed with suppliers; lightning, heavy rain and heat actions as per the emergency plan.

12. LICENSING CONDITIONS
List the licence or TEN conditions and how each is met:
-
-

13. SAFEGUARDING
HD Events safeguarding policy applies. Backstage and equipment areas closed to children; DBS-checked crew where required; lost children procedure agreed with stewards.

14. INCIDENT REPORTING
All accidents, near misses and incidents recorded and reported to the event safety officer; RIDDOR-reportable incidents reported to the HSE.
${DOC_SIGN}`,

  // ---------------------------------------------------------------- emergency and evacuation
  evac: `EMERGENCY AND EVACUATION PLAN

1. RAISING THE ALARM
Anyone discovering an emergency reports it by radio or in person to event control / the event safety officer, giving the location and what has happened. The event safety officer decides on any show stop or evacuation. Code words are used on radios so the public are not alarmed.

2. SHOW STOP PROCEDURE
On instruction from the event safety officer, the HD Events technician stops the show, brings up house or work lights if under HD Events control, and the agreed announcement is made from the stage.
Suggested script: "Ladies and gentlemen, we need to pause the show for a short time. Please stay where you are and follow the instructions of the stewards."

3. PARTIAL AND FULL EVACUATION
Routes as shown on the site plan. Stewards direct the public to the nearest safe exit. Announcements are calm and clear and repeated.
Evacuation announcement: "Ladies and gentlemen, please leave the site calmly by the nearest exit, following the stewards. Do not stop to collect belongings."

4. EXITS
Number, width and stewarding of each exit (list):
-
-

5. ASSEMBLY POINTS
As listed in the event details. Crew chief accounts for all HD Events crew and reports to the event safety officer.

6. EMERGENCY VEHICLE ACCESS
Emergency routes kept clear at all times. Rendezvous point (RVP) as listed in the event details; a steward meets the emergency services there.

7. PEOPLE NEEDING ASSISTANCE
Stewards assist disabled visitors from accessible viewing areas; refuge points (if any) listed here:

8. LOST CHILDREN AND VULNERABLE PEOPLE
Children found during an evacuation are kept with a steward at the assembly point and reported to event control. HD Events safeguarding policy applies.

9. LIAISON WITH POLICE, FIRE AND AMBULANCE
The event safety officer is the point of contact and hands over control on arrival. Call 999 in any emergency.

10. COMMUNICATIONS
Radio channels and call signs as listed in the event details. Mobile numbers of key staff shared at the briefing.

11. SEVERE WEATHER
Wind: lower stands and screens and secure loose items when gusts approach the equipment limits (limit: ___ mph). Stop the show if the stage or screen supplier's limit is reached.
Lightning: stop work at height and leave exposed stages and metal structures when lightning is within ___ miles.
Heavy rain on electrical equipment: cover or switch off affected equipment.
Shelter in place / lockdown (external threat): follow police advice; move people into buildings or away from the threat.

12. HD EVENTS CREW
Crew make equipment safe only if it can be done without risk, then leave by the nearest exit to the assembly point. No one re-enters until told it is safe.

13. RE-ENTRY AND RECOVERY
Only on the decision of the event safety officer and emergency services. Incident recorded and reviewed.
${DOC_SIGN}`,

  // ---------------------------------------------------------------- medical needs assessment
  medical: `MEDICAL AND FIRST AID NEEDS ASSESSMENT
Health and Safety (First-Aid) Regulations 1981 for staff; the Purple Guide's medical chapter for the public.

1. EVENT TYPE AND RISK FACTORS
Consider: capacity, audience age, alcohol, standing or seated, duration, weather, activities (dancing, sport, camping), distance from hospital. Risk factors for this event:
-
-

2. NEAREST A&E
Hospital:
Distance and journey time:

3. PROVISION
Staff: first aider at work on the HD Events crew; first aid kit carried in each HD Events vehicle.
Public: first aiders ___  paramedics ___  doctors ___  ambulances ___ (set from the Purple Guide medical resource calculator and the risk factors above).

4. TREATMENT AREA
Location, signage, access for ambulances, shelter, lighting and power.

5. MEDICAL PROVIDER
As listed in the event details. Provider supplies their own risk assessment, staff qualifications and insurance.

6. COMMUNICATIONS
Medical team on the event control radio channel; call sign:

7. RECORDS
Patient report forms kept by the medical provider; summary of treatments given to the organiser after the event. Staff injuries also recorded on the HD Events accident and near-miss form.

8. LIAISON WITH THE AMBULANCE SERVICE
Welsh Ambulance Service (or the local service) informed of the event, dates and capacity at least 28 days before. Contact made by:

9. WELFARE, DRUGS AND ALCOHOL
Free drinking water, welfare point, shade and shelter. Bar refusal policy. Welfare support for anyone affected by alcohol or drugs.
${DOC_SIGN}`,

  // ---------------------------------------------------------------- crowd management
  crowd: `CROWD MANAGEMENT PLAN
Based on the Purple Guide and Green Guide principles.

1. CAPACITY CALCULATION
Usable area (m2) / density (people per m2, usually 2 for standing) = area capacity: ___
Exit capacity: total exit width (m) x flow rate (people per metre per minute) x evacuation time (minutes) = ___
Safe capacity is the lower of the two: ___

2. INGRESS
Gates and opening times; queue lanes and barriers; ticket checks; search policy; accessible entrance.

3. CIRCULATION AND PINCH POINTS
Pinch points identified on the site plan (bars, toilets, stage front, exits) and how they are managed:
-
-

4. FRONT OF STAGE
Barrier type and pit crew where needed; speakers and stands placed away from crowd pressure; front-of-house position barriered.

5. EGRESS
Routes, timings, lighting, transport and taxis; staggered finish if needed.

6. STEWARDING
Numbers, positions and briefings; SIA-licensed security where required; head steward on the event control channel.

7. MONITORING
Crowd density and behaviour watched from front of house, stage and event control; counts at gates.

8. TRIGGERS AND ACTIONS
Slow or stop entry; close areas; announcements; show stop (see emergency plan). Who decides: event safety officer.

9. COMMUNICATIONS AND PA MESSAGES
Pre-agreed messages for crowd movement, show stop and evacuation, made from the stage through the HD Events PA.
${DOC_SIGN}`,

  // ---------------------------------------------------------------- traffic
  traffic: `TRAFFIC MANAGEMENT PLAN

1. SITE ACCESS
Access points and routes as listed in the event details and shown on the site plan.

2. SEPARATING VEHICLES AND PEOPLE
Vehicles kept out of public areas during open hours unless escorted; separate pedestrian routes; barriers where routes meet.

3. BUILD AND DERIG VEHICLE MOVEMENTS
Delivery schedule agreed; banksman for reversing; site speed limit 5 mph; hazard lights on; vehicles up to 3.5 tonnes checked daily; trailers coupled and checked.

4. PARKING
Public, crew, traders and accessible parking as listed. HD Events vehicles parked so they do not block emergency routes.

5. ROAD CLOSURES AND SIGNAGE
Closures approved by the highway authority; signing to Chapter 8 by a qualified contractor.

6. EMERGENCY VEHICLE ROUTES
Kept clear at all times; checked before doors and during the event; rendezvous point as in the emergency plan.

7. PUBLIC TRANSPORT, TAXIS AND DROP-OFF
Drop-off and taxi rank locations; information given to ticket holders before the event.
${DOC_SIGN}`,

  // ---------------------------------------------------------------- noise
  noise: `NOISE MANAGEMENT PLAN
Environmental Protection Act 1990; Control of Noise at Work Regulations 2005.

1. AGREED LIMITS
Off-site and mix-position limits as listed in the event details, agreed with the council's environmental health team.

2. MONITORING
Sound level meter at the mix position throughout; off-site checks at the agreed points every ___ minutes during amplified sound; readings logged with time and location. Who monitors: HD Events sound engineer (mix position) and ___ (off-site).

3. SPEAKER SYSTEM DESIGN
Speakers aimed at the audience and away from neighbours; delay speakers used instead of more level at the front; subwoofers arranged to reduce spill where possible; levels set at sound check.

4. CURFEW
Amplified sound ends at the curfew listed. The HD Events engineer turns the system down or off on instruction from the event organiser or council officer.

5. COMPLAINTS
Complaints line number published to neighbours; each complaint logged, checked with a reading and acted on.

6. STAFF HEARING PROTECTION
Crew near high levels given hearing protection and must wear it when levels are high; time near speakers limited.

7. AUDIENCE
Ear plugs available at the welfare point or bar; audience kept back from speakers.
${DOC_SIGN}`,

  // ---------------------------------------------------------------- bar
  bar: `BAR MANAGEMENT PLAN
Licensing Act 2003.

1. LICENSABLE HOURS AND CONDITIONS
As per the licence or TEN listed in the event details. Conditions:
-
-

2. STAFFING AND TRAINING
Personal licence holder on site; bar staff briefed on Challenge 25, refusals and the licence conditions; refusals log kept.

3. PREVENTING DRUNKENNESS
No sales to anyone drunk; no irresponsible promotions; security supports refusals.

4. FREE DRINKING WATER
Available at every bar.

5. DRINKWARE AND GLASS
Polycarbonate or plastic only; glass collection; no glass in the arena.

6. WELFARE AND DRINK SPIKING
Ask for Angela; drink covers available; welfare point; spiking reported to security and police.

7. CASH AND SECURITY
Card payments preferred; cash collected regularly and stored securely.

8. CELLAR, CO2 AND GAS CYLINDERS
Cylinders secured upright, away from heat and the public; connected by trained staff; cellar area restricted.

9. QUEUES
Queue lanes kept away from exits and emergency routes.

10. CLOSING
Last orders announced; bars close at the licensed time; staff stay until the area is clear.
${DOC_SIGN}`,

  other: "",
};

// Variants for checklist items that share a document kind but need different content.
const DOC_VARIANTS = [
  ["ra", /special effects|laser|pyro|haze/i, `SPECIAL EFFECTS RISK ASSESSMENT (HAZE, SMOKE, LASERS, PYRO)
Control of Substances Hazardous to Health Regulations 2002; BS EN 60825 for lasers.

EFFECTS USED AT THIS EVENT
Haze / smoke products (brand and fluid):
Safety data sheets held: yes / no
Lasers (class and operator):
Pyrotechnics / confetti / CO2 (operator):

${DOC_RISK_KEY}

HAZARD | WHO | CONTROLS | AFTER
1. Eye, nose and throat irritation from haze | C, P | Lowest output that gives the effect; machines away from the audience's breathing zone; products used per the safety data sheet | Low
2. Breathing problems for people with asthma | C, P | Organiser warns ticket holders and signs at entrances where needed; output reduced | Low
3. Setting off fire alarms | C, V, P | Use agreed with the venue in advance; detector isolation only by the venue's responsible person, never by HD Events crew; restored after use | Low
4. Slippery floors from leaking or condensing fluid | C, P | Machines on drip trays, away from walkways and exits; spills cleaned at once | Low
5. Burns from hot machines | C | Allow to cool before handling; machines out of public reach | Low
6. Laser eye injury | C, P | Lasers only by a competent operator with a laser safety officer; no audience scanning above safe exposure limits | Low
7. Pyrotechnics and CO2 | C, P | Only by a licensed, competent operator with their own risk assessment and insurance; safety distances and exclusion zones | Low

FIRST AID
Move to fresh air; rinse eyes with water; seek medical help if symptoms continue.
${DOC_JOB_EXTRAS}${DOC_SIGN}`],
  ["ms", /rigging/i, `METHOD STATEMENT: RIGGING AND WIND-UP STANDS
HD Events does not rig from truss or use chain hoists. Anything flown from a structure is done by a specialist rigging contractor with their own method statement.

PEOPLE AND COMPETENCE
Crew chief supervises; stands raised only by trained crew; towers erected by PASMA-trained crew.

EQUIPMENT
Wind-up and crank stands (thoroughly examined within the last 12 months, recorded on the equipment inspection register); safety bonds; spigots and adaptors; sandbags or ballast; ladders, steps and towers.

SEQUENCE OF WORK
1. Check the stand: winch, cable, locking pins and outriggers; any defect means it is taken out of use.
2. Place on firm, level ground away from crowd pressure and exits; outriggers fully extended; base plates or boards on soft ground.
3. Fit the load at ground level, centred, within the rated load; safety bond fitted.
4. Raise to working height with an exclusion zone below; fit safety pins at height.
5. Outdoors: ballast with sandbags; lower the stand when wind reaches the limit (limit: ___ mph).
6. Derig: clear the area, remove pins, lower fully before removing the load.

WORK AT HEIGHT
Avoided where possible. Ladders and steps for short light work only, three points of contact, footed where needed. Towers inspected before use, wheels locked, guard rails fitted.

PPE
Safety footwear, gloves, hard hats in the exclusion zone during raising and lowering.

EMERGENCY ARRANGEMENTS
Stop work, lower loads if safe, clear the area and report to the crew chief. Call 999 in an emergency.
${DOC_SIGN}`],
  ["ms", /staging|structure/i, `METHOD STATEMENT: STAGING AND TEMPORARY STRUCTURES
Staging, marquees and structures are supplied and erected by specialist contractors. This statement sets out how HD Events works with them.

1. Contractor provides: risk assessment, method statement, insurance, design or load calculations, wind limits and a completion / handover certificate for each structure.
2. HD Events does not load a stage roof, truss or structure beyond the contractor's stated limits, and confirms point loads in writing before any equipment is fixed.
3. Structures signed off by the contractor before HD Events starts installing.
4. Wind monitoring during the event; the contractor's wind action plan followed (stop the show, clear the stage, lower side panels).
5. Build and derig areas closed to the public; vehicle movements as per the traffic management plan.
6. HD Events crew follow the build, show and derig method statement.

STRUCTURES AT THIS EVENT
Structure | Contractor | Wind limit | Certificate received
-
-
${DOC_SIGN}`],
];

function docEventDetails(kind, p) {
  const date = (d) => (d ? fmtDay(d, { day: "numeric", month: "long", year: "numeric" }) : "");
  const dates = p?.eventDate ? date(p.eventDate) + (p.endDate && p.endDate !== p.eventDate ? " to " + date(p.endDate) : "") : "";
  const lines = [
    "Event: " + (p?.title || ""),
    "Date(s): " + dates,
    "Venue / site: " + (p?.venue || ""),
    "Expected capacity: " + (p?.capacity ? String(p.capacity) : ""),
    "Event organiser / client:",
    "Client contact and phone:",
    "HD Events person in charge on site (role):",
    "Venue / site contact and phone:",
    "Event safety officer:",
    "Build / show / derig times:",
    "Nearest A&E:",
    ...(DOC_DETAIL_EXTRAS[kind] || []),
  ];
  return "EVENT DETAILS (fill in for this event)\n" + lines.join("\n") + "\n\n";
}

// Full starting text for a document. With no plan it gives the blank version (used to detect an untouched document).
function docStarter(kind, p, title) {
  const variant = title ? DOC_VARIANTS.find(([k, re]) => k === kind && re.test(title)) : null;
  const body = variant ? variant[2] : DOC_BODIES[kind];
  if (!body) return "";
  const company = (typeof db !== "undefined" && db?.company?.name) || "HD Events";
  return company + "\n" + docEventDetails(kind, p) + body;
}

if (typeof window !== "undefined") Object.assign(window, { docStarter, DOC_BODIES });
