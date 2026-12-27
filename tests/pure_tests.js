// Tests for the PURE block of robin-pocket.html. Writes results into <pre id=out>.
const results = [];
let failed = 0;
function t(name, fn) {
  try { fn(); results.push("ok   " + name); }
  catch (e) { failed++; results.push("FAIL " + name + ": " + e.message); }
}
function eq(a, b) { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(JSON.stringify(a) + " !== " + JSON.stringify(b)); }
function ok(c, msg) { if (!c) throw new Error(msg || "not true"); }
const ascii = s => Array.from(s, c => c.charCodeAt(0));
const be32 = n => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const le32 = n => [n & 255, (n >>> 8) & 255, (n >>> 16) & 255, (n >>> 24) & 255];
const bytes = (...parts) => new Uint8Array([].concat(...parts));
function pngChunk(type, data) { return [].concat(be32(data.length), ascii(type), data, [0, 0, 0, 0]); }
const PNG_SIG = [137, 80, 78, 71, 13, 10, 26, 10];
function webp(...chunks) {
  const body = [].concat(ascii("WEBP"), ...chunks.map(([ty, d]) => [].concat(ascii(ty), le32(d.length), d, d.length % 2 ? [0] : [])));
  return bytes(ascii("RIFF"), le32(body.length), body);
}

t("formatCoord: north and west, no minus sign", () => eq(formatCoord(40.8588, -99.1342), "40.85880° N, 99.13420° W"));
t("formatCoord: southern and eastern", () => eq(formatCoord(-33.86, 151.21), "33.86000° S, 151.21000° E"));
t("formatCoord: zero is N and E", () => eq(formatCoord(0, 0), "0.00000° N, 0.00000° E"));
t("distanceMiles: two towns is about 30 mi", () => {
  const d = distanceMiles({lat: 40.8588, lon: -99.1342}, {lat: 41.3271, lon: -99.2903});
  ok(d > 27 && d < 36, "got " + d);
});
t("distanceMiles: same point is 0", () => eq(distanceMiles({lat: 1, lon: 2}, {lat: 1, lon: 2}), 0));
t("telHref: keeps digits", () => eq(telHref("1-800-222-1222"), "tel:18002221222"));
t("telHref: keeps leading plus", () => eq(telHref("+1 (601) 555 1234"), "tel:+16015551234"));
t("telHref: empty is null", () => eq(telHref(""), null));
t("telHref: missing is null", () => eq(telHref(undefined), null));
t("telHref: 911 works", () => eq(telHref("911"), "tel:911"));

