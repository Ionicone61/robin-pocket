// Test-only probe: drives the real page against tests/fake_radio.js, writes JSON into <pre id=mesh>.
(function () {
  const checks = [];
  const check = (name, cond, detail) => checks.push([name, !!cond, detail === undefined ? "" : String(detail)]);
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const AM = 0x22222222;
  window.__probeSteps = window.__probeSteps || [];
  async function run() {
    const F = window.__fake;
    if (window.__noBluetooth) {
      await sleep(300);
      for (const s of window.__probeSteps.filter(s => s.noBt)) { try { await s.fn({check, sleep, F, AM}); } catch (e) { check(s.name + " threw", false, e.message); } }
      return;
    }
    // Task 3: connect and read the radio
    const okc = await radioConnect(true);
    await sleep(500);
    check("connect resolves true", okc === true, radio.error);
    check("state on", radio.state === "on", radio.state);
    check("config read: ready, my node, firmware", radio.st.ready && radio.st.myNode === 0x11111111 && radio.st.firmware === "2.7.15.fake", JSON.stringify([radio.st.ready, radio.st.myNode, radio.st.firmware]));
    check("partner found", partnerNode(radio.st, ROBIN.mesh || {partner: "Alex"}) === AM);
    check("no settings warnings", settingsWarnings(radio.st, "Alex").length === 0, settingsWarnings(radio.st, "Alex").join("|"));
    // a write goes out and is acked
    const id = await radioText(AM, "probe hello");
    await sleep(600);
    check("text written to radio", F.sent.some(s => s.text === "probe hello" && s.to === AM && s.wantAck));
    check("ack marks delivered", radio.st.outbox[id] && radio.st.outbox[id].status === "delivered", radio.st.outbox[id] && radio.st.outbox[id].status);
    // incoming text arrives through FromNum notify + drain
    F.text(AM, "hello from alex");
    await sleep(400);
    check("incoming text drained", radio.st.messages.some(m => m.text === "hello from alex"));
    for (const s of window.__probeSteps.filter(s => !s.noBt)) { try { await s.fn({check, sleep, F, AM}); } catch (e) { check(s.name + " threw", false, e.stack || e.message); } }
    // refused connection (Meshtastic app holds the radio)
    await radioDisconnect();
    F.refuse = true;
    const bad = await radioConnect(true);
    check("refused connect resolves false", bad === false);
    check("refused connect explains the Meshtastic app", /Meshtastic app/.test(radio.error), radio.error);
    check("refused connect says to tap Disconnect in the app", /tap Disconnect/.test(radio.error), radio.error);
    F.refuse = false;
  }
  window.addEventListener("load", () => setTimeout(() => run().catch(e => check("probe crashed", false, e.stack || e.message)).finally(() => {
    const pre = document.createElement("pre"); pre.id = "mesh"; pre.textContent = JSON.stringify(checks); document.body.appendChild(pre);
  }), 200));
})();

