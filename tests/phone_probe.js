// Test-only probe for Check my phone and the phone-trouble steps. Writes JSON into <pre id=phone>. window.__phone = 1 or 2 (second load, same profile).
(function () {
  const checks = [], check = (n, c, d) => checks.push([`phone ${window.__phone}: ${n}`, !!c, d === undefined ? "" : String(d)]);
  const T = id => (document.getElementById(id) || {textContent: "<missing #" + id + ">"}).textContent;
  const shown = id => { const e = document.getElementById(id); return !!e && e.getClientRects().length > 0; };
  const tap = (box, label) => { const b = [...document.querySelectorAll(`#${box} button`)].find(x => x.textContent.includes(label)); if (!b) throw new Error(`no "${label}" in ${box}: ` + T(box)); b.click(); };
  const run = pick => { for (const q of phoneQuestions(phone.os)) tap("phoneBody", ({good: q.good, bad: q.bad, unsure: "Not sure"})[pick(q)]); };
  function first() {
    check("HOME says not checked yet", shown("homePhone") && /Not checked yet/.test(T("homePhone")), T("homePhone"));
    $("homePhone").click();
    check("opens on the first question", shown("phoneOverlay") && /Question 1 of 8/.test(T("phoneSay")), T("phoneSay"));
    tap("phoneBody", "This is an iPhone"); check("can switch to iPhone questions", phone.os === "ios" && /of 7/.test(T("phoneSay")), T("phoneSay"));
    tap("phoneBody", "This is an Android"); tap("phoneBody", "No, it just opens"); tap("phoneBody", "Previous question");
    check("can go back a question", /Question 1 of/.test(T("phoneSay")));
    closePhone(); check("closing halfway saves nothing", !store.check && /Not checked yet/.test(T("homePhone")));
    openPhone(); run(() => "good");
    check("all good is green, with no promise", /nothing wrong in what you checked/.test(T("phoneBody")) && /isn't a promise/.test(T("phoneBody")) && !document.querySelector("#phoneBody .phone-red, #phoneBody .phone-yellow"), T("phoneBody"));
    tap("phoneBody", "Check again"); run(() => "unsure");
    check("all not sure isn't green", /NOT FINISHED/.test(T("phoneBody")) && !document.querySelector("#phoneBody .phone-green"), T("phoneBody"));
    const real = Storage.prototype.setItem; Storage.prototype.setItem = () => { throw new Error("full"); };
    tap("phoneBody", "Check again"); run(() => "good"); Storage.prototype.setItem = real;
    check("a full phone says it couldn't save", /couldn't save/.test(T("phoneSay")), T("phoneSay"));
    tap("phoneBody", "Check again"); run(q => ["update", "apps"].includes(q.id) ? "bad" : "good");
    const b = T("phoneBody");
    check("problems show worst first, with the safety warning", /2 things to fix/.test(b) && b.indexOf("1. There's an app") > 0 && b.indexOf("2. Security updates") > b.indexOf("1. There's an app") && /Don't remove it yet/.test(b), b);
    const o = $("phoneOverlay"); check("nothing runs off the side", o.scrollWidth <= o.clientWidth, o.scrollWidth + ">" + o.clientWidth);
    $("phoneWrong").click();
    check("Something feels wrong opens the phone list", !shown("phoneOverlay") && shown("panicModal") && document.querySelectorAll("#triageOptions .triage-option").length === 6 && /lost or stolen/.test(T("triageOptions")), T("triageOptions"));
    for (const [key, label] of PHONE_BUTTONS) {
      tap("triageOptions", label); check("steps: " + key, shown("triageStepsContainer") && T("triageTitle") === triageFlows()[key].title && document.querySelectorAll("#triageStepsContainer .step-check").length >= 5, T("triageTitle"));
      $("triageBack").click(); check("back from " + key + " returns to the phone list", shown("triageOptions") && /lost or stolen/.test(T("triageOptions")));
    }
    check("being watched: don't remove, use another phone, hotline", /^Don't remove anything yet/.test(triageFlows().watched.steps[0]) && /never touched/.test(triageFlows().watched.steps[1]) && /1-800-799-7233/.test(triageFlows().watched.steps[2]));
    $("triageAll").click(); check("other emergencies are still there", /Power Out/.test(T("triageOptions")) && /Tornado/.test(T("triageOptions")) && !shown("triageAll"));
    tap("triageOptions", "Tornado"); check("tornado steps still work", /inside hallway/.test(T("triageStepsContainer"))); $("triageBack").click(); check("back from tornado is the main list", /Power Out/.test(T("triageOptions")));
    tap("triageOptions", "Phone, Scam"); $("panicClose").click(); $("panicBtn").click(); check("the panic button always starts at the main list", /Power Out/.test(T("triageOptions")));
    $("panicClose").click(); check("HOME shows the result", /Checked today: 2 to fix/.test(T("homePhone")), T("homePhone"));
  }
  window.addEventListener("load", () => {
    try {
      if (window.__phone === 1) first();
      else { check("the result survives a restart", /Checked today: 2 to fix/.test(T("homePhone")), T("homePhone")); $("homePhone").click(); check("and opens on the result", /2 things to fix/.test(T("phoneBody")), T("phoneBody")); }
    } catch (e) { check("probe threw: " + e.message, false, e.stack); }
    const p = document.createElement("pre"); p.id = "phone"; p.textContent = JSON.stringify(checks); document.body.append(p);
  });
})();