// Real EXIF: TIFF header, IFD0 with a GPS pointer (tag 0x8825). No "GPS" text anywhere.
function tiff(little, tags) {
  const u16 = n => little ? [n & 255, n >> 8] : [n >> 8, n & 255];
  const u32 = n => little ? le32(n) : be32(n);
  const entries = [].concat(...tags.map(([tag, val]) => [].concat(u16(tag), u16(4), u32(1), u32(val))));
  return [].concat(ascii(little ? "II" : "MM"), u16(42), u32(8), u16(tags.length), entries, u32(0));
}
const jpegWith = payload => bytes([0xFF, 0xD8, 0xFF, 0xE1], [(payload.length + 2) >> 8, (payload.length + 2) & 255], payload, [0xFF, 0xDA, 0, 2, 0xFF, 0xD9]);
t("scanMetadata: real GPS pointer, big-endian", () => {
  const r = scanMetadata(jpegWith([].concat(ascii("Exif\0\0"), tiff(false, [[0x8825, 26]]))));
  ok(r.findings.some(f => /GPS/.test(f)), JSON.stringify(r.findings));
});
t("scanMetadata: real GPS pointer, little-endian (Samsung, iPhone)", () => {
  const r = scanMetadata(jpegWith([].concat(ascii("Exif\0\0"), tiff(true, [[0x0112, 1], [0x8825, 38]]))));
  ok(r.findings.some(f => /GPS/.test(f)), JSON.stringify(r.findings));
});
t("scanMetadata: EXIF without a GPS pointer has no GPS finding", () => {
  const r = scanMetadata(jpegWith([].concat(ascii("Exif\0\0"), tiff(true, [[0x0112, 1]]))));
  ok(r.findings.length > 0 && !r.findings.some(f => /GPS/.test(f)), JSON.stringify(r.findings));
});
t("scanMetadata: PNG eXIf with a real GPS pointer", () => {
  const r = scanMetadata(bytes(PNG_SIG, pngChunk("IHDR", new Array(13).fill(0)), pngChunk("eXIf", tiff(false, [[0x8825, 26]])), pngChunk("IEND", [])));
  ok(r.findings.some(f => /GPS/.test(f)), JSON.stringify(r.findings));
});
const exifPayload = [].concat(ascii("Exif\0\0"), tiff(true, [[0x8825, 38]]), ascii("SAMSUNG SM-S938U 2026:12:17 10:11:12"));
t("scanMetadata: JPEG with EXIF and GPS", () => {
  const j = bytes([0xFF, 0xD8, 0xFF, 0xE1], [0, exifPayload.length + 2], exifPayload, [0xFF, 0xDA, 0, 2, 0xFF, 0xD9]);
  const r = scanMetadata(j);
  eq(r.format, "jpeg");
  ok(r.findings.some(f => /GPS/.test(f)), JSON.stringify(r.findings));
  ok(r.findings.some(f => /Samsung/.test(f)), JSON.stringify(r.findings));
  ok(r.findings.some(f => /2026:12:17/.test(f)), JSON.stringify(r.findings));
});
t("scanMetadata: JPEG with XMP (APP1, not Exif) is found", () => {
  const x = ascii("http://ns.adobe.com/xap/1.0/\0<x:xmpmeta/>");
  const r = scanMetadata(bytes([0xFF, 0xD8, 0xFF, 0xE1], [0, x.length + 2], x, [0xFF, 0xD9]));
  ok(r.findings.length > 0);
});
t("scanMetadata: plain JPEG (JFIF only) has none", () => {
  const jfif = ascii("JFIF\0\x01\x01\0\0\x01\0\x01\0\0");
  eq(scanMetadata(bytes([0xFF, 0xD8, 0xFF, 0xE0], [0, jfif.length + 2], jfif, [0xFF, 0xDA, 0, 2, 0xFF, 0xD9])), {format: "jpeg", findings: [], complete: true});
});
t("scanMetadata: PNG with eXIf chunk", () => {
  const r = scanMetadata(bytes(PNG_SIG, pngChunk("IHDR", new Array(13).fill(0)), pngChunk("eXIf", ascii("MM\0*GPS")), pngChunk("IEND", [])));
  eq(r.format, "png"); ok(r.findings.length > 0);
});
t("scanMetadata: PNG with tEXt chunk", () => {
  const r = scanMetadata(bytes(PNG_SIG, pngChunk("IHDR", new Array(13).fill(0)), pngChunk("tEXt", ascii("Author\0me")), pngChunk("IEND", [])));
  ok(r.findings.length > 0);
});
t("scanMetadata: clean PNG has none", () => {
  eq(scanMetadata(bytes(PNG_SIG, pngChunk("IHDR", new Array(13).fill(0)), pngChunk("IDAT", [1, 2, 3]), pngChunk("IEND", []))), {format: "png", findings: [], complete: true});
});
t("scanMetadata: WebP with EXIF chunk", () => {
  const r = scanMetadata(webp(["VP8X", new Array(10).fill(0)], ["EXIF", ascii("MM\0*GPS")], ["VP8 ", [1, 2, 3]]));
  eq(r.format, "webp"); ok(r.findings.length > 0);
});
t("scanMetadata: clean WebP has none", () => eq(scanMetadata(webp(["VP8 ", [1, 2, 3, 4]])), {format: "webp", findings: [], complete: true}));
t("scanMetadata: unknown format", () => eq(scanMetadata(new Uint8Array([1, 2, 3])).format, "other"));
t("scanMetadata: truncated JPEG does not throw", () => {
  ok(Array.isArray(scanMetadata(new Uint8Array([0xFF, 0xD8, 0xFF, 0xE1, 0x40, 0x00, 0x45])).findings));
});
t("scanMetadata: WebP with a huge chunk size finishes and is marked incomplete", () => {
  const r = scanMetadata(bytes(ascii("RIFF"), le32(12), ascii("WEBP"), ascii("JUNK"), [0xF8, 0xFF, 0xFF, 0xFF]));
  eq(r.format, "webp"); eq(r.complete, false);
});
t("scanMetadata: JPEG fill bytes before APP1 still find GPS", () => {
  const p = [].concat(ascii("Exif\0\0"), tiff(true, [[0x8825, 38]]));
  const j = bytes([0xFF, 0xD8, 0xFF, 0xFF, 0xFF, 0xE1], [(p.length + 2) >> 8, (p.length + 2) & 255], p, [0xFF, 0xDA, 0, 2]);
  ok(scanMetadata(j).findings.some(f => /GPS/.test(f)), JSON.stringify(scanMetadata(j)));
});
t("scanMetadata: JPEG with a stray byte is marked incomplete", () => {
  eq(scanMetadata(bytes([0xFF, 0xD8, 0x00, 0xFF, 0xE1, 0, 4, 1, 2])).complete, false);
});
t("scanMetadata: unknown format (HEIC) is marked incomplete", () => eq(scanMetadata(new Uint8Array(ascii("....ftypheic"))).complete, false));
t("cleanOutput: PNG stays PNG", () => eq(cleanOutput("image/png"), {mime: "image/png", ext: "png"}));
t("cleanOutput: WebP stays WebP", () => eq(cleanOutput("image/webp"), {mime: "image/webp", ext: "webp"}));
t("cleanOutput: JPEG and others become JPEG", () => { eq(cleanOutput("image/jpeg"), {mime: "image/jpeg", ext: "jpg"}); eq(cleanOutput(""), {mime: "image/jpeg", ext: "jpg"}); });


