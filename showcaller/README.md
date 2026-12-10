# Show Caller

Listens to a show, follows the script, and fires cues on a Behringer **X32 / M32**: unmutes an
offstage mic just before its line, mutes it again after, and recalls the next scene at a scene change.

It runs on the sound laptop, not in the HQ app: the desk takes remote commands over UDP on its
local network (OSC, port 10023), which a web server on the internet cannot reach.

## Run it
Needs Node 22+ and Google Chrome (or Microsoft Edge). No installs. Step-by-step theatre setup on Windows: [SETUP.md](SETUP.md).
On Windows, double-click **Start Show Caller** in this folder.

```
cd showcaller
npm start                     # or: node server.mjs --desk 192.168.1.50 --port 8032
```
Open **http://localhost:8032** in Chrome. Put the desk's IP address in **Script > Desk**
(on the desk: Setup > Network) and press Connect. The top bar shows the desk's name once it answers.

## Writing the script
Paste the script on the Script tab and add cues in square brackets:

```
@OFFSTAGE = CH 12               name a channel (or DCA 2, BUS 5, MG 1 …)
[MUTE OFFSTAGE]                 a cue before the first line fires when listening starts
# ACT 1, SCENE 1                heading (not spoken)
JOHN: Old habits die hard in this house.
[UNMUTE OFFSTAGE]               an unmute fires as soon as the line above starts
VOICE (offstage): Is anybody home?
[MUTE OFFSTAGE]                 a mute (or GO) waits until the line above has finished
JOHN: Nobody was invited. [GO]  a cue mid-line fires after the word before it
```
- Unmutes placed after a line fire as soon as that line is recognised (usually two or three words
  in), so an offstage mic is open a whole line early. Everything else waits for the end of the line.
  A cue like `[GO; UNMUTE 5]` is split: the unmute goes early, the GO at the end. A cue put in the
  middle of a line always fires exactly there. Turn this off in **Script > Unmutes**.
  Early unmutes show with a dashed outline and ⤒ in the script.
- `NAME:` at the start of a line is the speaker; `(…)` is a stage direction. Neither is listened for.
- Cues: `UNMUTE 12`, `MUTE CH 12`, `UNMUTE 3, 4, DCA 2`, `MUTE MAIN`, `GO`, `SCENE 4`, `CUE 7`,
  `SNIPPET 2`, `NOTE Standby LX 5` (shows on screen, sends nothing), `OSC /ch/01/mix/fader 0.75`.
  Separate several with `;` or `,`.
- Mute targets: CH 1–32, AUX 1–8, FX 1–8, BUS 1–16, MTX 1–6, DCA 1–8, MG 1–6 (mute group), MAIN, MONO.
- `[GO]` recalls the next scene (or the next cue in the desk's show cue list, if you choose Cues).
  Set which number the first GO recalls; each GO after takes the next number, so a GO always
  recalls the same scene even if you restart mid-show. `[SCENE 5]` resets the count: the next GO is 6.
- Mistakes are listed in red under the script with their line number.

## Running a show
- **Rehearsal** mode (the default) follows and logs everything but sends nothing. **Live** sends.
- The highlighted words are where Show Caller thinks the actors are. Click any word to move the
  place there (nothing fires). <kbd>↓</kbd>/<kbd>↑</kbd> move a line.
- <kbd>Space</kbd> fires the next cue by hand; clicking a cue in the script fires that cue.
  <kbd>Esc</kbd> holds automatic cues (it keeps following, you fire by hand). <kbd>L</kbd> listens.
- If the actors skip a big chunk, the skipped cues are marked **missed** rather than all firing at once.
- Quick mutes: every named channel (`@NAME = …`) gets Mute and Unmute buttons.
- Type into "Type a line" to test without a microphone.

## Getting good results
- Give the laptop a clean feed of the radio mics (a matrix or aux send into a USB audio interface,
  set as the computer's default input) rather than a mic in the booth.
- Chrome's speech recognition uses Google's servers, so the laptop needs internet. If it drops,
  Show Caller keeps retrying; carry on with <kbd>Space</kbd>.
- Recalling a scene can change mutes too, unless those channels are recall-safe on the desk.
- Keep a hand on the desk. Show Caller is an assistant, not a replacement for the operator.

## How it works
| File | What it does |
|---|---|
| `server.mjs` | Local web server (localhost only, refuses other websites) and the UDP link to the desk |
| `osc.mjs` | Packs and reads OSC messages |
| `public/x32.js` | Cue actions to X32 OSC addresses (`/ch/12/mix/on`, `/-action/goscene` …) |
| `public/script.js` | Reads the script: speakers, directions, cues, named channels, GO numbering |
| `public/follower.js` | Lines up the words heard with the script, allowing for missed, extra and misheard words; only moves forward, and needs stronger evidence for bigger jumps |
| `public/app.js` | The page: listening (Chrome speech recognition), display, firing, log |

Tests: `npm test` (script reading, following with noisy speech, OSC, and the server against a pretend X32).
