"use strict";
/*
 * Module tests: each describe-block exercises one feature of the app through its
 * real DOM (clicking, typing, submitting) and checks what the user would see
 * and what ends up in localStorage.
 * Fixed "today" = Wednesday 2026-12-16.
 */

const { test, describe, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const { loadApp, tx, same, sleep, TX_KEY, CAT_KEY } = require("./harness");

let app;
afterEach(() => app && app.close());

const click = (el) => el.click();
const monthText = (el) => el.textContent;               // "December2026" (month name + <span>year</span>)

/* ------------------------------------------------------------------ routing */
describe("Router and navigation", () => {
  test("starts on the Dashboard; the other views are hidden", async () => {
    app = await loadApp();
    assert.equal(app.$("#view-dashboard").hidden, false);
    for (const v of ["add", "reports", "categories"]) assert.equal(app.$(`#view-${v}`).hidden, true, v);
    assert.equal(app.document.title, "Dashboard – Budget Tracker");
    assert.equal(app.$('nav a[data-nav="dashboard"]').getAttribute("aria-current"), "page");
  });

  test("changing the hash switches view, page title and the highlighted nav link", async () => {
    app = await loadApp();
    for (const [hash, id, title] of [["#add", "add", "Add Transaction"], ["#reports", "reports", "Reports"], ["#categories", "categories", "Categories"], ["#dashboard", "dashboard", "Dashboard"]]) {
      await app.go(hash);
      assert.equal(app.$(`#view-${id}`).hidden, false, hash);
      assert.equal(app.$$(".view:not([hidden])").length, 1, `only one view visible at ${hash}`);
      assert.equal(app.document.title, `${title} – Budget Tracker`);
      assert.equal(app.$$("nav a[aria-current]").length, 1);
      assert.equal(app.$(`nav a[data-nav="${id}"]`).getAttribute("aria-current"), "page");
    }
  });

  test("an unknown hash falls back to the Dashboard", async () => {
    app = await loadApp({ hash: "#does-not-exist" });
    assert.equal(app.$("#view-dashboard").hidden, false);
  });

  test("opening the page directly on #reports shows Reports", async () => {
    app = await loadApp({ hash: "#reports" });
    assert.equal(app.$("#view-reports").hidden, false);
    assert.equal(app.$("#view-dashboard").hidden, true);
  });

  test("changing view scrolls to the top", async () => {
    app = await loadApp();
    const before = app.w.__scrollCalls;
    await app.go("#add");
    assert.ok(app.w.__scrollCalls > before);
  });
});

/* -------------------------------------------------------------- add: validation */
describe("Add form: validation and live feedback", () => {
  test("submitting an empty form shows errors, saves nothing and focuses the first bad field", async () => {
    app = await loadApp({ hash: "#add" });
    app.type(app.$("#date"), "");                       // clear the default date too
    app.submit(app.$("#tx-form"));
    assert.equal(app.$("#err-amount").textContent, "Enter an amount.");
    assert.equal(app.$("#err-date").textContent, "Pick a date.");
    assert.equal(app.$("#err-category").textContent, "Choose a category.");
    assert.equal(app.$("#amount").getAttribute("aria-invalid"), "true");
    assert.equal(app.document.activeElement, app.$("#amount"));
    assert.equal(app.saved(), null);
  });

  test("amount rules: letters, zero, negative, 3 decimals and too-large values are rejected", async () => {
    app = await loadApp({ hash: "#add" });
    const cases = [
      ["abc", /numbers only/], ["12a", /numbers only/], ["-5", /numbers only/], ["1.234", /numbers only/],
      ["1e3", /numbers only/], ["0", /greater than 0/], ["0.00", /greater than 0/], ["10000000", /under 10,000,000/]
    ];
    for (const [value, expected] of cases) {
      app.type(app.$("#amount"), value);
      assert.match(app.$("#err-amount").textContent, expected, `value "${value}"`);
      assert.ok(app.$("#amount").closest(".field").classList.contains("invalid"));
    }
  });

  test("valid amounts clear the error and show how they will be saved", async () => {
    app = await loadApp({ hash: "#add" });
    for (const [value, hint] of [["25", "HK$25.00"], ["25.5", "HK$25.50"], ["1,250.75", "HK$1,250.75"], ["9999999.99", "HK$9,999,999.99"]]) {
      app.type(app.$("#amount"), value);
      assert.equal(app.$("#err-amount").textContent, "", value);
      assert.equal(app.$("#amount-hint").textContent, `Will be saved as ${hint}`);
      assert.ok(app.$("#amount").closest(".field").classList.contains("valid"));
    }
  });

  test("the date defaults to today; a future date shows a hint; an impossible date is refused", async () => {
    app = await loadApp({ hash: "#add" });
    assert.equal(app.$("#date").value, "2026-12-16");
    assert.equal(app.$("#date-hint").textContent, "Wednesday, 16 December 2026");
    app.type(app.$("#date"), "2027-03-01");
    assert.match(app.$("#date-hint").textContent, /^Future date/);
    assert.equal(app.$("#err-date").textContent, "");
    app.type(app.$("#date"), "2101-01-01");
    assert.match(app.$("#err-date").textContent, /valid date between 2000 and 2100/);
  });

  test("a note over 60 characters is rejected and the counter updates", async () => {
    app = await loadApp({ hash: "#add" });
    app.type(app.$("#note"), "x".repeat(10));
    assert.equal(app.$("#note-count").textContent, "10/60");
    app.type(app.$("#note"), "x".repeat(61));
    assert.equal(app.$("#note-count").textContent, "61/60");
    assert.match(app.$("#err-note").textContent, /60 characters or fewer/);
    app.type(app.$("#note"), "x".repeat(60));
    assert.equal(app.$("#err-note").textContent, "");
  });

  test("switching Income / Expense swaps the category list and keeps a still-valid choice", async () => {
    app = await loadApp({ hash: "#add" });
    const options = () => app.$$("#category option").map((o) => o.value).filter(Boolean);
    assert.ok(options().includes("Food"));
    assert.ok(!options().includes("Salary"));
    app.pickType("income");
    assert.ok(options().includes("Salary"));
    assert.ok(!options().includes("Food"));
    app.choose(app.$("#category"), "Other");
    app.pickType("expense");                              // "Other" exists for both types
    assert.equal(app.$("#category").value, "Other");
  });
});

/* --------------------------------------------------------------- add: saving */
describe("Add form: saving a transaction", () => {
  test("a valid expense is saved with the right fields, shown in the lists and totals, and the form resets (date kept)", async () => {
    app = await loadApp({ hash: "#add" });
    app.addViaForm({ type: "expense", amount: "1,250.5", date: "2026-12-10", category: "Food", note: "  team lunch  " });

    const saved = app.saved();
    assert.equal(saved.length, 1);
    const t = saved[0];
    assert.equal(t.type, "expense");
    assert.equal(t.amount, 1250.5);
    assert.equal(t.category, "Food");
    assert.equal(t.date, "2026-12-10");
    assert.equal(t.note, "team lunch");                   // trimmed
    assert.match(t.id, /^[a-z0-9]+$/);

    same(app.rows("#recent-list").map((r) => [r.category, r.amount]), [["Food", "−HK$1,250.50"]]);
    assert.equal(app.$("#balance").textContent, "-HK$1,250.50");
    assert.deepEqual(app.toasts(), ["Expense of HK$1,250.50 added."]);

    assert.equal(app.$("#amount").value, "");             // fields cleared
    assert.equal(app.$("#note").value, "");
    assert.equal(app.$("#date").value, "2026-12-10");     // date kept for the next entry
    assert.equal(app.$("#category").value, "");
  });

  test("income is saved and raises the balance", async () => {
    app = await loadApp({ hash: "#add" });
    app.addViaForm({ type: "income", amount: "18000", date: "2026-12-01", category: "Salary" });
    assert.equal(app.saved()[0].type, "income");
    assert.equal(app.$("#balance").textContent, "HK$18,000.00");
    assert.equal(app.$("#total-income").textContent, "HK$18,000.00");
    assert.match(app.toasts()[0], /^Income of HK\$18,000.00 added/);
  });

  test("the Latest entries panel shows the 5 most recently added", async () => {
    app = await loadApp({ hash: "#add" });
    for (let i = 1; i <= 7; i++) app.addViaForm({ amount: i, date: "2026-12-01", category: "Food", note: `n${i}` });
    const notes = app.rows("#recent-list").map((r) => r.meta);
    assert.equal(notes.length, 5);
    assert.match(notes[0], /n7$/);
    assert.match(notes[4], /n3$/);
    assert.equal(app.saved().length, 7);
  });

  test("a transaction with HTML in its note is shown as text, not executed", async () => {
    app = await loadApp({ hash: "#add" });
    app.addViaForm({ amount: 5, date: "2026-12-01", category: "Food", note: `<img src=x onerror="window.hacked=1">` });
    await app.go("#dashboard");
    assert.equal(app.$$("#tx-list img").length, 0);
    assert.match(app.$("#tx-list .tx-meta").textContent, /<img src=x/);
    assert.equal(app.w.hacked, undefined);
  });
});

/* ------------------------------------------------------------------ dashboard */
describe("Dashboard: totals, upcoming, filter, pagination", () => {
  const sample = [
    tx("i1", "income", 18000, "2026-12-01", "Salary"),
    tx("e1", "expense", 4500, "2026-12-02", "Bill"),
    tx("e2", "expense", 86.5, "2026-12-10", "Food", "lunch"),
    tx("f1", "income", 18000, "2027-01-05", "Salary"),    // future
    tx("f2", "expense", 300, "2026-12-20", "Bill")        // future
  ];

  test("balance, income and expenses count only up to today; future entries are summarised", async () => {
    app = await loadApp({ transactions: sample });
    assert.equal(app.$("#total-income").textContent, "HK$18,000.00");
    assert.equal(app.$("#total-expense").textContent, "HK$4,586.50");
    assert.equal(app.$("#balance").textContent, "HK$13,413.50");
    assert.equal(app.$("#upcoming").hidden, false);
    assert.equal(app.$("#upcoming").textContent, "2 scheduled entries after today (+HK$18,000.00 income, −HK$300.00 expenses) will count once their date arrives.");
    assert.equal(app.$("#bar-in").style.width.startsWith("79."), true);   // 18000 / 22586.5
  });

  test("the list is newest-date-first and future items are tagged Upcoming", async () => {
    app = await loadApp({ transactions: sample });
    same(app.rows("#tx-list").map((r) => r.id), ["f1", "f2", "e2", "e1", "i1"]);
    assert.equal(app.$$("#tx-list .chip").length, 2);
    assert.equal(app.$("#count").textContent, "5 entries");
  });

  test("a negative balance gets the 'negative' style", async () => {
    app = await loadApp({ transactions: [tx("a", "expense", 50, "2026-12-01", "Food")] });
    assert.ok(app.$("#balance").classList.contains("negative"));
  });

  test("an empty store shows the empty state with a link to add a transaction", async () => {
    app = await loadApp();
    assert.match(app.$("#tx-list .empty").textContent, /Nothing recorded yet/);
    assert.equal(app.$('#tx-list .empty a[href="#add"]') !== null, true);
    assert.equal(app.$("#balance").textContent, "HK$0.00");
    assert.equal(app.$("#upcoming").hidden, true);
  });

  test("filter buttons show only income or only expenses and set aria-pressed", async () => {
    app = await loadApp({ transactions: sample });
    click(app.$('#filters [data-filter="income"]'));
    same(app.rows("#tx-list").map((r) => r.id), ["f1", "i1"]);
    assert.equal(app.$('#filters [data-filter="income"]').getAttribute("aria-pressed"), "true");
    assert.equal(app.$('#filters [data-filter="all"]').getAttribute("aria-pressed"), "false");
    click(app.$('#filters [data-filter="expense"]'));
    same(app.rows("#tx-list").map((r) => r.id), ["f2", "e2", "e1"]);
    click(app.$('#filters [data-filter="all"]'));
    assert.equal(app.rows("#tx-list").length, 5);
  });

  test("filtering with no matches shows a friendly message", async () => {
    app = await loadApp({ transactions: [tx("a", "expense", 5, "2026-12-01", "Food")] });
    click(app.$('#filters [data-filter="income"]'));
    assert.match(app.$("#tx-list .empty").textContent, /No income transactions to show/);
  });

  describe("pagination (10 per page)", () => {
    const many = (n) => Array.from({ length: n }, (_, i) => tx(`t${i + 1}`, "expense", i + 1, `2026-11-${String(i + 1).padStart(2, "0")}`, "Food"));

    test("10 or fewer items: no pager", async () => {
      app = await loadApp({ transactions: many(10) });
      assert.equal(app.$("#tx-pager").hidden, true);
      assert.equal(app.rows("#tx-list").length, 10);
    });

    test("25 items: 3 pages of 10, 10, 5 with working Prev / Next", async () => {
      app = await loadApp({ transactions: many(25) });
      assert.equal(app.$("#tx-pager").hidden, false);
      assert.equal(app.$("#tx-page-info").textContent, "Page 1 of 3");
      assert.equal(app.$("#tx-prev").disabled, true);
      same(app.rows("#tx-list").map((r) => r.id).slice(0, 2), ["t25", "t24"]);

      click(app.$("#tx-next"));
      assert.equal(app.$("#tx-page-info").textContent, "Page 2 of 3");
      assert.equal(app.rows("#tx-list").length, 10);
      assert.equal(app.rows("#tx-list")[0].id, "t15");

      click(app.$("#tx-next"));
      assert.equal(app.$("#tx-page-info").textContent, "Page 3 of 3");
      assert.equal(app.rows("#tx-list").length, 5);
      assert.equal(app.$("#tx-next").disabled, true);

      click(app.$("#tx-prev"));
      assert.equal(app.$("#tx-page-info").textContent, "Page 2 of 3");
    });

    test("filtering while on a late page moves back to the last page that exists", async () => {
      const items = [...many(25), tx("inc", "income", 5, "2026-11-30", "Salary")];
      app = await loadApp({ transactions: items });
      click(app.$("#tx-next")); click(app.$("#tx-next"));
      assert.equal(app.$("#tx-page-info").textContent, "Page 3 of 3");
      click(app.$('#filters [data-filter="income"]'));
      assert.equal(app.rows("#tx-list").length, 1);
      assert.equal(app.$("#tx-pager").hidden, true);
      assert.equal(app.$("#tx-page-info").textContent, "Page 1 of 1");
    });

    test("deleting the only item on the last page steps back a page", async () => {
      app = await loadApp({ transactions: many(11) });
      click(app.$("#tx-next"));
      assert.equal(app.rows("#tx-list").length, 1);
      click(app.$("#tx-list .del"));
      await sleep(320);
      assert.equal(app.$("#tx-page-info").textContent, "Page 1 of 1");
      assert.equal(app.rows("#tx-list").length, 10);
    });
  });
});

/* ------------------------------------------------------------- delete and undo */
describe("Delete with Undo", () => {
  test("delete removes the row and the saved record, scrolls to top and offers Undo", async () => {
    app = await loadApp({ transactions: [tx("a", "expense", 10, "2026-12-01", "Food"), tx("b", "expense", 20, "2026-12-02", "Food")] });
    const scrolls = app.w.__scrollCalls;
    click(app.$('#tx-list .tx[data-id="b"] .del'));
    assert.ok(app.$('#tx-list .tx[data-id="b"]').classList.contains("removing"));
    await sleep(320);
    same(app.saved().map((t) => t.id), ["a"]);
    same(app.rows("#tx-list").map((r) => r.id), ["a"]);
    assert.equal(app.$("#balance").textContent, "-HK$10.00");
    assert.ok(app.w.__scrollCalls > scrolls);
    assert.equal(app.toasts()[0].startsWith("Transaction deleted."), true);
  });

  test("Undo brings the transaction back", async () => {
    app = await loadApp({ transactions: [tx("a", "expense", 10, "2026-12-01", "Food"), tx("b", "expense", 20, "2026-12-02", "Food")] });
    click(app.$('#tx-list .tx[data-id="b"] .del'));
    await sleep(320);
    click(app.$("#toasts .toast button"));
    same(app.saved().map((t) => t.id).sort(), ["a", "b"]);
    same(app.rows("#tx-list").map((r) => r.id), ["b", "a"]);
    assert.equal(app.$("#balance").textContent, "-HK$30.00");
  });

  test("the delete button's accessible name says what it deletes", async () => {
    app = await loadApp({ transactions: [tx("a", "expense", 10, "2026-12-01", "Food")] });
    assert.equal(app.$("#tx-list .del").getAttribute("aria-label"), "Delete Food expense of HK$10.00");
  });
});

/* ------------------------------------------------------------------------ edit */
describe("Edit a transaction", () => {
  const one = [tx("a", "expense", 120.5, "2026-12-05", "Food", "lunch")];

  test("Edit opens the form pre-filled in edit mode", async () => {
    app = await loadApp({ transactions: one });
    click(app.$("#tx-list .edit"));
    await sleep(20);
    assert.equal(app.$("#view-add").hidden, false);
    assert.equal(app.$("#add-title").textContent, "Edit transaction");
    assert.equal(app.$("#submit-btn").textContent, "Save changes");
    assert.equal(app.$("#cancel-btn").hidden, false);
    assert.equal(app.$("#editing-banner").hidden, false);
    assert.equal(app.$("#amount").value, "120.50");
    assert.equal(app.$("#date").value, "2026-12-05");
    assert.equal(app.$("#category").value, "Food");
    assert.equal(app.$("#note").value, "lunch");
    assert.equal(app.$("#type-expense").checked, true);
  });

  test("Saving updates the same record (same id), returns to the Dashboard and confirms", async () => {
    app = await loadApp({ transactions: one });
    click(app.$("#tx-list .edit"));
    await sleep(20);
    app.type(app.$("#amount"), "150");
    app.type(app.$("#date"), "2026-12-06");
    app.type(app.$("#note"), "dinner");
    app.submit(app.$("#tx-form"));
    await sleep(20);

    const saved = app.saved();
    assert.equal(saved.length, 1);
    assert.equal(saved[0].id, "a");
    assert.equal(saved[0].amount, 150);
    assert.equal(saved[0].date, "2026-12-06");
    assert.equal(saved[0].note, "dinner");
    assert.equal(app.w.location.hash, "#dashboard");
    assert.equal(app.$("#view-dashboard").hidden, false);
    assert.equal(app.$("#balance").textContent, "-HK$150.00");
    assert.ok(app.toasts().includes("Changes saved."));
    assert.equal(app.$("#add-title").textContent, "Add a transaction");     // form left edit mode
  });

  test("an edit can change the type and category", async () => {
    app = await loadApp({ transactions: one });
    click(app.$("#tx-list .edit"));
    await sleep(20);
    app.pickType("income");
    app.choose(app.$("#category"), "Interest");
    app.submit(app.$("#tx-form"));
    await sleep(20);
    assert.equal(app.saved()[0].type, "income");
    assert.equal(app.saved()[0].category, "Interest");
  });

  test("an invalid edit is refused and the original is untouched", async () => {
    app = await loadApp({ transactions: one });
    click(app.$("#tx-list .edit"));
    await sleep(20);
    app.type(app.$("#amount"), "oops");
    app.submit(app.$("#tx-form"));
    assert.match(app.$("#err-amount").textContent, /numbers only/);
    assert.equal(app.saved()[0].amount, 120.5);
    assert.equal(app.$("#add-title").textContent, "Edit transaction");
  });

  test("Cancel leaves the data unchanged and goes back", async () => {
    app = await loadApp({ transactions: one });
    click(app.$("#tx-list .edit"));
    await sleep(20);
    app.type(app.$("#amount"), "999");
    click(app.$("#cancel-btn"));
    await sleep(20);
    assert.equal(app.saved()[0].amount, 120.5);
    assert.equal(app.w.location.hash, "#dashboard");
    assert.equal(app.$("#add-title").textContent, "Add a transaction");
    assert.equal(app.$("#amount").value, "");
  });

  test("navigating away mid-edit and returning to Add starts a fresh form", async () => {
    app = await loadApp({ transactions: one });
    click(app.$("#tx-list .edit"));
    await sleep(20);
    await app.go("#reports");
    await app.go("#add");
    assert.equal(app.$("#add-title").textContent, "Add a transaction");
    assert.equal(app.$("#amount").value, "");
  });
});

/* -------------------------------------------------------------------- calendar */
describe("Calendar (on the Dashboard)", () => {
  const data = [
    tx("a", "expense", 100, "2026-12-03", "Food"),
    tx("b", "income", 50, "2026-12-03", "Interest"),
    tx("c", "expense", 20, "2026-12-16", "Bill"),
    tx("d", "income", 400, "2026-11-30", "Salary")
  ];

  test("shows the current month with the right number of days and leading blanks", async () => {
    app = await loadApp({ transactions: data });
    assert.equal(monthText(app.$("#cal-nav .month-label")), "December2026");
    assert.equal(app.$$("#cal-grid .cell[data-date]").length, 31);
    assert.equal(app.$$("#cal-grid .cell.out").length, 2);              // 1 Dec 2026 is a Tuesday
    assert.equal(app.$$("#cal-grid .cal-dow").length, 7);
    assert.equal(app.$('#cal-grid .cell[data-date="2026-12-16"]').classList.contains("today"), true);
  });

  test("month totals include only that month; net is signed", async () => {
    app = await loadApp({ transactions: data });
    assert.equal(app.$("#cal-income").textContent, "HK$50.00");
    assert.equal(app.$("#cal-expense").textContent, "HK$120.00");
    assert.equal(app.$("#cal-net").textContent, "-HK$70.00");
    assert.ok(app.$("#cal-net").classList.contains("negative"));
  });

  test("days with activity show income and expense amounts", async () => {
    app = await loadApp({ transactions: data });
    const cell = app.$('#cal-grid .cell[data-date="2026-12-03"]');
    assert.equal(cell.querySelector(".c-in").textContent, "+50");
    assert.equal(cell.querySelector(".c-out").textContent, "−100");
    assert.equal(app.$('#cal-grid .cell[data-date="2026-12-04"] .c-amts'), null);
    assert.match(cell.getAttribute("aria-label"), /income HK\$50.00, expenses HK\$100.00/);
  });

  test("today is selected by default and its transactions are listed", async () => {
    app = await loadApp({ transactions: data });
    assert.equal(app.$("#cal-grid .cell.sel").dataset.date, "2026-12-16");
    assert.equal(app.$("#day-title").textContent, "Wednesday, 16 December 2026");
    same(app.rows("#day-list").map((r) => r.id), ["c"]);
  });

  test("selecting another day lists that day's transactions and updates the Add button", async () => {
    app = await loadApp({ transactions: data });
    click(app.$('#cal-grid .cell[data-date="2026-12-03"]'));
    assert.equal(app.$("#cal-grid .cell.sel").dataset.date, "2026-12-03");
    same(app.rows("#day-list").map((r) => r.id).sort(), ["a", "b"]);
    assert.equal(app.$("#day-add").textContent, "Add transaction on 3 Dec 2026");
    click(app.$('#cal-grid .cell[data-date="2026-12-10"]'));
    assert.match(app.$("#day-list .empty").textContent, /No transactions on this day/);
  });

  test("previous / next month and 'This month' navigate; leap-year February has 29 days", async () => {
    app = await loadApp({ transactions: data });
    click(app.$('#cal-nav [data-step="-1"]'));
    assert.equal(monthText(app.$("#cal-nav .month-label")), "November2026");
    assert.equal(app.$$("#cal-grid .cell[data-date]").length, 30);
    assert.equal(app.$("#cal-income").textContent, "HK$400.00");
    assert.equal(app.$("#cal-grid .cell.sel").dataset.date, "2026-11-01");   // not the current month: first day selected
    click(app.$('#cal-nav [data-step="1"]')); click(app.$('#cal-nav [data-step="1"]'));
    assert.equal(monthText(app.$("#cal-nav .month-label")), "January2027");
    click(app.$("#cal-nav [data-today]"));
    assert.equal(monthText(app.$("#cal-nav .month-label")), "December2026");
    for (let i = 0; i < 14; i++) click(app.$('#cal-nav [data-step="1"]'));     // Dec 2026 + 14 = Feb 2028
    assert.equal(monthText(app.$("#cal-nav .month-label")), "February2028");
    assert.equal(app.$$("#cal-grid .cell[data-date]").length, 29);
  });

  test("'Add transaction on <date>' opens the form with that date", async () => {
    app = await loadApp({ transactions: data });
    click(app.$('#cal-grid .cell[data-date="2026-12-03"]'));
    click(app.$("#day-add"));
    await sleep(20);
    assert.equal(app.$("#view-add").hidden, false);
    assert.equal(app.$("#date").value, "2026-12-03");
    assert.equal(app.$("#add-title").textContent, "Add a transaction");
  });

  test("a transaction on a future date shows up on its calendar day", async () => {
    app = await loadApp({ hash: "#add" });
    app.addViaForm({ amount: 80, date: "2027-01-20", category: "Bill" });
    await app.go("#dashboard");
    click(app.$('#cal-nav [data-step="1"]'));
    assert.equal(app.$('#cal-grid .cell[data-date="2027-01-20"] .c-out').textContent, "−80");
  });

  test("edit and delete work from the selected-day list", async () => {
    app = await loadApp({ transactions: data });
    click(app.$("#day-list .del"));
    await sleep(320);
    same(app.saved().map((t) => t.id).sort(), ["a", "b", "d"]);
    click(app.$('#cal-grid .cell[data-date="2026-12-03"]'));
    click(app.$('#day-list .tx[data-id="a"] .edit'));
    await sleep(20);
    assert.equal(app.$("#add-title").textContent, "Edit transaction");
    assert.equal(app.$("#amount").value, "100.00");
  });
});

/* --------------------------------------------------------------------- reports */
describe("Reports", () => {
  const data = [
    tx("e1", "expense", 560, "2026-12-12", "Bill"),
    tx("e2", "expense", 120, "2026-12-05", "Food"),
    tx("e3", "expense", 300, "2026-12-20", "Shopping"),
    tx("e4", "expense", 80, "2026-12-06", "Food"),
    tx("i1", "income", 8000, "2026-12-01", "Salary"),
    tx("i2", "income", 150, "2026-12-12", "Interest"),
    tx("n1", "expense", 90, "2026-11-14", "Food"),
    tx("n2", "income", 10025, "2026-11-02", "Salary")
  ];

  test("month summary: income, expenses, net", async () => {
    app = await loadApp({ transactions: data, hash: "#reports" });
    assert.equal(monthText(app.$("#rep-nav .month-label")), "December2026");
    assert.equal(app.$("#rep-income").textContent, "HK$8,150.00");
    assert.equal(app.$("#rep-expense").textContent, "HK$1,060.00");
    assert.equal(app.$("#rep-net").textContent, "+HK$7,090.00");
  });

  test("draws one pie for expenses and one for income, sorted largest first, in category colours", async () => {
    app = await loadApp({ transactions: data, hash: "#reports" });
    const [exp, inc] = app.w.__charts;
    assert.equal(app.w.__charts.length, 2);
    assert.equal(exp.config.type, "pie");
    same(exp.config.data.labels, ["Bill", "Shopping", "Food"]);
    same(exp.config.data.datasets[0].data, [560, 300, 200]);
    same(exp.config.data.datasets[0].backgroundColor, ["#e0a526", "#1fa3b8", "#e8742f"]);
    same(inc.config.data.labels, ["Salary", "Interest"]);
    same(inc.config.data.datasets[0].data, [8000, 150]);
    assert.equal(exp.canvas.id, "exp-pie");
    assert.equal(inc.canvas.id, "inc-pie");
  });

  test("category totals, biggest category and percentages are listed under each chart", async () => {
    app = await loadApp({ transactions: data, hash: "#reports" });
    assert.equal(app.$("#exp-total").textContent, "HK$1,060.00");
    assert.equal(app.$("#exp-note").textContent, "Biggest: Bill (53%)");
    const rows = app.$$("#exp-list li").map((li) => li.textContent.replace(/\s+/g, " ").trim());
    assert.equal(rows[0], "BillHK$560.00 · 52.8%");
    assert.equal(rows[2], "FoodHK$200.00 · 18.9%");
    assert.equal(app.$("#inc-note").textContent, "Biggest: Salary (98%)");
  });

  test("changing the month redraws the charts (old ones destroyed) with that month's data", async () => {
    app = await loadApp({ transactions: data, hash: "#reports" });
    click(app.$('#rep-nav [data-step="-1"]'));
    assert.equal(monthText(app.$("#rep-nav .month-label")), "November2026");
    assert.equal(app.$("#rep-income").textContent, "HK$10,025.00");
    assert.equal(app.$("#rep-expense").textContent, "HK$90.00");
    assert.equal(app.w.__charts.length, 4);
    assert.equal(app.w.__charts[0].destroyed, true);
    assert.equal(app.w.__charts[1].destroyed, true);
    same(app.w.__charts[2].config.data.labels, ["Food"]);
  });

  test("a month with no data shows a message and no chart", async () => {
    app = await loadApp({ transactions: data, hash: "#reports" });
    click(app.$('#rep-nav [data-step="1"]'));                                // January 2027
    assert.equal(app.$("#exp-pie").hidden, true);
    assert.equal(app.$("#inc-pie").hidden, true);
    assert.match(app.$("#exp-box .chart-msg").textContent, /No expenses recorded for January 2027/);
    assert.match(app.$("#inc-box .chart-msg").textContent, /No income recorded for January 2027/);
    assert.equal(app.$("#exp-total").textContent, "HK$0.00");
    click(app.$("#rep-nav [data-today]"));                                   // message is cleared again
    assert.equal(app.$("#exp-box .chart-msg"), null);
    assert.equal(app.$("#exp-pie").hidden, false);
  });

  test("the 'All months' table lists every month with data, newest first, and the current month is highlighted", async () => {
    app = await loadApp({ transactions: data, hash: "#reports" });
    const rows = app.$$("#overview tbody tr");
    same(rows.map((r) => r.querySelector("th").textContent), ["December 2026", "November 2026"]);
    same([...rows[0].querySelectorAll("td")].map((c) => c.textContent), ["HK$8,150.00", "HK$1,060.00", "+HK$7,090.00"]);
    same([...rows[1].querySelectorAll("td")].map((c) => c.textContent), ["HK$10,025.00", "HK$90.00", "+HK$9,935.00"]);
    assert.ok(rows[0].classList.contains("current"));
  });

  test("clicking a month in the table opens that month's report", async () => {
    app = await loadApp({ transactions: data, hash: "#reports" });
    click(app.$('#overview [data-month="2026-11"]'));
    assert.equal(monthText(app.$("#rep-nav .month-label")), "November2026");
    assert.ok(app.$('#overview [data-month="2026-11"]').closest("tr").classList.contains("current"));
  });

  test("without any transactions the table shows a prompt instead", async () => {
    app = await loadApp({ hash: "#reports" });
    assert.match(app.$("#overview .empty").textContent, /Add some transactions/);
  });

  test("if Chart.js is unavailable (offline) the page explains instead of breaking", async () => {
    app = await loadApp({ transactions: data });
    app.w.Chart = undefined;
    await app.go("#reports");
    assert.match(app.$("#exp-box .chart-msg").textContent, /chart library could not load/);
    assert.equal(app.$("#exp-total").textContent, "HK$1,060.00");            // numbers still shown
  });

  test("charts are not drawn while the Reports view is hidden, only when opened", async () => {
    app = await loadApp({ transactions: data });
    assert.equal(app.w.__charts.length, 0);
    await app.go("#reports");
    assert.equal(app.w.__charts.length, 2);
  });
});

/* ------------------------------------------------------------------ categories */
describe("Categories page", () => {
  const rowOf = (type, name) => app.$(`#cat-list-${type} .cat-row[data-name="${name}"]`);
  const names = (type) => app.$$(`#cat-list-${type} .cat-name`).map((i) => i.value);

  test("lists the default categories; 'Other' is locked", async () => {
    app = await loadApp({ hash: "#categories" });
    assert.equal(names("expense").length, 9);
    assert.equal(names("income").length, 3);
    const other = rowOf("expense", "Other");
    assert.equal(other.querySelector(".cat-name").readOnly, true);
    assert.equal(other.querySelector(".del").disabled, true);
    assert.equal(rowOf("expense", "Food").querySelector(".del").disabled, false);
  });

  test("shows how many transactions use each category", async () => {
    app = await loadApp({ hash: "#categories", transactions: [tx("a", "expense", 1, "2026-12-01", "Food"), tx("b", "expense", 1, "2026-12-02", "Food"), tx("c", "expense", 1, "2026-12-03", "Bill")] });
    assert.equal(rowOf("expense", "Food").querySelector(".cat-count").textContent, "2 entries");
    assert.equal(rowOf("expense", "Bill").querySelector(".cat-count").textContent, "1 entry");
    assert.equal(rowOf("expense", "Medical").querySelector(".cat-count").textContent, "0 entries");
  });

  test("adding a category: it appears here, in the Add form, and is saved", async () => {
    app = await loadApp({ hash: "#categories" });
    const form = app.$('.cat-add[data-type="expense"]');
    const [nameEl, colourEl] = form.querySelectorAll("input");
    nameEl.value = "  Pets "; colourEl.value = "#123456";
    app.submit(form);
    assert.ok(names("expense").includes("Pets"));
    assert.equal(nameEl.value, "");
    assert.equal(app.savedCats().find((c) => c.name === "Pets").colour, "#123456");
    assert.ok(app.toasts().includes("Category added."));
    await app.go("#add");
    assert.ok(app.$$("#category option").some((o) => o.value === "Pets"));
  });

  test("adding a duplicate or empty name shows an error and adds nothing", async () => {
    app = await loadApp({ hash: "#categories" });
    const form = app.$('.cat-add[data-type="expense"]');
    const nameEl = form.querySelector("input[type=text]");
    const err = form.nextElementSibling;
    nameEl.value = "food";
    app.submit(form);
    assert.match(err.textContent, /already have a expense category called “food”/);
    assert.equal(names("expense").length, 9);
    nameEl.value = "";
    app.submit(form);
    assert.equal(err.textContent, "Enter a category name.");
    nameEl.value = "x";
    nameEl.dispatchEvent(new app.w.Event("input", { bubbles: true }));       // typing clears the error
    assert.equal(err.textContent, "");
  });

  test("the same name can exist as an income and an expense category", async () => {
    app = await loadApp({ hash: "#categories" });
    const form = app.$('.cat-add[data-type="income"]');
    form.querySelector("input[type=text]").value = "Food";
    app.submit(form);
    assert.ok(names("income").includes("Food"));
  });

  test("renaming updates existing transactions everywhere", async () => {
    app = await loadApp({ hash: "#categories", transactions: [tx("a", "expense", 5, "2026-12-01", "Food")] });
    const input = rowOf("expense", "Food").querySelector(".cat-name");
    app.choose(input, "Groceries");
    assert.ok(names("expense").includes("Groceries"));
    assert.equal(app.saved()[0].category, "Groceries");
    await app.go("#dashboard");
    assert.equal(app.rows("#tx-list")[0].category, "Groceries");
  });

  test("an invalid rename shows an error toast and reverts the field", async () => {
    app = await loadApp({ hash: "#categories" });
    app.choose(rowOf("expense", "Food").querySelector(".cat-name"), "Bill");
    assert.ok(app.toasts().some((t) => /already have/.test(t)));
    assert.ok(names("expense").includes("Food"));
    assert.equal(names("expense").filter((n) => n === "Bill").length, 1);
  });

  test("recolouring is saved and used by the reports", async () => {
    app = await loadApp({ hash: "#categories", transactions: [tx("a", "expense", 5, "2026-12-01", "Food")] });
    app.choose(rowOf("expense", "Food").querySelector(".cat-colour"), "#000000");
    assert.equal(app.savedCats().find((c) => c.type === "expense" && c.name === "Food").colour, "#000000");
    await app.go("#reports");
    same(app.w.__charts[0].config.data.datasets[0].backgroundColor, ["#000000"]);
  });

  test("deleting a used category asks first, then moves its transactions to 'Other'", async () => {
    app = await loadApp({ hash: "#categories", transactions: [tx("a", "expense", 5, "2026-12-01", "Food"), tx("b", "expense", 5, "2026-12-02", "Food")] });
    click(rowOf("expense", "Food").querySelector(".del"));
    assert.match(app.w.__confirmMessages[0], /Delete “Food”\? Its 2 transactions will be moved to “Other”/);
    assert.ok(!names("expense").includes("Food"));
    same(app.saved().map((t) => t.category), ["Other", "Other"]);
    assert.ok(app.toasts().includes("Deleted “Food”. 2 moved to “Other”."));
  });

  test("answering 'Cancel' to the confirmation keeps everything", async () => {
    app = await loadApp({ hash: "#categories", confirmAnswer: false, transactions: [tx("a", "expense", 5, "2026-12-01", "Food")] });
    click(rowOf("expense", "Food").querySelector(".del"));
    assert.ok(names("expense").includes("Food"));
    assert.equal(app.saved()[0].category, "Food");
  });

  test("deleting an unused category needs no confirmation", async () => {
    app = await loadApp({ hash: "#categories" });
    click(rowOf("expense", "Medical").querySelector(".del"));
    assert.equal(app.w.__confirmMessages.length, 0);
    assert.ok(!names("expense").includes("Medical"));
    assert.ok(app.toasts().includes("Deleted “Medical”."));
  });
});

/* ------------------------------------------------------------------ persistence */
describe("Persistence and robustness", () => {
  test("data survives a reload (a new page load reading the same localStorage)", async () => {
    app = await loadApp({ hash: "#add" });
    app.addViaForm({ type: "income", amount: 500, date: "2026-12-02", category: "Salary", note: "bonus" });
    app.pickType("expense");
    const snapshot = { tx: app.w.localStorage.getItem(TX_KEY), cats: app.w.localStorage.getItem(CAT_KEY) };
    app.close();

    app = await loadApp({ rawStorage: { [TX_KEY]: snapshot.tx, ...(snapshot.cats ? { [CAT_KEY]: snapshot.cats } : {}) } });
    same(app.rows("#tx-list").map((r) => [r.category, r.amount]), [["Salary", "+HK$500.00"]]);
    assert.equal(app.$("#balance").textContent, "HK$500.00");
  });

  test("custom categories survive a reload", async () => {
    app = await loadApp({ hash: "#categories" });
    const form = app.$('.cat-add[data-type="expense"]');
    form.querySelector("input[type=text]").value = "Pets";
    app.submit(form);
    const cats = app.w.localStorage.getItem(CAT_KEY);
    app.close();
    app = await loadApp({ rawStorage: { [CAT_KEY]: cats }, hash: "#categories" });
    assert.ok(app.$$("#cat-list-expense .cat-name").some((i) => i.value === "Pets"));
  });

  test("corrupted category data falls back to the defaults", async () => {
    app = await loadApp({ rawStorage: { [CAT_KEY]: "][" }, hash: "#categories" });
    assert.equal(app.$$("#cat-list-expense .cat-row").length, 9);
  });

  test("changes made in another tab (storage event) refresh this tab", async () => {
    app = await loadApp();
    assert.equal(app.rows("#tx-list").length, 0);
    app.w.localStorage.setItem(TX_KEY, JSON.stringify([tx("z", "expense", 7, "2026-12-01", "Food")]));
    app.w.dispatchEvent(new app.w.StorageEvent("storage", { key: TX_KEY }));
    same(app.rows("#tx-list").map((r) => r.id), ["z"]);
  });

  test("storage events for unrelated keys are ignored", async () => {
    app = await loadApp({ transactions: [tx("a", "expense", 7, "2026-12-01", "Food")] });
    app.w.localStorage.setItem(TX_KEY, "[]");
    app.w.dispatchEvent(new app.w.StorageEvent("storage", { key: "something-else" }));
    assert.equal(app.rows("#tx-list").length, 1);
  });

  test("old saved data without a date or note is upgraded on load", async () => {
    app = await loadApp({ transactions: [{ id: "legacy", type: "expense", amount: 12, category: "Food", createdAt: "2026-10-03T09:30:00" }] });
    const t = app.bt.Store.items[0];
    assert.equal(t.date, "2026-10-03");
    assert.equal(t.note, "");
    assert.equal(app.rows("#tx-list")[0].meta, "3 Oct 2026");
  });
});

/* --------------------------------------------------------------- accessibility */
describe("Accessibility basics in the markup", () => {
  test("each view has exactly one heading level-1, except the Dashboard which opens with the balance", async () => {
    app = await loadApp();
    const h1s = Object.fromEntries(["dashboard", "add", "reports", "categories"].map((v) => [v, app.$$(`#view-${v} h1`).length]));
    assert.equal(h1s.add, 1); assert.equal(h1s.reports, 1); assert.equal(h1s.categories, 1);
    assert.equal(h1s.dashboard, 0, "known gap: the Dashboard has no <h1> (documented in the report)");
  });

  test("every form control on the Add page has a label or aria-label", async () => {
    app = await loadApp();
    for (const c of app.$$("#tx-form input, #tx-form select")) {
      const labelled = c.getAttribute("aria-label") || (c.id && app.$(`label[for="${c.id}"]`));
      assert.ok(labelled, `control #${c.id || c.name} has no label`);
    }
  });

  test("validation errors are in role=alert regions tied to their inputs with aria-describedby", async () => {
    app = await loadApp();
    for (const f of ["amount", "date", "category", "note"]) {
      assert.equal(app.$(`#err-${f}`).getAttribute("role"), "alert");
      assert.match(app.$(`#${f}`).getAttribute("aria-describedby"), new RegExp(`err-${f}`));
    }
  });

  test("icon buttons in lists have accessible names and the nav is labelled", async () => {
    app = await loadApp({ transactions: [tx("a", "expense", 10, "2026-12-01", "Food")] });
    for (const b of app.$$("#tx-list button")) assert.ok(b.getAttribute("aria-label"));
    assert.equal(app.$("header nav").getAttribute("aria-label"), "Main");
    assert.equal(app.$("html").lang, "en");
  });
});