// ---- step 1 helpers ----
const near = (a, b, tol) => ok(Math.abs(a - b) <= tol, a + " not within " + tol + " of " + b);
t("bearingDeg: north, east, south, west", () => {
  near(bearingDeg({lat: 0, lon: 0}, {lat: 1, lon: 0}), 0, 0.01);
  near(bearingDeg({lat: 0, lon: 0}, {lat: 0, lon: 1}), 90, 0.01);
  near(bearingDeg({lat: 1, lon: 0}, {lat: 0, lon: 0}), 180, 0.01);
  near(bearingDeg({lat: 0, lon: 1}, {lat: 0, lon: 0}), 270, 0.01);
});
t("bearingDeg: two towns is a bit west of north", () => {
  const b = bearingDeg({lat: 40.8588, lon: -99.1342}, {lat: 41.3271, lon: -99.2903});
  ok(b > 330 && b < 355, "got " + b);
});
t("cardinal: 8 points", () => {
  eq([0, 22, 23, 90, 180, 270, 315, 359].map(cardinal), ["N", "N", "NE", "E", "S", "W", "NW", "N"]);
});
t("headingFromOrientation: alpha counts counterclockwise, screen rotation adds", () => {
  eq(headingFromOrientation(0, 0), 0);
  eq(headingFromOrientation(90, 0), 270);
  eq(headingFromOrientation(90, 90), 0);
  eq(headingFromOrientation(270, 0), 90);
});
t("relativeArrow: target to the right and left", () => {
  eq(relativeArrow(90, 0), 90);
  eq(relativeArrow(10, 350), 20);
  eq(relativeArrow(350, 10), 340);
});
t("shouldAddPoint: ignores jitter, keeps real moves", () => {
  const a = {lat: 40.8588, lon: -99.1342};
  const move = m => ({lat: a.lat + m / 111195, lon: a.lon});
  eq(shouldAddPoint(null, a, 5), true);
  eq(shouldAddPoint(a, move(5), 5), false);
  eq(shouldAddPoint(a, move(15), 5), true);
  eq(shouldAddPoint(a, move(15), 30), false);
});
t("trackMiles: sums legs", () => {
  near(trackMiles([{lat: 0, lon: 0}, {lat: 0, lon: 1}, {lat: 0, lon: 2}]), 138.17, 0.5);
  eq(trackMiles([]), 0);
});
t("formatDuration", () => {
  eq(formatDuration(0), "0 min");
  eq(formatDuration(12 * 60000), "12 min");
  eq(formatDuration(65 * 60000), "1 h 05 min");
});
const GSM7 = /^[A-Za-z0-9 .,:;!?'"()+\-\/=_@&#%*\n]*$/;
t("sosMessage: plain-text SMS (GSM-7), one part, coordinates, map link, fix time", () => {
  const m = sosMessage({lat: 40.8588, lon: -99.1342, acc: 12.4, time: new Date(2026, 11, 17, 10, 11).getTime()}, new Date(2026, 11, 17, 10, 30));
  ok(GSM7.test(m), "non GSM-7 character in: " + m);
  ok(m.length <= 160, "too long: " + m.length);
  ok(m.includes("40.85880,-99.13420"), m);
  ok(m.includes("+/-12m"), m);
  ok(m.includes("https://maps.google.com/?q=40.85880,-99.13420"), m);
  ok(m.includes("10:11AM"), "should stamp the fix time: " + m);
});
t("sosMessage: without a fix says unknown, never 0,0, still plain and short", () => {
  const m = sosMessage(null, new Date(2026, 11, 17, 21, 5));
  ok(/location unknown/i.test(m) && !m.includes("maps") && !m.includes("0.00000"), m);
  ok(GSM7.test(m) && m.length <= 160, m);
  ok(m.includes("9:05PM"), m);
});
t("continuousAngle: takes the short way round", () => {
  eq(continuousAngle(359, 1), 361);
  eq(continuousAngle(1, 359), -1);
  eq(continuousAngle(720, 10), 730);
  eq(continuousAngle(10, 200), -160);
});
t("smoothHeading: blends across north without jumping", () => {
  near(smoothHeading(350, 10, 0.5), 0, 0.001);
  near(smoothHeading(10, 350, 0.5), 0, 0.001);
  near(smoothHeading(null, 123, 0.3), 123, 0.001);
  near(smoothHeading(90, 100, 0.25), 92.5, 0.001);
});
t("loadStore: drops malformed spots and tracks, keeps good ones", () => {
  const d = loadStore(JSON.stringify({
    spots: [null, {name: "ok", lat: 1, lon: 2, time: 5}, {lat: "x", lon: 2}, {lat: 3, lon: 4, time: "bad"}],
    tracks: [{name: "x"}, {name: "t", start: 1, end: 2, points: [{lat: 1, lon: 2, t: 3}, null, {lat: "a"}]}]}));
  eq(d.spots.length, 2);
  eq(d.spots[0].name, "ok");
  eq(d.spots[1].time, 0);
  eq(typeof d.spots[1].name, "string");
  eq(d.tracks.length, 1);
  eq(d.tracks[0].points, [{lat: 1, lon: 2, t: 3}]);
});
t("loadStore: keeps an unfinished recording only if it is valid", () => {
  eq(loadStore(JSON.stringify({recording: {start: 5, points: [{lat: 1, lon: 2, t: 6}]}})).recording, {start: 5, points: [{lat: 1, lon: 2, t: 6}]});
  eq(loadStore(JSON.stringify({recording: {start: "x"}})).recording, null);
  eq(loadStore(null).recording, null);
});
t("recoverTrack: turns an unfinished recording into a saved track", () => {
  const st = loadStore(JSON.stringify({recording: {start: 1000, points: [{lat: 1, lon: 2, t: 1000}, {lat: 1.01, lon: 2, t: 61000}]}}));
  eq(recoverTrack(st), true);
  eq(st.recording, null);
  eq(st.tracks.length, 1);
  eq(st.tracks[0].end, 61000);
  ok(/recovered/i.test(st.tracks[0].name));
  const st2 = loadStore(JSON.stringify({recording: {start: 1, points: [{lat: 1, lon: 2, t: 1}]}}));
  eq(recoverTrack(st2), false);
  eq(st2.recording, null);
});
t("toGPX: invalid times don't throw", () => {
  const g = toGPX({spots: [{name: "a", lat: 1, lon: 2, time: "bad"}], tracks: [{name: "t", points: [{lat: 1, lon: 2, t: NaN}]}]});
  ok(g.includes("<wpt") && !g.includes("Invalid"), g);
});
t("smsHref: numbers and encoded body", () => {
  eq(smsHref(["601-555-1234", "+1 (601) 555 9999"], "Help & me"), "sms:6015551234,+16015559999?body=Help%20%26%20me");
  eq(smsHref([], "Hi"), "sms:?body=Hi");
  eq(smsHref(["", "abc"], "Hi"), "sms:?body=Hi");
});
t("morseSOS: SOS pattern, never faster than 2 flashes a second", () => {
  const p = morseSOS(100);
  eq(p.length, 18);
  eq(p[0], 250);
  eq(p[17], 1750);
  for (let i = 0; i < p.length; i += 2) ok(p[i] + p[i + 1] >= 500, "flash cycle too fast at " + i);
});
t("toGPX: escapes names and writes spots and tracks", () => {
  const g = toGPX({spots: [{name: 'Tom & "Jerry" <car>', lat: 40.8588, lon: -99.1342, time: 0}],
                   tracks: [{name: "Walk", points: [{lat: 1, lon: 2, t: 0}, {lat: 1.001, lon: 2, t: 60000}]}]});
  ok(g.startsWith('<?xml version="1.0"'), g.slice(0, 40));
  ok(g.includes("Tom &amp; &quot;Jerry&quot; &lt;car&gt;"), g);
  ok(g.includes('<wpt lat="40.85880" lon="-99.13420">'), g);
  eq((g.match(/<trkpt /g) || []).length, 2);
  ok(!/<car>/.test(g));
});
t("loadStore: defaults on missing or bad data", () => {
  const d = {spots: [], tracks: [], tipsSeen: {}, tipsOff: false, recording: null, mesh: {messages: [], nodes: {}, partner: null}};
  eq(loadStore(null), d);
  eq(loadStore("{bad"), d);
  eq(loadStore('"text"'), d);
  eq(loadStore('{"spots":"x","tipsOff":true}'), {spots: [], tracks: [], tipsSeen: {}, tipsOff: true, recording: null, mesh: {messages: [], nodes: {}, partner: null}});
});

// ---- Step 2, Task 1: protobuf codec + Meshtastic messages
const arr = u8 => Array.from(u8);
t("pbEncode: varint 300", () => eq(arr(pbEncode([[1, "v", 300]])), [0x08, 0xAC, 0x02]));
t("pbEncode: bool true and uint32 max", () => eq(arr(pbEncode([[10, "v", true], [1, "v", 4294967295]])), [0x50, 1, 0x08, 0xFF, 0xFF, 0xFF, 0xFF, 0x0F]));
t("pbEncode: negative int32 is 10 bytes", () => eq(pbEncode([[1, "i32", -1]]).length, 11));
t("pbDecode: negative int32 reads back", () => eq(pbI32(pbDecode(pbEncode([[12, "i32", -95]]))[12]), -95));
t("pbEncode: sfixed32 and string", () => eq(arr(pbEncode([[2, "sf32", -2], [3, "str", "é"]])), [0x15, 0xFE, 0xFF, 0xFF, 0xFF, 0x1A, 2, 0xC3, 0xA9]));
t("encodeWantConfig(1)", () => eq(arr(encodeWantConfig(1)), [0x18, 0x01]));
t("pbFloat: fixed32 0x41200000 is 10", () => eq(pbFloat(pbDecode(new Uint8Array([0x25, 0, 0, 0x20, 0x41]))[4]), 10));
t("pbDecode: uint32 above 2^31 stays positive", () => eq(pbU32(pbDecode(pbEncode([[1, "v", 0xDEADBEEF]]))[1]), 3735928559));
t("pbDecode: truncated varint is null", () => eq(pbDecode(new Uint8Array([0x08, 0x80])), null));
t("pbDecode: truncated bytes is null", () => eq(pbDecode(new Uint8Array([0x12, 0x05, 1, 2])), null));
t("pbDecode: group wire type is null", () => eq(pbDecode(new Uint8Array([0x0B])), null));
t("pbDecode: empty is {}", () => eq(pbDecode(new Uint8Array([])), {}));
t("encodeTextPacket: fields", () => {
  const tr = pbDecode(encodeTextPacket({to: 0x12345678, id: 0x0A0B0C0D, text: "OK", wantAck: true}));
  const p = decodePacket(tr[1][0].v);
  eq([p.to, p.id, p.channel, p.hopLimit, p.wantAck, p.portnum, new TextDecoder().decode(p.payload)],
     [0x12345678, 0x0A0B0C0D, 0, 3, true, 1, "OK"]);
});
t("encodePositionPacket: lat/lon round trip", () => {
  const tr = pbDecode(encodePositionPacket({to: 0xFFFFFFFF, id: 7, lat: 40.8588, lon: -99.1342, alt: 60, time: 1797566324}));
  const p = decodePacket(tr[1][0].v);
  eq(p.portnum, 3);
  const pos = decodePosition(p.payload);
  const raw = pbDecode(p.payload);
  eq([pbSf32(raw[1]), pbSf32(raw[2])], [408588000, -991342000]);
  ok(Math.abs(pos.lat - 40.8588) < 1e-7 && Math.abs(pos.lon + 99.1342) < 1e-7, JSON.stringify(pos));
  eq([pos.alt, pos.time], [60, 1797566324]);
});
const fr = (fields) => pbEncode([[1, "v", 5]].concat(fields));
t("decodeFromRadio: config_complete_id", () => eq(decodeFromRadio(fr([[7, "v", 42]])), {kind: "configComplete", id: 42}));
t("decodeFromRadio: my_info", () => eq(decodeFromRadio(fr([[3, "msg", pbEncode([[1, "v", 0xDEADBEEF]])]])), {kind: "myInfo", myNode: 3735928559}));
t("decodeFromRadio: lora config", () => {
  const lora = pbEncode([[1, "v", 1], [2, "v", 9], [7, "v", 1]]);
  eq(decodeFromRadio(fr([[5, "msg", pbEncode([[6, "msg", lora]])]])), {kind: "config", lora: {usePreset: true, preset: 9, region: 1}});
});
t("decodeFromRadio: other config is config without lora", () => eq(decodeFromRadio(fr([[5, "msg", pbEncode([[1, "msg", new Uint8Array([])]])]])), {kind: "config", lora: null}));
t("decodeFromRadio: metadata firmware", () => eq(decodeFromRadio(fr([[13, "msg", pbEncode([[1, "str", "2.7.15.abc"]])]])), {kind: "metadata", firmware: "2.7.15.abc"}));
t("decodeFromRadio: rebooted", () => eq(decodeFromRadio(fr([[8, "v", 1]])).kind, "rebooted"));
t("decodeFromRadio: unknown field is other", () => eq(decodeFromRadio(pbEncode([[99, "v", 1]])), {kind: "other"}));
t("decodeFromRadio: garbage is null", () => eq(decodeFromRadio(new Uint8Array([0xFF, 0xFF])), null));
t("decodeFromRadio: node_info", () => {
  const user = pbEncode([[1, "str", "!22222222"], [2, "str", "Alex"], [3, "str", "ALX"], [5, "v", 99]]);
  const pos = pbEncode([[1, "sf32", 408500000], [2, "sf32", -991300000]]);
  const met = pbEncode([[1, "v", 87], [2, "float", 4.01], [3, "float", 12.5]]);
  const ni = pbEncode([[1, "v", 0x22222222], [2, "msg", user], [3, "msg", pos], [4, "float", 6.5], [5, "f32", 1797566000], [6, "msg", met], [9, "v", 1]]);
  const f = decodeFromRadio(fr([[4, "msg", ni]]));
  eq(f.kind, "nodeInfo");
  eq([f.node.num, f.node.user.longName, f.node.user.shortName, f.node.user.id, f.node.snr, f.node.lastHeard, f.node.hopsAway, f.node.metrics.battery, f.node.metrics.chUtil],
     [0x22222222, "Alex", "ALX", "!22222222", 6.5, 1797566000, 1, 87, 12.5]);
  ok(Math.abs(f.node.position.lat - 40.85) < 1e-6);
});
t("decodeFromRadio: packet with rx details", () => {
  const data = pbEncode([[1, "v", 5], [2, "bytes", pbEncode([[3, "v", 5]])], [6, "f32", 0x0A0B0C0D]]);
  const mp = pbEncode([[1, "f32", 0x22222222], [2, "f32", 0x11111111], [4, "msg", data], [6, "f32", 99], [8, "float", -3.5], [12, "i32", -110], [15, "v", 3], [9, "v", 2]]);
  const f = decodeFromRadio(fr([[2, "msg", mp]]));
  eq([f.kind, f.pkt.from, f.pkt.to, f.pkt.portnum, f.pkt.requestId, f.pkt.rxSnr, f.pkt.rxRssi, f.pkt.hopStart, f.pkt.hopLimit, f.pkt.encrypted],
     ["packet", 0x22222222, 0x11111111, 5, 0x0A0B0C0D, -3.5, -110, 3, 2, false]);
  eq(decodeRouting(f.pkt.payload), {errorReason: 5});
});
t("decodeRouting: empty means NONE", () => eq(decodeRouting(new Uint8Array([])), {errorReason: 0}));
t("decodePacket: encrypted packet does not throw", () => {
  const p = decodePacket(pbEncode([[1, "f32", 1], [5, "bytes", new Uint8Array([1, 2, 3])]]));
  eq([p.encrypted, p.portnum], [true, 0]);
});
t("decodeTelemetry: device metrics", () => {
  const tl = decodeTelemetry(pbEncode([[1, "f32", 100], [2, "msg", pbEncode([[1, "v", 55], [5, "v", 3600]])]]));
  eq([tl.time, tl.metrics.battery, tl.metrics.uptime], [100, 55, 3600]);
});
t("decodeTelemetry: environment only gives no metrics", () => eq(decodeTelemetry(pbEncode([[3, "msg", new Uint8Array([])]])).metrics, null));

// ---- Step 2, Task 2: mesh state, partner, check-ins, SOS logic
const ME = 0x11111111, AM = 0x22222222;
function frPacket(from, to, portnum, payload, extra) {
  const data = pbEncode([[1, "v", portnum], [2, "bytes", payload]].concat(extra || []));
  return decodeFromRadio(pbEncode([[2, "msg", pbEncode([[1, "f32", from], [2, "f32", to], [4, "msg", data], [6, "f32", 77], [8, "float", 5.25], [12, "i32", -101], [15, "v", 3], [9, "v", 1]])]]));
}
function frNode(num, name, short) {
  return decodeFromRadio(pbEncode([[4, "msg", pbEncode([[1, "v", num], [2, "msg", pbEncode([[1, "str", "!" + num.toString(16)], [2, "str", name], [3, "str", short]])]])]]));
}
function scripted() {
  const st = newMesh();
  meshApply(st, {kind: "myInfo", myNode: ME}, 1000);
  meshApply(st, frNode(ME, "Sam", "SAM"), 1000);
  meshApply(st, frNode(AM, "Alex", "ALX"), 1000);
  meshApply(st, {kind: "config", lora: {usePreset: true, preset: 9, region: 1}}, 1000);
  meshApply(st, {kind: "metadata", firmware: "2.7.15"}, 1000);
  meshApply(st, {kind: "configComplete", id: 9}, 1000);
  return st;
}
t("meshApply: config sequence makes it ready", () => {
  const st = scripted();
  eq([st.ready, st.myNode, st.firmware, st.nodes[AM].user.longName, st.lora.preset], [true, ME, "2.7.15", "Alex", 9]);
});
t("meshApply: text packet lands in messages with rx details", () => {
  const st = scripted();
  meshApply(st, frPacket(AM, ME, 1, new TextEncoder().encode("hi there")), 2000);
  eq([st.messages.length, st.messages[0].text, st.messages[0].from, st.messages[0].time], [1, "hi there", AM, 2000]);
  eq([st.nodes[AM].lastHeard, st.nodes[AM].snr, st.nodes[AM].rssi, st.nodes[AM].hopsAway], [2000, 5.25, -101, 2]);
});
t("meshApply: messages capped at 200", () => {
  const st = scripted();
  for (let i = 0; i < 205; i++) meshApply(st, frPacket(AM, ME, 1, new TextEncoder().encode("m" + i)), 2000 + i);
  eq([st.messages.length, st.messages[0].text, st.messages[199].text], [200, "m5", "m204"]);
});
t("meshApply: position packet updates the node", () => {
  const st = scripted();
  meshApply(st, frPacket(AM, BROADCAST, 3, encodePosition({lat: 40.9, lon: -99.2, time: 5})), 3000);
  eq([st.nodes[AM].position.lat, st.nodes[AM].position.lon], [40.9, -99.2]);
});
t("meshApply: telemetry updates metrics", () => {
  const st = scripted();
  meshApply(st, frPacket(AM, BROADCAST, 67, pbEncode([[2, "msg", pbEncode([[1, "v", 64]])]])), 3000);
  eq(st.nodes[AM].metrics.battery, 64);
});
t("meshApply: nodeinfo packet sets user of a new node", () => {
  const st = scripted();
  meshApply(st, frPacket(0x33333333, BROADCAST, 4, pbEncode([[2, "str", "Hiker"], [3, "str", "HK"]])), 3000);
  eq(st.nodes[0x33333333].user.longName, "Hiker");
});
t("meshQueue + routing ack from partner -> delivered", () => {
  const st = scripted();
  meshQueue(st, {to: AM, id: 4242, text: "OK"}, 2000);
  eq([st.outbox[4242].status, st.messages[0].mine], ["sending", true]);
  meshApply(st, frPacket(AM, ME, 5, pbEncode([[3, "v", 0]]), [[6, "f32", 4242]]), 2001);
  eq(st.outbox[4242].status, "delivered");
});
t("routing ack from own radio -> sent (implicit ack)", () => {
  const st = scripted();
  meshQueue(st, {to: BROADCAST, id: 5, text: "OK"}, 2000);
  meshApply(st, frPacket(ME, ME, 5, new Uint8Array([]), [[6, "f32", 5]]), 2001);
  eq(st.outbox[5].status, "sent");
});
t("routing error MAX_RETRANSMIT -> failed", () => {
  const st = scripted();
  meshQueue(st, {to: AM, id: 6, text: "OK"}, 2000);
  meshApply(st, frPacket(ME, ME, 5, pbEncode([[3, "v", 5]]), [[6, "f32", 6]]), 2001);
  eq(st.outbox[6].status, "failed");
});
t("delivered is not downgraded by a late implicit ack", () => {
  const st = scripted();
  meshQueue(st, {to: AM, id: 7, text: "OK"}, 2000);
  meshApply(st, frPacket(AM, ME, 5, new Uint8Array([]), [[6, "f32", 7]]), 2001);
  meshApply(st, frPacket(ME, ME, 5, new Uint8Array([]), [[6, "f32", 7]]), 2002);
  eq(st.outbox[7].status, "delivered");
});
t("meshApply: null frame and encrypted packet are ignored", () => {
  const st = scripted();
  meshApply(st, null, 1);
  meshApply(st, decodeFromRadio(pbEncode([[2, "msg", pbEncode([[1, "f32", AM], [5, "bytes", new Uint8Array([9])]])]])), 2);
  eq(st.messages.length, 0);
});
t("settingsWarnings: good settings give none", () => eq(settingsWarnings(scripted(), "Alex"), []));
t("settingsWarnings: before config gives none", () => eq(settingsWarnings(newMesh(), "Alex"), []));
t("settingsWarnings: region unset", () => {
  const st = scripted(); st.lora.region = 0;
  eq(settingsWarnings(st, "Alex"), ["Your radio's region isn't set to US."]);
});
t("settingsWarnings: wrong preset names the partner", () => {
  const st = scripted(); st.lora.preset = 0;
  eq(settingsWarnings(st, "Alex"), ["Your radio isn't on the LONG_TURBO preset; Alex's must match."]);
});
t("settingsWarnings: custom (no preset) counts as wrong", () => {
  const st = scripted(); st.lora.usePreset = false;
  eq(settingsWarnings(st, "Alex").length, 1);
});
t("partnerNode: by name", () => eq(partnerNode(scripted(), {partner: "alex", partner_node: ""}), AM));
t("partnerNode: by hex id", () => eq(partnerNode(scripted(), {partner: "x", partner_node: "!22222222"}), AM));
t("partnerNode: a lone stranger is not assumed to be the partner", () => eq(partnerNode(scripted(), {partner: "Lexie", partner_node: ""}), null));
t("partnerNode: a saved node number wins", () => eq(partnerNode(scripted(), {partner: "Lexie", partner_node: 0x33333333}), 0x33333333));
t("partnerNode: none known", () => {
  const st = newMesh(); meshApply(st, {kind: "myInfo", myNode: ME}, 1);
  eq(partnerNode(st, {partner: "Alex", partner_node: ""}), null);
});
t("partnerNode: two strangers and no name match is null", () => {
  const st = scripted();
  meshApply(st, frNode(0x33333333, "Hiker", "HK"), 1);
  eq(partnerNode(st, {partner: "Lexie", partner_node: ""}), null);
});
const FIX = {lat: 40.8588, lon: -99.1342, acc: 8, time: new Date(2026, 11, 17, 21, 41).getTime()};
t("checkinText: with and without a fix", () => {
  eq(checkinText(0, FIX), "I'm OK. At 40.85880,-99.13420.");
  eq(checkinText(1, null), "On my way.");
});
t("meshSosText: names the sender and links the map", () => {
  const s = meshSosText(FIX, new Date(FIX.time), "Sam");
  ok(s.startsWith("SOS from Sam (Robin): I need help."), s);
  ok(s.includes("maps.google.com/?q=40.85880,-99.13420"), s);
});
t("meshSosText: long name stays within 200 bytes", () => {
  const s = meshSosText(FIX, new Date(FIX.time), "Bartholomew-Alexander Montgomery-Smythe the Third of Anytown");
  ok(new TextEncoder().encode(s).length <= 200, "len " + s.length);
  ok(s.includes("maps.google.com/?q="), s);
});
t("meshSosText: no fix still works", () => ok(meshSosText(null, new Date(), "Sam").includes("Location unknown")));
t("isSosText / isSeenText / isCancelText", () => {
  eq([isSosText("SOS from Alex (Robin): I need help."), isSosText("SOS seen by Sam."), isSosText("hi SOS from")], [true, false, false]);
  eq([isSeenText("SOS seen by Sam."), isSeenText("SOS from x")], [true, false]);
  eq([isCancelText("SOS cancelled: I'm OK."), isCancelText("SOS from x")], [true, false]);
});
t("sosLocation: from the map link and from plain lat,lon", () => {
  eq(sosLocation(meshSosText(FIX, new Date(FIX.time), "R")), {lat: 40.8588, lon: -99.1342});
  eq(sosLocation("I'm OK. At 40.85880,-99.13420."), {lat: 40.8588, lon: -99.1342});
  eq(sosLocation("Location unknown"), null);
});
t("sosDue: a refused SOS is due again after 5 seconds", () => {
  const s = {lastSentMs: 0, seen: false, refused: true};
  eq([sosDue(s, 4999), sosDue(s, 5000)], [null, "sos"]);
});
t("routing error reason is kept with the message", () => {
  const st = scripted();
  meshQueue(st, {to: BROADCAST, id: 9, text: "x"}, 2000);
  meshApply(st, frPacket(ME, ME, 5, pbEncode([[3, "v", 38]]), [[6, "f32", 9]]), 2001);
  eq([st.outbox[9].status, st.outbox[9].err], ["failed", 38]);
});
t("sosDue: SOS every minute until seen, then position every 2 minutes", () => {
  const s = {lastSentMs: 0, seen: false};
  eq([sosDue(s, 59999), sosDue(s, 60000), sosDue(s, 120000)], [null, "sos", "sos"]);
  eq(sosDue({lastSentMs: null, seen: false}, 0), "sos");
  const d = {lastSentMs: 0, seen: true};
  eq([sosDue(d, 119999), sosDue(d, 120000)], [null, "position"]);
});
const frChannel = (index, name, psk) => decodeFromRadio(pbEncode([[10, "msg", pbEncode([[1, "v", index || undefined], [2, "msg", pbEncode([[2, "bytes", psk], [3, "str", name]])], [3, "v", index ? 2 : 1]])]]));
const KEY = new Uint8Array(32).fill(9);
t("channel 0: private with any secret key, even with a blank name", () => {
  const priv = (name, psk) => { const st = scripted(); meshApply(st, frChannel(0, name, psk), 1); return st.channel0.priv; };
  const known = n => new Uint8Array([0xd4, 0xf1, 0xbb, 0x3a, 0x20, 0x29, 0x07, 0x59, 0xf0, 0xbc, 0xff, 0xab, 0xcf, 0x4e, 0x69, n]);
  eq([priv("Fam", KEY), priv("", KEY)], [true, true]);
  eq([priv("Fam", new Uint8Array([1])), priv("Fam", new Uint8Array([])), priv("", new Uint8Array([1])), priv("Fam", known(1)), priv("", known(5))],
    [false, false, false, false, false]);
});
t("channel 0: other channels don't change it", () => {
  const st = scripted(); meshApply(st, frChannel(0, "Fam", KEY), 1); meshApply(st, frChannel(1, "", new Uint8Array([1])), 1);
  eq(st.channel0.priv, true);
});
t("settingsWarnings: public channel 0 warns, private doesn't", () => {
  const st = scripted(); meshApply(st, frChannel(0, "", new Uint8Array([1])), 1);
  const w = settingsWarnings(st, "Alex");
  eq(w.length, 1); ok(/public/.test(w[0]), w[0]);
  meshApply(st, frChannel(0, "Fam", KEY), 1);
  eq(settingsWarnings(st, "Alex"), []);
});
t("seenCounts: who can stop my SOS", () => {
  const AL = 0x44444444, base = {myNode: ME, partner: AM, priv: true, calls: {}, nowMs: 1000};
  const c = (pkt, o) => seenCounts(Object.assign({channel: 0, to: BROADCAST}, pkt), Object.assign({}, base, o));
  eq([c({from: AL}), c({from: AL, channel: 1}), c({from: AL, to: ME}), c({from: AL}, {priv: false})], [true, false, false, false]);
  eq([c({from: AM}, {priv: false}), c({from: AM, to: ME}, {priv: false})], [true, true]);
  eq([c({from: AL}, {calls: {[AM]: 900}}), c({from: AM}, {calls: {[AM]: 900}})], [false, true]);
  eq(c({from: AM, to: ME}, {calls: {[AL]: 900}}), true);
  eq(c({from: AL}, {calls: {[AM]: 0}, nowMs: 3600001}), true);
});
t("seenName: from the wording", () => eq([seenName("SOS seen by Basecamp. I'm at 1.00000,2.00000."), seenName("SOS seen by Sam."), seenName("SOS seen")], ["Basecamp", "Sam", ""]));
t("nodeLabel and agoText", () => {
  eq(nodeLabel({num: AM, user: {longName: "Alex", shortName: "ALX"}}), "Alex");
  eq(nodeLabel({num: 0x0000abcd, user: null}), "!0000abcd");
  eq([agoText(30), agoText(180), agoText(7300), agoText(200000)], ["just now", "3 min ago", "2 h ago", "2 d ago"]);
});

t("loadStore: mesh messages and nodes are validated", () => {
  const st = loadStore(JSON.stringify({mesh: {messages: [{from: 1, to: 2, text: "hi", time: 5, id: 9, mine: true}, {text: 3}, null],
    nodes: {"34": {num: 34, user: {longName: "Alex", shortName: "ALX"}, position: {lat: 40, lon: -99, time: 1}, lastHeard: 7}, "x": 5, "9": {num: "bad"}}}}));
  eq(st.mesh.messages, [{from: 1, to: 2, text: "hi", time: 5, id: 9, mine: true}]);
  eq(Object.keys(st.mesh.nodes), ["34"]);
  eq(st.mesh.nodes["34"].user.longName, "Alex");
});
t("loadStore: saved partner number kept, junk dropped", () => {
  eq(loadStore('{"mesh":{"partner":572662306}}').mesh.partner, 572662306);
  eq(loadStore('{"mesh":{"partner":"x"}}').mesh.partner, null);
});
t("pbI32: a bytes value is 0, not a throw", () => eq(pbI32(pbDecode(pbEncode([[12, "bytes", new Uint8Array([1, 2])]]))[12]), 0));
t("decodePacket: rx_rssi with the wrong wire type does not throw", () => {
  const p = decodePacket(pbEncode([[1, "f32", 5], [12, "bytes", new Uint8Array([1])], [3, "f32", 1]]));
  eq(p.from, 5);
});
t("loadStore: bad mesh becomes empty", () => eq(loadStore('{"mesh":"x"}').mesh, {messages: [], nodes: {}, partner: null}));
t("cleanDetails: keeps good text, caps length, drops junk", () => {
  const d = cleanDetails({lead: {title: "  Sam <b>\"x\"</b> \u{1F600} ", alert: {text: "Peanuts", verify: true}, blood: "A+", rally: 7},
    household: {clinic: "x".repeat(900)}, roadside: "555 0100", sos_contacts: [{name: "Alex", number: "555-0101"}, {name: "no number"}, null, "x"],
    mesh: {me: "Sam", partner: "Alex", partner_node: ""}, radio: [{label: "Ch 1", text: "Family"}, {}], extra: 1});
  eq(d.lead, {title: "Sam <b>\"x\"</b> \u{1F600}", who: "", alert: {text: "Peanuts", verify: true}, blood: {text: "A+"}, rally: {text: ""}});
  eq([d.household.clinic.text.length, d.household.poison, d.extra], [300, "", undefined]);
  eq(d.sos_contacts, [{name: "Alex", number: "555-0101"}, {name: "no number", number: ""}]);
  eq([d.mesh.me, d.radio], ["Sam", [{label: "Ch 1", text: "Family"}]]);
  eq([cleanDetails(null), cleanDetails("x"), cleanDetails([])], [null, null, null]);
  eq(cleanDetails({sos_contacts: Array(99).fill({name: "a", number: "1"})}).sos_contacts.length, 20);
});
t("cleanDetails: a place needs a name, and bad coordinates become none", () => {
  const p = cleanDetails({places: [{name: "Shelter", note: "n", lat: 10.5, lon: 20.5, color: "--safe-green"}, {name: "Bad", lat: 999, lon: 1, color: "red;x"},
    {name: "Half", lat: 5}, {note: "no name"}]}).places;
  eq(p, [{name: "Shelter", note: "n", color: "--safe-green", lat: 10.5, lon: 20.5}, {name: "Bad", note: "", color: "--ice-cyan", lat: null, lon: null},
    {name: "Half", note: "", color: "--ice-cyan", lat: null, lon: null}]);
});
t("mergeChecked: VERIFY stays until the text changes or it's checked", () => {
  const old = {text: "A+", verify: true};
  eq([mergeChecked(old, "A+", false), mergeChecked(old, "A+", true), mergeChecked(old, "B+", false), mergeChecked({text: ""}, "B+", false)],
    [{text: "A+", verify: true}, {text: "A+"}, {text: "B+"}, {text: "B+"}]);
});
t("parseCoords: a typed or pasted pair", () => {
  eq([parseCoords("10.5, -20.25"), parseCoords("10.5 -20.25"), parseCoords(""), parseCoords("somewhere"), parseCoords("99, 200")],
    [{lat: 10.5, lon: -20.25}, {lat: 10.5, lon: -20.25}, null, null, null]);
});
t("backup: round trip, without radio chat", () => {
  const st = loadStore(JSON.stringify({spots: [{name: "Car", lat: 1, lon: 2, acc: 3, time: 4}], tracks: [], mesh: {messages: [{from: 1, to: 2, text: "private words", time: 5, id: 9, mine: true}]}}));
  const txt = makeBackup(st, cleanDetails({lead: {title: "Sam"}}), "2026-01-02T03:04:05Z");
  ok(!txt.includes("private words"), "chat in backup");
  const r = readBackup(txt);
  eq([r.ok, r.data.details.lead.title, r.data.spots], [true, "Sam", [{name: "Car", lat: 1, lon: 2, acc: 3, time: 4}]]);
});
t("backup: other files, damaged ones and newer versions are refused", () => {
  const good = makeBackup(loadStore(null), cleanDetails({}), "x");
  eq([readBackup("{bad").ok, readBackup("[]").ok, readBackup('{"a":1}').ok, readBackup(good.slice(0, -9)).ok, readBackup(good.replace('"v": 1', '"v": 2')).ok, readBackup(good).ok],
    [false, false, false, false, false, true]);
  ok(/newer/.test(readBackup(good.replace('"v": 1', '"v": 2')).error));
});
t("loadStore: details and welcomed are kept, junk isn't", () => {
  eq([loadStore('{"details":{"lead":{"title":"Sam"}},"welcomed":true}').details.lead.title, loadStore('{"welcomed":true}').welcomed], ["Sam", true]);
  eq(["details" in loadStore('{"details":"x"}'), "welcomed" in loadStore("{}")], [false, false]);
});
// --- check my phone ---
const allGood = os => Object.fromEntries(phoneQuestions(os).map(q => [q.id, "good"]));
t("phone check: every question is complete and its id is used once, on both kinds of phone", () => {
  for (const os of ["android", "ios"]) {
    const qs = phoneQuestions(os); eq(new Set(qs.map(q => q.id)).size, qs.length); ok(qs.length >= 7 && qs.length <= 8, qs.length);
    for (const q of qs) for (const k of ["ask", "how", "good", "bad", "title", "fix"]) ok(typeof q[k] === "string" && q[k].length > 1, os + " " + q.id + " " + k);
  }
});
t("phone check: green only when everything was answered good", () => {
  eq(phoneResult("android", allGood("android")).level, "green"); eq(phoneResult("ios", allGood("ios")).level, "green");
  eq(phoneResult("android", {}).level, "yellow");
  eq(phoneResult("android", {...allGood("android"), wifi: "unsure"}).level, "yellow");
});
t("phone check: worst first, and one red makes it red", () => {
  const r = phoneResult("android", {...allGood("android"), update: "bad", control: "bad", wifi: "unsure"});
  eq([r.level, r.issues.map(q => q.id), r.unsure.map(q => q.id), r.checked, r.total], ["red", ["control", "update"], ["wifi"], 7, 8]);
});
t("phone check: anything someone else could have planted carries the watched warning", () =>
  eq(["android", "ios"].map(os => phoneQuestions(os).filter(q => q.watched).map(q => q.id)), [["apps", "control"], ["profile", "sharing"]]));
t("phone check: status line, and it goes stale", () => {
  const day = 86400000, c = {time: 0, os: "android", answers: allGood("android")};
  eq([phoneStatus(null, 5), phoneStatus(c, 5), phoneStatus(c, day), phoneStatus(c, 29 * day), phoneStatus(c, 30 * day)],
    ["Not checked yet", "Checked today: nothing found", "Checked yesterday: nothing found", "Checked 29 days ago: nothing found", "Checked 30 days ago. Time to check again."]);
  eq(phoneStatus({...c, answers: {...c.answers, usb: "bad"}}, 5), "Checked today: 1 to fix");
  eq(phoneStatus({...c, time: 99 * day}, 0), "Checked today: nothing found");
});
t("phone check: a saved check is kept, junk isn't, and backups leave it out", () => {
  const st = loadStore(JSON.stringify({check: {time: 5, os: "ios", answers: {lock: "good", update: "maybe", nope: "bad"}}}));
  eq(st.check, {time: 5, os: "ios", answers: {lock: "good"}});
  for (const c of [null, [], "x", {time: "5", os: "ios", answers: {lock: "good"}}, {time: 5, os: "palm", answers: {lock: "good"}}, {time: 5, os: "ios"}, {time: 5, os: "ios", answers: {}}])
    eq("check" in loadStore(JSON.stringify({check: c})), false);
  ok(!/"check"/.test(makeBackup(st, cleanDetails({}), "x")));
});
t("phone check: iPhone and Android are told apart", () => eq(["Mozilla (iPhone; CPU)", "Mozilla (Linux; Android 16)", ""].map(phoneOs), ["ios", "android", "android"]));
results.push(failed ? failed + " FAILED" : "ALL " + results.length + " PASSED");
document.getElementById("out").textContent = results.join("\n");