// ---- Task 4: what the user sees and does
(function () {
  const S = window.__probeSteps = window.__probeSteps || [];
  const $ = id => document.getElementById(id);
  const txt = id => ($(id) ? $(id).textContent : "<missing #" + id + ">");
  const visible = id => $(id) && !$(id).classList.contains("hidden") && getComputedStyle($(id)).display !== "none";
  const lastText = F => { const t = F.sent.filter(s => s.text); return t.length ? t[t.length - 1] : {}; };
  S.push({name: "no bluetooth card", noBt: true, fn: async ({check}) => {
    check("no-bt: card says Chrome on Android", /Chrome on Android/.test(txt("radioStatus")), txt("radioStatus"));
    check("no-bt: connect button hidden", !visible("radioConnect"));
    check("no-bt: rest of Robin works (ICE cards)", /Blood Type/.test(document.body.textContent));
  }});
  S.push({name: "card", fn: async ({check}) => {
    check("card: connected and names Alex", /Connected/.test(txt("radioStatus")) && /Alex/.test(txt("radioStatus")), txt("radioStatus"));
    check("card: find button names Alex", /Alex/.test(txt("radioFind")), txt("radioFind"));
    check("card: check-ins enabled", !$("checkin0").disabled);
  }});
  S.push({name: "warning", fn: async ({check}) => {
    radio.st.lora.preset = 0; onMesh();
    check("warning shown for wrong preset", visible("radioWarn") && /LONG_TURBO/.test(txt("radioWarn")), txt("radioWarn"));
    radio.st.lora.preset = 9; onMesh();
    check("warning gone when right", !visible("radioWarn"));
  }});
  S.push({name: "check-in", fn: async ({check, sleep, F, AM}) => {
    $("checkin0").click();
    await sleep(3000);
    const s = lastText(F);
    check("check-in goes to the family channel with location", s.to === BROADCAST && s.channel === 0 && s.wantAck && /^I'm OK\. At 40\.85880,-99\.13420\.$/.test(s.text || ""), JSON.stringify(s));
  }});
  S.push({name: "chat", fn: async ({check, sleep, F, AM}) => {
    $("radioOpen").click();
    await sleep(300);
    check("radio screen opens", $("radioOverlay").classList.contains("active"));
    $("chatInput").value = "probe chat line";
    $("chatSend").click();
    await sleep(3000);
    check("chat line sent straight to Alex", lastText(F).text === "probe chat line" && lastText(F).to === AM);
    check("chat shows the line", /probe chat line/.test(txt("chatList")));
    check("chat shows delivered tick", /\u2713\u2713/.test(txt("chatList")), txt("chatList").slice(-200));
    check("check-in appears in chat", /I'm OK\./.test(txt("chatList")));
    check("people list has Alex with battery", /Alex/.test(txt("peopleList")) && /78%/.test(txt("peopleList")), txt("peopleList"));
    check("radio info shows preset and region", /LONG_TURBO/.test(txt("radioInfo")) && /US/.test(txt("radioInfo")) && /91%/.test(txt("radioInfo")), txt("radioInfo"));
    $("radioClose").click();
    await sleep(100);
    const saved = JSON.parse(localStorage.getItem("robin.v1") || "{}");
    check("chat saved on the phone", saved.mesh && saved.mesh.messages.some(m => m.text === "probe chat line"));
  }});
  S.push({name: "find", fn: async ({check, sleep}) => {
    $("radioFind").click();
    await sleep(2500);
    check("find opens the arrow screen", $("navOverlay").classList.contains("active"));
    check("find names Alex", /Alex/.test(txt("navSay")), txt("navSay"));
    check("find shows a distance", /mi|ft|m\b/.test(txt("navDist")) && txt("navDist") !== "\u2014", txt("navDist"));
    $("navClose").click();
    await sleep(100);
    check("spot picker back after close", !$("navPick").classList.contains("hidden"));
  }});
  S.push({name: "incoming sos", fn: async ({check, sleep, F, AM}) => {
    F.shout(AM, "SOS from Alex (Robin): I need help. I'm at 40.87000,-99.12000 (+/-9m, GPS 9:41PM). Map: https://maps.google.com/?q=40.87000,-99.12000");
    await sleep(1500);
    check("alarm opens", $("meshAlarm").classList.contains("active"));
    check("alarm names Alex", /ALEX/i.test(txt("alarmTitle")), txt("alarmTitle"));
    check("alarm shows distance", /mi|ft/.test(txt("alarmLoc")), txt("alarmLoc"));
    $("alarmSeen").click();
    await sleep(1500);
    check("I see it replies on the family channel", /^SOS seen by Sam\./.test(lastText(F).text || "") && lastText(F).to === BROADCAST && lastText(F).wantAck, JSON.stringify(lastText(F)));
    check("I see it says a radio passed it on, not delivered", /passed it on/.test(txt("alarmSeen")) && !/delivered/i.test(txt("alarmSeen")), txt("alarmSeen"));
    F.shout(AM, "SOS cancelled: I'm OK.");
    await sleep(800);
    check("cancel shows on the alarm", /cancel/i.test(txt("alarmText")) || /OK/.test(txt("alarmSay")), txt("alarmSay") + " | " + txt("alarmText"));
    $("alarmClose").click();
    await sleep(100);
    check("alarm closes", !$("meshAlarm").classList.contains("active"));
  }});
  S.push({name: "mesh sos", fn: async ({check, sleep, F, AM}) => {
    F.noAck = true;
    const before = F.sent.length;
    await startSOS();
    await sleep(1500);
    const sosTexts = () => F.sent.slice(before).filter(s => /^SOS from Sam \(Robin\)/.test(s.text || ""));
    check("SOS goes out on the family channel", sosTexts().length === 1 && sosTexts()[0].to === BROADCAST && sosTexts()[0].channel === 0 && sosTexts()[0].wantAck, JSON.stringify(F.sent.slice(before)));
    check("SOS screen says sending", /sending/i.test(txt("sosMesh")), txt("sosMesh"));
    F.drop();
    await sleep(500);
    check("SOS screen says radio lost", /lost/i.test(txt("sosMesh")), txt("sosMesh"));
    await sleep(14000);
    check("reconnected by itself", radio.state === "on", radio.state);
    check("SOS resent right after reconnect", sosTexts().length >= 2, sosTexts().length);
    F.noAck = false;
    await sleep(66000);
    check("a relay shows as passed on", /repeated it/i.test(txt("sosMesh")), txt("sosMesh"));
    const relayed = sosTexts().length;
    await sleep(66000);
    check("a relay alone does not stop the SOS repeating", sosTexts().length > relayed, sosTexts().length + " vs " + relayed);
    F.text(0x33333333, "SOS seen by Hiker.");
    F.shout(0x33333333, "SOS seen by Hiker.", 1);
    await sleep(800);
    check("a 'seen' from outside the family channel does not count", !/saw it/i.test(txt("sosMesh")), txt("sosMesh"));
    F.shout(0x44444444, "SOS seen by Basecamp. I'm at 40.86000,-99.13000.");
    await sleep(800);
    check("any family radio's 'seen' counts and is named", /Basecamp saw it/.test(txt("sosMesh")), txt("sosMesh"));
    const n0 = F.sent.length, t0 = sosTexts().length;
    await sleep(125000);
    check("seen stops the SOS repeating", sosTexts().length === t0, sosTexts().length + " vs " + t0);
    check("positions keep going to the family channel after seen", F.sent.slice(n0).some(r => r.pos && r.to === BROADCAST), JSON.stringify(F.sent.slice(n0)));
    stopSOS();
    await sleep(3000);
    check("stop sends cancel to the family channel", lastText(F).text === "SOS cancelled: I'm OK." && lastText(F).to === BROADCAST, JSON.stringify(lastText(F)));
  }});
})();

// ---- review fixes
(function () {
  const S = window.__probeSteps;
  const $ = id => document.getElementById(id);
  const txt = id => ($(id) ? $(id).textContent : "<missing #" + id + ">");
  const sosOut = (F, from) => F.sent.slice(from).filter(r => /^SOS from Sam/.test(r.text || ""));
  const cancels = (F, from) => F.sent.slice(from).filter(r => r.text === "SOS cancelled: I'm OK.");
  S.push({name: "alarm send failure", fn: async ({check, sleep, F, AM}) => {
    F.text(AM, "SOS from Alex (Robin): I need help. Location unknown right now (no GPS fix). Sent 9:41PM.");
    await sleep(1200);
    F.failWrites = true;
    $("alarmSeen").click();
    await sleep(1500);
    check("I see it says nothing confirmed when the write fails", /No radio confirmed/.test(txt("alarmSeen")), txt("alarmSeen"));
    check("a failed write marks the radio lost", radio.state !== "on", radio.state);
    F.failWrites = false;
    $("alarmClose").click();
    await sleep(14000);
    check("back on after write failure", radio.state === "on", radio.state);
  }});
  S.push({name: "garbage frame", fn: async ({check, sleep, F, AM}) => {
    const bad = pbEncode([[2, "msg", pbEncode([[1, "f32", AM], [12, "bytes", new Uint8Array([1, 2])]])]]);
    F.injectMany([bad, F.packet(AM, 0x11111111, 1, new TextEncoder().encode("after garbage"))]);
    await sleep(800);
    check("a bad frame does not strand the next one", radio.st.messages.some(m => m.text === "after garbage"));
  }});
  S.push({name: "drop during setup", fn: async ({check, sleep, F}) => {
    F.dropAfterReads = 2;
    F.drop();
    await sleep(100);
    const r = await radioConnect(false);
    check("connect that drops mid-setup is not 'on'", r === false && radio.state !== "on", r + " " + radio.state);
    F.dropAfterReads = null;
    await sleep(14000);
    check("retries and comes back on", radio.state === "on", radio.state);
  }});
  S.push({name: "this is partner", fn: async ({check, sleep, F, AM}) => {
    F.inject(pbEncode([[4, "msg", pbEncode([[1, "v", 0x33333333], [2, "msg", pbEncode([[2, "str", "Hiker"], [3, "str", "HK"]])]])]]));
    await sleep(500);
    $("radioOpen").click();
    await sleep(300);
    const btn = Array.from(document.querySelectorAll("#peopleList button")).find(b => b.closest(".person").textContent.includes("Hiker"));
    check("people list offers 'This is Alex'", btn && /This is Alex/.test(btn.textContent));
    if (btn) btn.click();
    await sleep(300);
    check("tap sets the partner", partnerNum() === 0x33333333, partnerNum());
    check("partner choice is saved", JSON.parse(localStorage.getItem("robin.v1")).mesh.partner === 0x33333333);
    const back = Array.from(document.querySelectorAll("#peopleList button")).find(b => b.closest(".person").textContent.includes("Alex"));
    if (back) back.click();
    await sleep(300);
    check("can switch back", partnerNum() === AM, partnerNum());
    $("radioClose").click();
  }});
  S.push({name: "stop during first write", fn: async ({check, sleep, F}) => {
    const n0 = F.sent.length;
    F.writeDelay = 2000;
    startSOS();
    await sleep(100);
    stopSOS();
    await sleep(8000);
    F.writeDelay = 0;
    check("instant stop still sends the cancel", sosOut(F, n0).length >= 1 && cancels(F, n0).length >= 1, JSON.stringify(F.sent.slice(n0).map(r => r.text)));
  }});
  S.push({name: "stop while lost", fn: async ({check, sleep, F}) => {
    const n0 = F.sent.length;
    await startSOS();
    await sleep(1500);
    F.drop();
    await sleep(300);
    stopSOS();
    check("no cancel while lost", cancels(F, n0).length === 0);
    await sleep(14000);
    check("cancel sent once the radio is back", cancels(F, n0).length >= 1, JSON.stringify(F.sent.slice(n0).map(r => r.text)));
  }});
  S.push({name: "sos from another family radio", fn: async ({check, sleep, F}) => {
    F.shout(0x44444444, "SOS from Alex (Robin): I need help. Location unknown right now (no GPS fix). Sent 9:41PM.");
    await sleep(800);
    check("an SOS from a radio that isn't the partner's opens the alarm", $("meshAlarm").classList.contains("active"));
    F.shout(0x44444444, "SOS cancelled: I'm OK.");
    await sleep(800);
    $("alarmClose").click();
  }});
  S.push({name: "two sos calls at once", fn: async ({check, sleep, F, AM}) => {
    startSOS();
    await sleep(1500);
    F.shout(AM, "SOS from Alex (Robin): I need help. Location unknown right now (no GPS fix). Sent 9:41PM.");
    await sleep(800);
    F.shout(0x44444444, "SOS seen by Basecamp.");
    await sleep(800);
    check("with two SOS calls, an unclear 'seen' does not stop mine", !/saw it/.test(txt("sosMesh")), txt("sosMesh"));
    F.shout(AM, "SOS seen by Alex.");
    await sleep(800);
    check("the other caller's 'seen' can only mean mine", /Alex saw it/.test(txt("sosMesh")), txt("sosMesh"));
    F.shout(AM, "SOS cancelled: I'm OK.");
    await sleep(500);
    $("alarmClose").click(); stopSOS();
    await sleep(800);
  }});
  S.push({name: "public channel", fn: async ({check, sleep, F, AM}) => {
    const keep = F.channel;
    check("no channel warning on a private channel", !/public/.test(txt("radioWarn")), txt("radioWarn"));
    F.channel = {name: "", psk: new Uint8Array([1])};
    F.drop();
    await sleep(14000);
    check("public channel warning on the card", radio.state === "on" && /public/.test(txt("radioWarn")), txt("radioWarn"));
    const n0 = F.sent.length;
    startSOS();
    await sleep(1500);
    check("SOS still goes out on a public channel", sosOut(F, n0).length === 1);
    F.shout(0x33333333, "SOS seen by Hiker.");
    await sleep(800);
    check("a stranger on the public channel does not stop the SOS", !/saw it/.test(txt("sosMesh")), txt("sosMesh"));
    F.shout(AM, "SOS seen by Alex.");
    await sleep(800);
    check("the partner still counts on a public channel", /Alex saw it/.test(txt("sosMesh")), txt("sosMesh"));
    stopSOS();
    F.channel = keep;
    F.drop();
    await sleep(14000);
    check("warning clears once the channel is private", radio.state === "on" && !/public/.test(txt("radioWarn")), txt("radioWarn"));
    check("the channel key is never kept", !JSON.stringify(radio.st).includes("7,7,7") && !JSON.stringify(radio.st).includes("FakeFam") && !/FakeFam/.test(localStorage.getItem("robin.v1")));
  }});
  S.push({name: "radio's 2 second rule", fn: async ({check, sleep, F}) => {
    await sleep(60000);
    const n0 = F.sent.length, r0 = F.refused.length;
    radioText(BROADCAST, "just before");
    await sleep(200);
    startSOS();
    await sleep(6000);
    check("an SOS right after another text still goes out within seconds", sosOut(F, n0).length === 1, JSON.stringify([F.sent.slice(n0).map(r => r.text), F.refused.length - r0]));
    stopSOS();
    await sleep(6000);
    check("no text was sent too fast for the radio", F.refused.length === r0, F.refused.length - r0);
    await sleep(60000);
  }});
  S.push({name: "quick stop", fn: async ({check, sleep, F}) => {
    const n0 = F.sent.length;
    startSOS();
    await sleep(500);
    stopSOS();
    await sleep(6000);
    check("a cancel right after the SOS is really sent", cancels(F, n0).length >= 1, JSON.stringify(F.sent.slice(n0).map(r => r.text)));
    await sleep(60000);
    check("the cancel is sent three times", cancels(F, n0).length === 3, cancels(F, n0).length);
  }});
  S.push({name: "new sos stops old cancels", fn: async ({check, sleep, F}) => {
    startSOS(); await sleep(500); stopSOS(); await sleep(5000);
    startSOS(); await sleep(3000);
    const n1 = F.sent.length;
    await sleep(50000);
    check("a new SOS stops the old cancel repeating", cancels(F, n1).length === 0, cancels(F, n1).length);
    stopSOS();
    await sleep(60000);
  }});
  S.push({name: "refused sos", fn: async ({check, sleep, F}) => {
    const n0 = F.sent.length;
    F.refuseTexts = 1;
    startSOS();
    await sleep(1500);
    check("a refused SOS says so", /refused/i.test(txt("sosMesh")), txt("sosMesh"));
    await sleep(14000);
    check("a refused SOS is sent again in seconds, not a minute", sosOut(F, n0).length === 1, sosOut(F, n0).length);
    stopSOS();
    await sleep(60000);
  }});
  S.push({name: "sos text fails, position would not", fn: async ({check, sleep, F}) => {
    const n0 = F.sent.length;
    startSOS();
    await sleep(3000);
    F.failTexts = true;
    await sleep(75000);
    const firstPos = F.sent.slice(n0).filter(r => r.pos).length;
    check("a position never goes out in place of a failed SOS text", firstPos === 0, firstPos);
    F.failTexts = false;
    await sleep(30000);
    check("the SOS text goes out once the radio takes it", sosOut(F, n0).length >= 2, sosOut(F, n0).length);
    stopSOS();
    await sleep(60000);
  }});
  S.push({name: "cancel write fails", fn: async ({check, sleep, F}) => {
    const n0 = F.sent.length;
    startSOS();
    await sleep(3000);
    F.failWrites = true;
    stopSOS();
    await sleep(4000);
    F.failWrites = false;
    await sleep(60000);
    check("a cancel whose write failed is sent once the radio is back", cancels(F, n0).length === 3, cancels(F, n0).length);
  }});
  S.push({name: "replies on the sos screen", fn: async ({check, sleep, F}) => {
    startSOS();
    await sleep(3000);
    check("no old reply on a new SOS", txt("sosReply") === "", txt("sosReply"));
    F.shout(0x44444444, "On my way.");
    await sleep(500);
    check("a message shows on the SOS screen", /On my way\./.test(txt("sosReply")), txt("sosReply"));
    F.shout(0x33333333, "SOS seen by Hiker.", 1);
    await sleep(500);
    check("an unconfirmed 'seen' shows too, and says the SOS goes on", /SOS seen by Hiker/.test(txt("sosReply")) && /still sending/i.test(txt("sosReply")) && !sos.mesh.seen, txt("sosReply"));
    F.shout(0x44444444, "SOS seen by Basecamp.");
    await sleep(500);
    check("a family 'seen' still counts", sos.mesh.seen && /Basecamp saw it/.test(txt("sosMesh")), txt("sosMesh"));
    stopSOS();
    await sleep(60000);
  }});
  S.push({name: "sos while the app is hidden", fn: async ({check, sleep, F, AM}) => {
    const shown = [], real = {show: phoneNote.show, state: phoneNote.state, hidden: phoneNote.hidden};
    phoneNote.show = async (title, o) => { shown.push(Object.assign({title}, o)); };
    phoneNote.state = () => "granted"; phoneNote.hidden = () => true;
    const sosText = "SOS from Alex (Robin): I need help. I'm at 40.87000,-99.12000 (+/-9m, GPS 9:41PM). Map: https://maps.google.com/?q=40.87000,-99.12000";
    F.shout(AM, sosText); await sleep(500);
    check("a hidden app posts a phone alert", shown.length === 1 && /SOS/.test(shown[0].title) && /Alex/.test(shown[0].title), JSON.stringify(shown));
    check("it stays up, sounds again on each repeat, and vibrates", shown[0] && shown[0].requireInteraction && shown[0].renotify && shown[0].tag === "sos" && shown[0].vibrate.length > 2, JSON.stringify(shown[0]));
    check("no location on the lock screen", !/40\.8/.test(JSON.stringify(shown)), JSON.stringify(shown));
    F.shout(AM, sosText); await sleep(500);
    check("a repeated SOS alerts again", shown.length === 2, shown.length);
    F.shout(AM, "SOS cancelled: I'm OK."); await sleep(500);
    check("a cancel replaces the alert, quietly", shown.length === 3 && /cancelled/i.test(shown[2].title) && shown[2].tag === "sos" && shown[2].silent && !shown[2].renotify, JSON.stringify(shown[2]));
    closeAlarm();
    phoneNote.hidden = () => false; F.shout(AM, sosText); await sleep(500);
    check("no phone alert while Robin is on screen", shown.length === 3, shown.length);
    closeAlarm();
    phoneNote.state = () => "default"; renderRadio();
    check("it offers to turn alerts on, and warns about a sleeping phone", !$("alertsBox").classList.contains("hidden") && !$("alertsOn").classList.contains("hidden") && /may not wake/i.test(txt("alertsNote")), txt("alertsNote"));
    phoneNote.state = () => "granted"; renderRadio();
    check("the sleeping-phone warning stays after alerts are on", $("alertsOn").classList.contains("hidden") && /may not wake/i.test(txt("alertsNote")), txt("alertsNote"));
    phoneNote.state = () => "denied"; renderRadio();
    check("blocked alerts say how to fix it", /blocked/i.test(txt("alertsNote")), txt("alertsNote"));
    Object.assign(phoneNote, real); renderRadio();
    F.shout(AM, "SOS cancelled: I'm OK."); await sleep(60000);
  }});
})();
