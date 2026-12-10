// Behringer X32 / M32 remote commands (OSC over UDP, port 10023). Shared by the server, which sends
// them, and the page, which shows what will be sent. Addresses follow the X32 OSC protocol.

export const DESK_PORT = 10023;

// Things that can be muted, with how many the desk has and how their OSC address is written.
export const TARGETS = {
  CH: {label: 'Channel', max: 32, path: (n) => `/ch/${pad(n)}/mix/on`},
  AUX: {label: 'Aux in', max: 8, path: (n) => `/auxin/${pad(n)}/mix/on`},
  FX: {label: 'FX return', max: 8, path: (n) => `/fxrtn/${pad(n)}/mix/on`},
  BUS: {label: 'Mix bus', max: 16, path: (n) => `/bus/${pad(n)}/mix/on`},
  MTX: {label: 'Matrix', max: 6, path: (n) => `/mtx/${pad(n)}/mix/on`},
  DCA: {label: 'DCA', max: 8, path: (n) => `/dca/${n}/on`},
  MG: {label: 'Mute group', max: 6, path: (n) => `/config/mute/${n}`},
  MAIN: {label: 'Main LR', max: 0, path: () => '/main/st/mix/on'},
  MONO: {label: 'Mono / centre', max: 0, path: () => '/main/m/mix/on'},
};

// Desk recall commands: scenes 0-99, cues 0-499 (position in the show's cue list), snippets 0-99.
export const RECALLS = {
  SCENE: {label: 'Scene', min: 0, max: 99, path: '/-action/goscene'},
  CUE: {label: 'Cue', min: 0, max: 499, path: '/-action/gocue'},
  SNIPPET: {label: 'Snippet', min: 0, max: 99, path: '/-action/gosnippet'},
};

const pad = (n) => String(n).padStart(2, '0');

// Checks an action and returns the OSC message for it, or throws with a reason a person can act on.
// Actions: {type:'mute', target:'CH', n:12, mute:true} | {type:'recall', what:'SCENE', n:3}
//        | {type:'osc', address:'/ch/01/mix/fader', args:[{type:'f', value:0.75}]} | {type:'note'} (sends nothing)
export function oscFor(action) {
  if (!action || typeof action !== 'object') throw new Error('No action given');
  if (action.type === 'mute') {
    const t = TARGETS[action.target];
    if (!t) throw new Error(`Unknown mute target "${action.target}"`);
    if (t.max) checkNumber(action.n, 1, t.max, t.label);
    const mute = !!action.mute;
    // Channels, buses, DCAs and mains are "on" when unmuted (1) and off when muted (0).
    // Mute groups are the other way round: 1 engages the group (mutes its members).
    const value = action.target === 'MG' ? (mute ? 1 : 0) : (mute ? 0 : 1);
    return {address: t.path(action.n), args: [{type: 'i', value}]};
  }
  if (action.type === 'recall') {
    const r = RECALLS[action.what];
    if (!r) throw new Error(`Unknown recall "${action.what}"`);
    checkNumber(action.n, r.min, r.max, r.label);
    return {address: r.path, args: [{type: 'i', value: action.n}]};
  }
  if (action.type === 'osc') {
    if (typeof action.address !== 'string' || !/^\/[\x21-\x7e]+$/.test(action.address)) throw new Error('An OSC address starts with / and has no spaces');
    const args = (action.args || []).map((a) => {
      if (a.type === 'i' && Number.isInteger(a.value)) return a;
      if (a.type === 'f' && Number.isFinite(a.value)) return a;
      if (a.type === 's' && typeof a.value === 'string') return a;
      throw new Error('OSC values must be whole numbers, decimals or text');
    });
    return {address: action.address, args};
  }
  if (action.type === 'note') return null;
  throw new Error(`Unknown action type "${action.type}"`);
}

function checkNumber(n, min, max, label) {
  if (!Number.isInteger(n) || n < min || n > max) throw new Error(`${label} must be ${min} to ${max}`);
}

// One line describing an action, e.g. "Unmute Channel 12 (OFFSTAGE)".
export function describe(action) {
  if (action.type === 'mute') {
    const t = TARGETS[action.target];
    const what = t ? (t.max ? `${t.label} ${action.n}` : t.label) : action.target;
    const verb = action.target === 'MG' ? (action.mute ? 'Engage' : 'Release') : (action.mute ? 'Mute' : 'Unmute');
    return `${verb} ${what}${action.alias ? ` (${action.alias})` : ''}`;
  }
  if (action.type === 'recall') return `${action.go ? 'GO: ' : ''}Recall ${RECALLS[action.what]?.label || action.what} ${action.n}`;
  if (action.type === 'osc') return `OSC ${action.address} ${(action.args || []).map((a) => a.value).join(' ')}`.trim();
  if (action.type === 'note') return `Note: ${action.text}`;
  return 'Unknown action';
}

// Text form of an OSC message for the log, e.g. "/ch/12/mix/on 1".
export const oscText = (m) => (m ? `${m.address} ${m.args.map((a) => (a.type === 's' ? JSON.stringify(a.value) : a.value)).join(' ')}`.trim() : '(nothing sent)');
