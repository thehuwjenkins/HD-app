// Minimal OSC 1.0 messages: whole numbers (i), decimals (f) and text (s).

const padded = (buf) => Buffer.concat([buf, Buffer.alloc(4 - (buf.length % 4))]);
const str = (s) => padded(Buffer.from(String(s), 'utf8'));

export function encode(address, args = []) {
  const parts = [str(address), str(',' + args.map((a) => a.type).join(''))];
  for (const a of args) {
    if (a.type === 'i') { const b = Buffer.alloc(4); b.writeInt32BE(a.value); parts.push(b); }
    else if (a.type === 'f') { const b = Buffer.alloc(4); b.writeFloatBE(a.value); parts.push(b); }
    else if (a.type === 's') parts.push(str(a.value));
    else throw new Error(`OSC type ${a.type} not supported`);
  }
  return Buffer.concat(parts);
}

export function decode(buf) {
  let off = 0;
  const readStr = () => {
    const end = buf.indexOf(0, off);
    if (end < 0) throw new Error('Bad OSC string');
    const s = buf.toString('utf8', off, end);
    off = end + 4 - ((end - off) % 4) ;
    return s;
  };
  const address = readStr();
  const tags = off < buf.length ? readStr() : ',';
  const args = [];
  for (const t of tags.slice(1)) {
    if (t === 'i') { args.push({type: 'i', value: buf.readInt32BE(off)}); off += 4; }
    else if (t === 'f') { args.push({type: 'f', value: buf.readFloatBE(off)}); off += 4; }
    else if (t === 's') args.push({type: 's', value: readStr()});
    else break; // types we do not need (blobs etc.) end the read
  }
  return {address, args};
}
