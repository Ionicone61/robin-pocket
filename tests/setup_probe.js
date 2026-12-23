// Test-only probe for the welcome, the details screen and backups. Runs in one browser profile, twice, to prove a reload keeps things.
// window.__setup = {copy: "public" | "family", pass: 1 | 2}. Writes JSON into <pre id=setup>.
(function () {
  const checks = [], check = (n, c, d) => checks.push([`${window.__setup.copy} ${window.__setup.pass}: ${n}`, !!c, d === undefined ? "" : String(d)]);
  const sleep = ms => new Promise(r => setTimeout(r, ms)), T = id => (document.getElementById(id) || {textContent: "<missing #" + id + ">"}).textContent;
  const shown = id => { const e = document.getElementById(id); return !!e && e.getClientRects().length > 0; };
  const type = (id, v) => { const e = $(id); e.value = v; e.dispatchEvent(new Event("input", {bubbles: true})); };
  const file = text => loadBackup({text: async () => text});
  window.confirm = () => true;
  async function publicFirst() {
    check("welcome shows", shown("welcome"));
    check("welcome says the hard parts", /911/.test(T("welcome")) && /may not get through/i.test(T("welcome")) && /locked/i.test(T("welcome")) && /work in progress/i.test(T("welcome")) && /stays on this phone/i.test(T("welcome")) && /United States/.test(T("welcome")), T("welcome"));
    check("the SOS button is above the welcome", $("sosHold").getBoundingClientRect().top < $("welcome").getBoundingClientRect().top);
    goTab("ice");
    check("nothing set reads as not set", /Not set/.test(T("iceCards")) && /alert not set/i.test(T("iceCards")), T("iceCards"));
    startSOS(); await sleep(200);
    check("SOS works with nothing set up", shown("sosOverlay") && /No SOS contacts/.test(T("sosSmsNote")), T("sosSmsNote"));
    stopSOS();
    check("unset name on the radio is honest", meshCfg().me === "Me" && meshCfg().partner === "your partner");
    goTab("home"); $("welcomeSetup").click(); await sleep(100);
    check("setup opens", shown("setupOverlay"));
    type("d_title", 'Sam "S" <b>Lee</b>'); type("d_alert", "Peanut allergy"); type("d_blood", "O-"); type("d_me", "Sam"); type("d_partner", "Alex"); type("d_roadside", "555-010-0123");
    $("contactsAdd").click(); type("contacts_0_name", "Alex"); type("contacts_0_number", "555-010-0199");
    $("placesAdd").click(); type("places_0_name", "Grandma's"); type("places_0_note", "Blue door"); type("places_0_coords", "10.5, 20.5");
    $("placesAdd").click(); type("places_1_name", "Typo"); type("places_1_coords", "10.5");
    $("setupSave").click(); await sleep(100);
    check("a bad location is pointed out, nothing saved", shown("setupOverlay") && /Typo/.test(T("setupMsg")) && !store.details, T("setupMsg"));
    $("places_1_remove").click();
    const real = Storage.prototype.setItem; Storage.prototype.setItem = () => { throw new Error("full"); };
    $("setupSave").click(); await sleep(100);
    check("a full phone keeps the old details and the form", shown("setupOverlay") && /couldn't save/i.test(T("setupMsg")) && !store.details, T("setupMsg"));
    Storage.prototype.setItem = real;
    $("setupSave").click(); await sleep(100);
    check("saving closes setup and the welcome", !shown("setupOverlay") && (goTab("home"), !shown("welcome")));
    check("text stays text", T("iceCards").includes('Sam "S" <b>Lee</b>') && !$("iceCards").querySelector("b"));
    check("card, places and radio use it", /Peanut allergy/.test(T("iceCards")) && /Grandma's/.test(T("placeList")) && meshCfg().me === "Sam" && /Alex/.test(T("radioFind")), T("placeList"));
    startSOS(); await sleep(100); check("SOS text goes to the contact", /Alex/.test(T("sosSmsNote")) && $("sosSms").href.includes("5550100199"), $("sosSms").href); stopSOS();
    const before = localStorage.getItem(STORE_KEY);
    openSetup(); await file("{not a backup"); 
    check("a bad backup is refused and changes nothing", /isn't a Robin backup/.test(T("setupMsg")) && localStorage.getItem(STORE_KEY) === before, T("setupMsg"));
    store.spots.push({name: "Car", lat: 1, lon: 2, acc: 3, time: 4});
    $("setupMsg").textContent = "";
    const b = makeBackup(store, cleanDetails(Object.assign({}, ROBIN, {lead: {title: "From backup"}})), "x");
    await file(b);
    check("a good backup restores", /From backup/.test(T("iceCards")) && store.spots.length === 1, store.spots.length);
    check("saved under its own key", STORE_KEY === "robin.public.v1", STORE_KEY);
  }
  async function family() {
    check("no welcome", !shown("welcome"));
    check("built-in details show", /Built In/.test(T("iceCards")) && /VERIFY/.test(T("iceCards")), T("iceCards"));
    check("the old storage key is kept", STORE_KEY === "robin.v1", STORE_KEY);
    openSetup(); check("the form starts from them", $("d_title").value === "Built In" && $("d_blood").value === "A+");
    type("d_clinic", "New clinic"); $("setupSave").click(); await sleep(100);
    check("unchecked facts keep VERIFY, changed ones lose it", ROBIN.lead.blood.verify === true && !ROBIN.household.clinic.verify);
    openSetup(); $("d_blood_ok").checked = true; $("setupSave").click(); await sleep(100);
    check("a checked fact loses VERIFY", !ROBIN.lead.blood.verify && ROBIN.lead.blood.text === "A+");
    $("sitterToggle").checked = true; $("sitterToggle").dispatchEvent(new Event("change"));
    goTab("ice"); check("sitter mode hides editing", !shown("editDetails"));
  }
  window.addEventListener("load", async () => {
    try {
      const w = window.__setup;
      if (w.pass === 2) check("details survive a restart", w.copy === "public" ? /From backup/.test(T("iceCards")) && !shown("welcome") && store.spots.length === 1 : /New clinic/.test(T("iceCards")), T("iceCards"));
      else if (w.copy === "public") await publicFirst(); else await family();
    } catch (e) { check("probe threw: " + e.message, false, e.stack); }
    const p = document.createElement("pre"); p.id = "setup"; p.textContent = JSON.stringify(checks); document.body.append(p);
  });
})();
