"use strict";
/*
 * Test harness for the Budget Tracker client.
 *
 * It loads the REAL ../client/index.html and ../client/script.js into a jsdom
 * window (a simulated browser), so the tests exercise the shipped code.
 * Nothing in the client folder is modified.
 *
 * What the harness adds (test-only):
 *  - a fixed clock, so "today" is always 2026-12-16 and tests are repeatable;
 *  - a fake Chart.js that records the chart configuration it is given;
 *  - stubs for window.scrollTo and window.confirm (jsdom has no layout);
 *  - window.__bt, a handle to the app's internal helpers, injected just before
 *    the closing "})();" of the script, so unit tests can call them directly.
 */

const fs = require("node:fs");
const path = require("node:path");
const { JSDOM } = require("jsdom");

const CLIENT = path.join(__dirname, "..", "client");
const TX_KEY = "budgetTracker.transactions.v1";
const CAT_KEY = "budgetTracker.categories.v1";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const EXPORTS = [
  "Store", "Cats", "DEFAULT_CATS", "esc", "fmt", "toCents", "sum", "toISO", "today", "parseISO",
  "validDate", "monthOf", "shiftMonth", "monthLabel", "shortDate", "longDate", "isValid", "normalise"
];

/** Build a transaction object the way the app stores it. */
function tx(id, type, amount, date, category, note = "") {
  return { id, type, amount, date, category, note, createdAt: `${date}T08:00:00.000Z` };
}

async function loadApp({
  now = "2026-12-16T12:00:00",   // local time
  transactions,                  // array, stored as JSON
  categories,                    // array, stored as JSON
  rawStorage = {},               // key -> raw string (for corrupted-data tests)
  hash = "",
  confirmAnswer = true
} = {}) {
  const html = fs.readFileSync(path.join(CLIENT, "index.html"), "utf8")
    .replace(/<script\b[^>]*\bsrc=[^>]*><\/script>/g, "")   // CDN + script.js are injected by hand below
    .replace(/<link\b[^>]*>/g, "");                         // fonts / stylesheet are irrelevant without layout

  let src = fs.readFileSync(path.join(CLIENT, "script.js"), "utf8");
  const end = src.lastIndexOf("})();");
  if (end < 0) throw new Error("script.js no longer ends with an IIFE close; update harness.js");
  src = src.slice(0, end) + `window.__bt = { ${EXPORTS.join(", ")} };\n` + src.slice(end);

  const dom = new JSDOM(html, { url: "http://localhost/index.html" + hash, runScripts: "outside-only", pretendToBeVisual: true });
  const w = dom.window;

  if (transactions) w.localStorage.setItem(TX_KEY, JSON.stringify(transactions));
  if (categories) w.localStorage.setItem(CAT_KEY, JSON.stringify(categories));
  for (const [k, v] of Object.entries(rawStorage)) w.localStorage.setItem(k, v);

  /* fixed clock: new Date() and Date.now() return `now`; explicit dates behave normally */
  const RealDate = w.Date;
  const fixed = new RealDate(now).getTime();
  w.Date = class extends RealDate {
    constructor(...a) { if (a.length === 0) super(fixed); else super(...a); }
    static now() { return fixed; }
  };

  /* fake Chart.js */
  w.__charts = [];
  w.Chart = class {
    constructor(canvas, config) { this.canvas = canvas; this.config = config; this.destroyed = false; w.__charts.push(this); }
    destroy() { this.destroyed = true; }
  };

  /* stubs for things jsdom cannot do */
  w.__scrollCalls = 0;
  w.scrollTo = () => { w.__scrollCalls++; };
  w.__confirmMessages = [];
  w.__confirmAnswer = confirmAnswer;
  w.confirm = (msg) => { w.__confirmMessages.push(msg); return w.__confirmAnswer; };

  const loaded = new Promise((r) => w.addEventListener("load", r));
  w.eval(src);
  await loaded;
  await sleep(5);

  const $ = (s, root = w.document) => root.querySelector(s);
  const $$ = (s, root = w.document) => [...root.querySelectorAll(s)];

  const app = {
    w, document: w.document, bt: w.__bt, $, $$, sleep,
    close: () => w.close(),
    /** read what is saved in localStorage */
    saved: (key = TX_KEY) => JSON.parse(w.localStorage.getItem(key) || "null"),
    savedCats: () => JSON.parse(w.localStorage.getItem(CAT_KEY) || "null"),
    /** navigate by hash, like clicking a nav link */
    async go(h) { w.location.hash = h; await sleep(15); },
    /** type into a text/date input (fires "input") */
    type(el, value) { el.value = value; el.dispatchEvent(new w.Event("input", { bubbles: true })); },
    /** pick a <select> option or finish editing a text input (fires "change") */
    choose(el, value) { el.value = value; el.dispatchEvent(new w.Event("change", { bubbles: true })); },
    /** choose the Income / Expense radio */
    pickType(v) { const r = $(`#type-${v}`); r.checked = true; r.dispatchEvent(new w.Event("change", { bubbles: true })); },
    submit(form) { form.requestSubmit(); },
    /** fill the Add form through the UI and submit it */
    addViaForm({ type = "expense", amount, date, category, note = "" }) {
      app.pickType(type);
      app.type($("#amount"), String(amount));
      if (date) app.type($("#date"), date);
      app.choose($("#category"), category);
      app.type($("#note"), note);
      app.submit($("#tx-form"));
    },
    /** text of the <ul> items: "Category | meta | amount" */
    rows: (sel) => $$(`${sel} .tx`).map((li) => ({
      id: li.dataset.id,
      category: $("strong", li).textContent,
      meta: $(".tx-meta", li).textContent,
      amount: $(".amt", li).textContent
    })),
    toasts: () => $$("#toasts .toast").map((t) => t.textContent)
  };
  return app;
}

/** deep-equal that ignores which JS realm (Node vs jsdom) an object/array came from */
const assert = require("node:assert/strict");
const same = (actual, expected, message) =>
  assert.deepStrictEqual(JSON.parse(JSON.stringify(actual === undefined ? null : actual)), expected, message);

module.exports = { loadApp, tx, sleep, same, TX_KEY, CAT_KEY };
