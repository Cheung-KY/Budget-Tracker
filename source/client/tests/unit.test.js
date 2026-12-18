"use strict";
/* Unit tests: helper functions and the two data modules (Store, Cats). */

const { test, describe, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const { loadApp, tx, same, TX_KEY, CAT_KEY } = require("./harness");

/* "today" in every test is 2026-12-16 (fixed clock in harness.js) */

describe("helpers: money", () => {
  let app, bt;
  beforeEach(async () => { app = await loadApp(); bt = app.bt; });
  afterEach(() => app.close());

  test("toCents rounds to whole cents and avoids floating-point drift", () => {
    assert.equal(bt.toCents(19.99), 1999);       // 19.99 * 100 = 1998.9999999999998 in raw JS
    assert.equal(bt.toCents(0.1 + 0.2), 30);
    assert.equal(bt.toCents(1250), 125000);
  });

  test("sum adds only the requested type, in cents", () => {
    const items = [tx("a", "income", 0.1, "2026-12-01", "Salary"), tx("b", "income", 0.2, "2026-12-01", "Salary"), tx("c", "expense", 5, "2026-12-01", "Food")];
    assert.equal(bt.sum(items, "income"), 30);
    assert.equal(bt.sum(items, "expense"), 500);
    assert.equal(bt.sum([], "income"), 0);
  });

  test("fmt formats cents as HK$ with thousands separators and a minus sign", () => {
    assert.equal(bt.fmt(123456), "HK$1,234.56");
    assert.equal(bt.fmt(0), "HK$0.00");
    assert.equal(bt.fmt(-9000), "-HK$90.00");
  });

  test("esc escapes HTML special characters", () => {
    assert.equal(bt.esc(`<img src=x onerror="a('b')">&`), "&lt;img src=x onerror=&quot;a(&#39;b&#39;)&quot;&gt;&amp;");
    assert.equal(bt.esc(42), "42");
  });
});

describe("helpers: dates", () => {
  let app, bt;
  beforeEach(async () => { app = await loadApp(); bt = app.bt; });
  afterEach(() => app.close());

  test("today() uses the (fixed) current date", () => assert.equal(bt.today(), "2026-12-16"));

  test("toISO zero-pads month and day, parseISO reads local dates", () => {
    assert.equal(bt.toISO(new app.w.Date(2026, 0, 5)), "2026-01-05");
    const d = bt.parseISO("2026-03-09");
    same([d.getFullYear(), d.getMonth(), d.getDate()], [2026, 2, 9]);
  });

  test("validDate accepts real dates in 2000-2100, including leap days", () => {
    for (const s of ["2026-12-16", "2000-01-01", "2100-12-31", "2024-02-29"]) assert.equal(bt.validDate(s), true, s);
  });

  test("validDate rejects impossible, out-of-range and badly formatted values", () => {
    for (const s of ["2025-02-29", "2026-02-30", "2026-13-01", "2026-00-10", "1999-12-31", "2101-01-01", "2026-2-3", "", "tomorrow"])
      assert.equal(bt.validDate(s), false, s);
    assert.equal(bt.validDate(null), false);
    assert.equal(bt.validDate(undefined), false);
    assert.equal(bt.validDate(20261216), false);
  });

  test("monthOf returns the YYYY-MM part", () => assert.equal(bt.monthOf("2026-12-16"), "2026-12"));

  test("shiftMonth moves across year boundaries in both directions", () => {
    assert.equal(bt.shiftMonth("2026-12", 1), "2027-01");
    assert.equal(bt.shiftMonth("2026-01", -1), "2025-12");
    assert.equal(bt.shiftMonth("2026-06", 12), "2027-06");
    assert.equal(bt.shiftMonth("2026-03", -13), "2025-02");
    assert.equal(bt.shiftMonth("2026-05", 0), "2026-05");
  });

  test("date labels use en-GB wording", () => {
    assert.equal(bt.shortDate("2026-12-03"), "3 Dec 2026");
    assert.equal(bt.longDate("2026-12-16"), "Wednesday, 16 December 2026");
    assert.equal(bt.monthLabel("2027-01"), "January 2027");
  });
});

describe("Store: loading and validation", () => {
  afterEach(() => app && app.close());
  let app;

  test("an empty or missing store loads as an empty list", async () => {
    app = await loadApp();
    same(app.bt.Store.items, []);
  });

  test("corrupted JSON in localStorage does not crash; the store is empty", async () => {
    app = await loadApp({ rawStorage: { [TX_KEY]: "{not json" } });
    same(app.bt.Store.items, []);
    assert.equal(app.$("#tx-list .empty") !== null, true);
  });

  test("a non-array value is ignored", async () => {
    app = await loadApp({ rawStorage: { [TX_KEY]: '{"a":1}' } });
    same(app.bt.Store.items, []);
  });

  test("isValid rejects records with a bad id, type, amount or category", async () => {
    app = await loadApp();
    const ok = tx("a", "expense", 5, "2026-12-01", "Food");
    assert.equal(app.bt.isValid(ok), true);
    assert.equal(app.bt.isValid({ ...ok, id: 5 }), false);
    assert.equal(app.bt.isValid({ ...ok, type: "transfer" }), false);
    assert.equal(app.bt.isValid({ ...ok, amount: 0 }), false);
    assert.equal(app.bt.isValid({ ...ok, amount: -3 }), false);
    assert.equal(app.bt.isValid({ ...ok, amount: "5" }), false);
    assert.equal(app.bt.isValid({ ...ok, amount: NaN }), false);
    assert.equal(app.bt.isValid({ ...ok, category: undefined }), false);
    assert.ok(!app.bt.isValid(null));
  });

  test("load keeps valid records and silently drops invalid ones", async () => {
    app = await loadApp({ transactions: [tx("a", "expense", 5, "2026-12-01", "Food"), { id: "bad", type: "x", amount: 1, category: "Food" }, null] });
    same(app.bt.Store.items.map((t) => t.id), ["a"]);
  });

  test("normalise fills in a missing date (from createdAt), note and createdAt", async () => {
    app = await loadApp();
    const n = app.bt.normalise({ id: "o", type: "expense", amount: 1, category: "Food", createdAt: "2026-11-05T10:00:00" });
    assert.equal(n.date, "2026-11-05");
    assert.equal(n.note, "");
    const m = app.bt.normalise({ id: "p", type: "expense", amount: 1, category: "Food", date: "not-a-date", createdAt: "garbage" });
    assert.equal(m.date, "2026-12-16");                                  // falls back to "now"
    assert.equal(m.createdAt, new app.w.Date("2026-12-16T12:00:00").toISOString());
  });
});

describe("Store: totals, ordering and persistence", () => {
  let app;
  afterEach(() => app.close());

  test("totals count only transactions dated today or earlier", async () => {
    app = await loadApp({
      transactions: [
        tx("a", "income", 1000, "2026-12-16", "Salary"),   // today: counts
        tx("b", "expense", 250.5, "2026-12-01", "Food"),
        tx("c", "income", 500, "2026-12-17", "Salary"),    // tomorrow: upcoming
        tx("d", "expense", 80, "2027-01-20", "Bill")
      ]
    });
    same(app.bt.Store.totals(), { income: 100000, expense: 25050, balance: 74950 });
    same(app.bt.Store.upcoming(), { count: 2, income: 50000, expense: 8000 });
  });

  test("byDate sorts newest date first, then newest created first", async () => {
    app = await loadApp({
      transactions: [
        { ...tx("old", "expense", 1, "2026-11-01", "Food") },
        { ...tx("new", "expense", 1, "2026-12-10", "Food") },
        { ...tx("same-a", "expense", 1, "2026-12-05", "Food"), createdAt: "2026-12-05T08:00:00.000Z" },
        { ...tx("same-b", "expense", 1, "2026-12-05", "Food"), createdAt: "2026-12-05T09:00:00.000Z" }
      ]
    });
    same(app.bt.Store.byDate().map((t) => t.id), ["new", "same-b", "same-a", "old"]);
  });

  test("add / update / remove / restore all write through to localStorage", async () => {
    app = await loadApp();
    const { Store } = app.bt;
    Store.add(tx("a", "expense", 10, "2026-12-01", "Food"));
    Store.add(tx("b", "income", 20, "2026-12-02", "Salary"));
    same(app.saved().map((t) => t.id), ["b", "a"]);          // newest added first

    Store.update("a", { amount: 12.5, note: "edited" });
    assert.equal(app.saved().find((t) => t.id === "a").amount, 12.5);
    assert.equal(app.saved().find((t) => t.id === "a").note, "edited");

    const removed = Store.remove("a");
    assert.equal(removed.id, "a");
    same(app.saved().map((t) => t.id), ["b"]);
    assert.equal(Store.remove("missing"), undefined);                    // removing an unknown id is harmless

    Store.restore(removed);
    same(app.saved().map((t) => t.id).sort(), ["a", "b"]);
  });

  test("update of an unknown id changes nothing", async () => {
    app = await loadApp({ transactions: [tx("a", "expense", 10, "2026-12-01", "Food")] });
    app.bt.Store.update("nope", { amount: 99 });
    assert.equal(app.saved()[0].amount, 10);
  });
});

describe("Cats: categories", () => {
  let app;
  afterEach(() => app.close());

  test("defaults are created on first run: 3 income + 9 expense, one 'Other' each", async () => {
    app = await loadApp();
    const { Cats } = app.bt;
    assert.equal(Cats.list("income").length, 3);
    assert.equal(Cats.list("expense").length, 9);
    assert.ok(Cats.find("income", "Other"));
    assert.ok(Cats.find("expense", "Other"));
    assert.equal(Cats.colour("expense", "Food"), "#e8742f");
  });

  test("load repairs saved data: drops bad entries and restores a missing 'Other'", async () => {
    app = await loadApp({
      categories: [
        { type: "expense", name: "Food", colour: "#e8742f" },
        { type: "expense", name: "Broken", colour: "red" },            // bad colour
        { type: "savings", name: "X", colour: "#112233" },             // bad type
        { type: "income", name: "", colour: "#112233" }                // empty name
      ]
    });
    const { Cats } = app.bt;
    same(Cats.list("expense").map((c) => c.name).sort(), ["Food", "Other"]);
    same(Cats.list("income").map((c) => c.name), ["Other"]);
  });

  test("colour() falls back to grey for an unknown category", async () => {
    app = await loadApp();
    assert.equal(app.bt.Cats.colour("expense", "No such thing"), "#8a9a9b");
  });

  test("check() validates empty, too long and duplicate names (case-insensitive, per type)", async () => {
    app = await loadApp();
    const { Cats } = app.bt;
    assert.equal(Cats.check("expense", ""), "Enter a category name.");
    assert.equal(Cats.check("expense", "x".repeat(21)), "Keep the name to 20 characters or fewer.");
    assert.match(Cats.check("expense", "food"), /already have a expense category called/);
    assert.equal(Cats.check("expense", "x".repeat(20)), "");
    assert.equal(Cats.check("income", "Food"), "");                    // same name allowed under the other type
    assert.equal(Cats.check("expense", "FOOD", "Food"), "");           // renaming a category to its own name is fine
  });

  test("add() trims, stores and persists; duplicates are refused", async () => {
    app = await loadApp();
    const { Cats } = app.bt;
    assert.equal(Cats.add("expense", "  Pets  ", "#123456"), "");
    same(Cats.find("expense", "Pets"), { type: "expense", name: "Pets", colour: "#123456" });
    assert.ok(app.savedCats().some((c) => c.name === "Pets"));
    assert.match(Cats.add("expense", "pets", "#654321"), /already have/);
    assert.equal(Cats.list("expense").filter((c) => c.name.toLowerCase() === "pets").length, 1);
  });

  test("rename() updates the category and every transaction that uses it", async () => {
    app = await loadApp({ transactions: [tx("a", "expense", 5, "2026-12-01", "Food"), tx("b", "income", 5, "2026-12-01", "Salary"), tx("c", "expense", 5, "2026-12-02", "Food")] });
    const { Cats, Store } = app.bt;
    assert.equal(Cats.rename("expense", "Food", "Groceries"), "");
    assert.equal(Cats.find("expense", "Food"), undefined);
    assert.ok(Cats.find("expense", "Groceries"));
    same(Store.items.map((t) => t.category), ["Groceries", "Salary", "Groceries"]);
    same(app.saved().map((t) => t.category), ["Groceries", "Salary", "Groceries"]);   // persisted too
  });

  test("rename() only touches transactions of the same type", async () => {
    app = await loadApp({ transactions: [tx("a", "income", 5, "2026-12-01", "Other"), tx("b", "expense", 5, "2026-12-01", "Bill")] });
    app.bt.Cats.add("income", "Bill", "#111111");
    app.bt.Store.add(tx("c", "income", 9, "2026-12-02", "Bill"));
    app.bt.Cats.rename("expense", "Bill", "Utilities");
    const byId = Object.fromEntries(app.bt.Store.items.map((t) => [t.id, t.category]));
    assert.equal(byId.b, "Utilities");
    assert.equal(byId.c, "Bill");                                      // the income "Bill" is untouched
  });

  test("rename() refuses 'Other', duplicates and empty names; same name is a no-op", async () => {
    app = await loadApp();
    const { Cats } = app.bt;
    assert.match(Cats.rename("expense", "Other", "Misc"), /cannot be renamed/);
    assert.match(Cats.rename("expense", "Food", "Bill"), /already have/);
    assert.equal(Cats.rename("expense", "Food", "   "), "Enter a category name.");
    assert.equal(Cats.rename("expense", "Food", "Food"), "");
    assert.ok(Cats.find("expense", "Food"));
  });

  test("rename() allows changing only the letter case", async () => {
    app = await loadApp();
    assert.equal(app.bt.Cats.rename("expense", "Food", "FOOD"), "");
    assert.ok(app.bt.Cats.find("expense", "FOOD"));
  });

  test("recolour() persists the new colour", async () => {
    app = await loadApp();
    app.bt.Cats.recolour("expense", "Food", "#000000");
    assert.equal(app.bt.Cats.colour("expense", "Food"), "#000000");
    assert.equal(app.savedCats().find((c) => c.type === "expense" && c.name === "Food").colour, "#000000");
  });

  test("remove() moves that category's transactions to 'Other' and returns how many moved", async () => {
    app = await loadApp({ transactions: [tx("a", "expense", 5, "2026-12-01", "Food"), tx("b", "expense", 5, "2026-12-02", "Food"), tx("c", "expense", 5, "2026-12-03", "Bill")] });
    const { Cats, Store } = app.bt;
    assert.equal(Cats.remove("expense", "Food"), 2);
    assert.equal(Cats.find("expense", "Food"), undefined);
    same(Store.items.map((t) => t.category), ["Other", "Other", "Bill"]);
    same(app.saved().map((t) => t.category), ["Other", "Other", "Bill"]);
  });

  test("remove() never deletes 'Other'", async () => {
    app = await loadApp();
    assert.equal(app.bt.Cats.remove("expense", "Other"), 0);
    assert.ok(app.bt.Cats.find("expense", "Other"));
  });
});
