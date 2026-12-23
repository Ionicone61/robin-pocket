// Test-only fake Meshtastic radio behind a fake navigator.bluetooth, plus a fake GPS.
// Loaded before the page script in a temp copy of the page (run_tests.py --only mesh). It speaks the
// real protocol, built with the page's own PURE encoders, which exist by the time anything is called.
(function () {
  const ME = 0x11111111, AM = 0x22222222, BC = 0xFFFFFFFF;
  const fake = window.__fake = {refuse: false, connected: false, sent: [], queue: [], listeners: [],
    lostHandlers: [], cfg: {region: 1, preset: 9, usePreset: 1}, ackDelay: 200, noAck: false, picked: false,
    dropAfterReads: null, writeDelay: 0, failWrites: false, failTexts: false,
    refused: [], refuseTexts: 0, lastTextAt: null,
    channel: {name: "FakeFam", psk: new Uint8Array(32).fill(7)}};
  window.__sent = fake.sent;

  const fromRadio = fields => pbEncode([[1, "v", 1]].concat(fields));
  function push(bytes) {
    fake.queue.push(bytes);
    setTimeout(() => fake.listeners.forEach(fn => fn({target: {value: new DataView(new ArrayBuffer(4))}})), 0);
  }
  fake.inject = push;
  // several frames behind ONE notification (so a bad frame must not strand the ones after it)
  fake.injectMany = frames => { frames.forEach(b => fake.queue.push(b)); setTimeout(() => fake.listeners.forEach(fn => fn({target: {}})), 0); };
  fake.packet = function (from, to, portnum, payload, extra) {
    const data = pbEncode([[1, "v", portnum], [2, "bytes", payload]].concat(extra || []));
    return fromRadio([[2, "msg", pbEncode([[1, "f32", from], [2, "f32", to], [4, "msg", data],
      [3, "v", fake.rxChannel || 0], [6, "f32", Math.floor(Math.random() * 1e9) + 1], [8, "float", 6.25], [12, "i32", -97], [15, "v", 3], [9, "v", 2]])]]);
  };
  fake.text = (from, text) => push(fake.packet(from, ME, 1, new TextEncoder().encode(text)));
  // to everyone on a channel (0 = the family channel)
  fake.shout = (from, text, channel) => { fake.rxChannel = channel || 0; push(fake.packet(from, BC, 1, new TextEncoder().encode(text))); fake.rxChannel = 0; };
  function user(num, long, short) { return pbEncode([[1, "str", "!" + num.toString(16)], [2, "str", long], [3, "str", short]]); }
  function configFrames(nonce) {
    const lora = pbEncode([[1, "v", fake.cfg.usePreset], [2, "v", fake.cfg.preset], [7, "v", fake.cfg.region]]);
    return [
      fromRadio([[3, "msg", pbEncode([[1, "v", ME]])]]),
      fromRadio([[4, "msg", pbEncode([[1, "v", ME], [2, "msg", user(ME, "Sam", "SAM")],
        [6, "msg", pbEncode([[1, "v", 91], [3, "float", 7.5]])]])]]),
      fromRadio([[4, "msg", pbEncode([[1, "v", AM], [2, "msg", user(AM, "Alex", "ALX")],
        [3, "msg", pbEncode([[1, "sf32", 408700000], [2, "sf32", -991200000], [4, "f32", 1797566000]])],
        [4, "float", 5.5], [5, "f32", Math.floor(Date.now() / 1000) - 120], [9, "v", 1],
        [6, "msg", pbEncode([[1, "v", 78]])]])]]),
      fromRadio([[5, "msg", pbEncode([[6, "msg", lora]])]]),
      fromRadio([[10, "msg", pbEncode([[2, "msg", pbEncode([[2, "bytes", fake.channel.psk], [3, "str", fake.channel.name]])], [3, "v", 1]])]]),
      fromRadio([[13, "msg", pbEncode([[1, "str", "2.7.15.fake"]])]]),
      fromRadio([[7, "v", nonce]]),
    ];
  }
  function onWrite(buf) {
    const u8 = new Uint8Array(buf.buffer ? buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) : buf);
    const f = pbDecode(u8);
    if (!f) return;
    if (f[3]) { configFrames(pbU32(f[3])).forEach(push); return; }
    if (f[1]) {
      const p = decodePacket(pbMsg(f[1]));
      const rec = {to: p.to, channel: p.channel, id: p.id, portnum: p.portnum, wantAck: p.wantAck,
        text: p.portnum === 1 ? new TextDecoder().decode(p.payload) : null,
        pos: p.portnum === 3 ? decodePosition(p.payload) : null};
      // firmware 2.8.2 (PhoneAPI.cpp): a text within 2 s of the last accepted one is dropped, with routing error 38
      if (p.portnum === 1) {
        if (fake.refuseTexts > 0 || (fake.lastTextAt !== null && Date.now() - fake.lastTextAt < 2000)) {
          if (fake.refuseTexts > 0) fake.refuseTexts--;
          fake.refused.push(rec);
          push(fake.packet(ME, ME, 5, pbEncode([[3, "v", 38]]), [[6, "f32", p.id]]));
          return;
        }
        fake.lastTextAt = Date.now();
      }
      fake.sent.push(rec);
      if (fake.noAck) return;
      const acker = p.to === AM ? AM : ME;
      setTimeout(() => { if (fake.connected) push(fake.packet(acker, ME, 5, new Uint8Array([]), [[6, "f32", p.id]])); }, fake.ackDelay);
    }
  }
  async function fakeWrite(b) {
    if (fake.writeDelay) await new Promise(r => setTimeout(r, fake.writeDelay));
    if (!fake.connected) throw new DOMException("GATT Server is disconnected.", "NetworkError");
    if (fake.failWrites) throw new DOMException("GATT operation failed for unknown reason.", "NetworkError");
    if (fake.failTexts) {
      const f = pbDecode(new Uint8Array(b.buffer ? b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) : b));
      if (f && f[1] && decodePacket(pbMsg(f[1])).portnum === 1) throw new DOMException("GATT operation failed for unknown reason.", "NetworkError");
    }
    onWrite(b);
  }
  let reads = 0;
  const chars = {
    "f75c76d2-129e-4dad-a1dd-7866124401e7": {
      writeValue: b => fakeWrite(b),
      writeValueWithResponse: b => fakeWrite(b),
    },
    "2c55e69e-4993-11ed-b878-0242ac120002": {
      readValue: async () => {
        if (!fake.connected) throw new DOMException("GATT Server is disconnected.", "NetworkError");
        if (fake.dropAfterReads !== null && ++reads > fake.dropAfterReads) { fake.drop(); throw new DOMException("GATT Server is disconnected.", "NetworkError"); }
        const b = fake.queue.shift() || new Uint8Array(0);
        return new DataView(b.buffer, b.byteOffset, b.byteLength);
      },
    },
    "ed9da18c-a800-4f66-a670-aa7547e34453": {
      startNotifications: async function () { return this; },
      addEventListener: (ev, fn) => { if (ev === "characteristicvaluechanged") fake.listeners.push(fn); },
      removeEventListener: (ev, fn) => { fake.listeners = fake.listeners.filter(x => x !== fn); },
    },
  };
  const device = {
    id: "fake-l1", name: "Meshtastic_fake",
    addEventListener: (ev, fn) => { if (ev === "gattserverdisconnected") fake.lostHandlers.push(fn); },
    gatt: {
      get connected() { return fake.connected; },
      connect: async () => {
        if (fake.refuse) throw new DOMException("Connection attempt failed.", "NetworkError");
        fake.connected = true; fake.listeners = []; reads = 0;
        return {getPrimaryService: async () => ({getCharacteristic: async uuid => {
          if (!chars[uuid]) throw new DOMException("No Characteristics matching UUID " + uuid, "NotFoundError");
          return chars[uuid];
        }})};
      },
      disconnect: () => fake.drop(),
    },
  };
  fake.drop = function () {
    if (!fake.connected) return;
    fake.connected = false; fake.queue = [];
    fake.lostHandlers.forEach(fn => fn({target: device}));
  };
  if (!window.__noBluetooth) {
    Object.defineProperty(navigator, "bluetooth", {configurable: true, value: {
      requestDevice: async () => { fake.picked = true; return device; },
      getDevices: async () => fake.picked ? [device] : [],
    }});
  } else {
    Object.defineProperty(navigator, "bluetooth", {configurable: true, value: undefined});
  }

  // fake GPS : a fix every second
  const FIX = {coords: {latitude: 40.8588, longitude: -99.1342, accuracy: 8, altitude: 60, speed: 0, heading: null}, timestamp: Date.now()};
  const geo = {
    getCurrentPosition: (ok) => setTimeout(() => ok(Object.assign({}, FIX, {timestamp: Date.now()})), 50),
    watchPosition: (ok) => setInterval(() => ok(Object.assign({}, FIX, {timestamp: Date.now()})), 1000),
    clearWatch: id => clearInterval(id),
  };
  Object.defineProperty(navigator, "geolocation", {configurable: true, value: geo});
})();
