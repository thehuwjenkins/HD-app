import test from 'node:test';
import assert from 'node:assert/strict';
import {createSocket} from 'node:dgram';
import {request} from 'node:http';
import {encode, decode} from '../osc.mjs';
import {oscFor, describe} from '../public/x32.js';
import {startServer} from '../server.mjs';

test('OSC messages are packed to 4-byte boundaries and read back', () => {
  const buf = encode('/ch/12/mix/on', [{type: 'i', value: 1}]);
  assert.equal(buf.toString('hex'), Buffer.concat([Buffer.from('/ch/12/mix/on\0\0\0'), Buffer.from(',i\0\0'), Buffer.from([0, 0, 0, 1])]).toString('hex'));
  assert.deepEqual(decode(encode('/info', [{type: 's', value: 'V2.07'}, {type: 's', value: 'osc-server'}, {type: 'f', value: 0.5}])),
    {address: '/info', args: [{type: 's', value: 'V2.07'}, {type: 's', value: 'osc-server'}, {type: 'f', value: 0.5}]});
  assert.deepEqual(decode(encode('/xinfo')), {address: '/xinfo', args: []});
});

test('cue actions become the X32 commands', () => {
  const m = (a) => { const o = oscFor(a); return `${o.address} ${o.args.map((x) => x.value).join(' ')}`; };
  assert.equal(m({type: 'mute', target: 'CH', n: 12, mute: false}), '/ch/12/mix/on 1');
  assert.equal(m({type: 'mute', target: 'CH', n: 3, mute: true}), '/ch/03/mix/on 0');
  assert.equal(m({type: 'mute', target: 'DCA', n: 2, mute: true}), '/dca/2/on 0');
  assert.equal(m({type: 'mute', target: 'MG', n: 1, mute: true}), '/config/mute/1 1');
  assert.equal(m({type: 'mute', target: 'MAIN', mute: false}), '/main/st/mix/on 1');
  assert.equal(m({type: 'mute', target: 'AUX', n: 8, mute: false}), '/auxin/08/mix/on 1');
  assert.equal(m({type: 'recall', what: 'SCENE', n: 4}), '/-action/goscene 4');
  assert.equal(m({type: 'recall', what: 'CUE', n: 12}), '/-action/gocue 12');
  assert.throws(() => oscFor({type: 'mute', target: 'CH', n: 33, mute: true}), /1 to 32/);
  assert.throws(() => oscFor({type: 'osc', address: 'ch/01', args: []}), /starts with/);
  assert.equal(oscFor({type: 'note', text: 'hi'}), null);
  assert.equal(describe({type: 'mute', target: 'CH', n: 12, mute: false, alias: 'OFFSTAGE'}), 'Unmute Channel 12 (OFFSTAGE)');
});

// A pretend X32: answers /info like the real desk and records everything else.
async function fakeDesk() {
  const sock = createSocket('udp4');
  const got = [];
  sock.on('message', (buf, from) => {
    const msg = decode(buf);
    if (msg.address === '/info') sock.send(encode('/info', ['V2.07', 'Village Hall', 'X32', '4.06'].map((value) => ({type: 's', value}))), from.port, from.address);
    else got.push(msg);
  });
  await new Promise((r) => sock.bind(0, '127.0.0.1', r));
  return {port: sock.address().port, got, close: () => sock.close()};
}

test('the server finds the desk and sends it cue commands', async () => {
  const desk = await fakeDesk();
  const app = await startServer({port: 0, deskPort: desk.port, log: () => {}});
  const url = `http://127.0.0.1:${app.port}`;
  const post = (path, body, headers = {}) => fetch(url + path, {method: 'POST', headers: {'content-type': 'application/json', ...headers}, body: JSON.stringify(body)});
  try {
    assert.deepEqual(await (await fetch(url + '/api/desk')).json(), {host: '', connected: false, reason: 'No desk IP address set'});
    const found = await (await post('/api/desk', {host: '127.0.0.1'})).json();
    assert.deepEqual(found, {host: '127.0.0.1', connected: true, name: 'Village Hall', model: 'X32', firmware: '4.06'});

    const r = await post('/api/send', {actions: [{type: 'mute', target: 'CH', n: 12, mute: false}, {type: 'note', text: 'x'}, {type: 'recall', what: 'SCENE', n: 2}]});
    assert.equal(r.status, 200);
    await new Promise((res) => setTimeout(res, 100));
    assert.deepEqual(desk.got, [
      {address: '/ch/12/mix/on', args: [{type: 'i', value: 1}]},
      {address: '/-action/goscene', args: [{type: 'i', value: 2}]},
    ]);

    // A bad action stops the whole batch before anything is sent.
    const bad = await post('/api/send', {actions: [{type: 'mute', target: 'CH', n: 1, mute: true}, {type: 'mute', target: 'CH', n: 99, mute: true}]});
    assert.equal(bad.status, 400);
    await new Promise((res) => setTimeout(res, 50));
    assert.equal(desk.got.length, 2);

    // Other websites cannot drive the desk through this server.
    assert.equal((await post('/api/send', {actions: []}, {origin: 'https://evil.example'})).status, 403);
    assert.equal((await fetch(url + '/api/send', {method: 'POST', headers: {'content-type': 'text/plain'}, body: '{}'})).status, 415);
    // ...nor a page reached through a made-up host name pointing at this computer.
    const status = await new Promise((res, rej) => request({host: '127.0.0.1', port: app.port, path: '/api/desk', headers: {host: 'evil.example'}}, (r) => { r.resume(); res(r.statusCode); }).on('error', rej).end());
    assert.equal(status, 403);

    // The page is served.
    const page = await fetch(url + '/');
    assert.match(await page.text(), /Show Caller/);
    assert.equal((await fetch(url + '/x32.js')).headers.get('content-type'), 'text/javascript; charset=utf-8');
    assert.equal((await fetch(url + '/../server.mjs')).status, 404);
  } finally {
    app.close();
    desk.close();
  }
});

test('a desk that does not answer is reported clearly', async () => {
  const app = await startServer({port: 0, deskPort: 9, log: () => {}});
  try {
    const r = await (await fetch(`http://127.0.0.1:${app.port}/api/desk`, {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify({host: '127.0.0.1'})})).json();
    assert.equal(r.connected, false);
    assert.match(r.reason, /No reply from 127\.0\.0\.1/);
  } finally { app.close(); }
});
