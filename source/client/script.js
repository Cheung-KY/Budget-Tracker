(() => {
  "use strict";

  /* ================= Helpers ================= */
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
  const money = new Intl.NumberFormat("en-HK", { style: "currency", currency: "HKD" });
  const compact = new Intl.NumberFormat("en-HK", { notation: "compact", maximumFractionDigits: 1 });
  const fmt = (cents) => money.format(cents / 100);
  const toCents = (n) => Math.round(n * 100);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const sum = (items, type) => items.reduce((a, t) => (t.type === type ? a + toCents(t.amount) : a), 0);

  /* ---- dates (all stored as local "YYYY-MM-DD" strings) ---- */
  const pad = (n) => String(n).padStart(2, "0");
  const toISO = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const today = () => toISO(new Date());
  const parseISO = (iso) => { const [y, m, d] = iso.split("-").map(Number); return new Date(y, m - 1, d); };
  const monthOf = (iso) => iso.slice(0, 7);
  const validDate = (s) => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && toISO(parseISO(s)) === s && s >= "2000-01-01" && s <= "2100-12-31";
  const shortDate = (iso) => parseISO(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
  const longDate = (iso) => parseISO(iso).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  const monthLabel = (ym) => { const [y, m] = ym.split("-").map(Number); return new Date(y, m - 1, 1).toLocaleDateString("en-GB", { month: "long", year: "numeric" }); };
  const monthLabelHtml = (ym) => { 
  const [y, m] = ym.split("-").map(Number); 
  const d = new Date(y, m - 1, 1); 
  return `${d.toLocaleDateString("en-GB", { month: "long" })}<span>${d.getFullYear()}</span>`; };
  const shiftMonth = (ym, delta) => { const [y, m] = ym.split("-").map(Number); const d = new Date(y, m - 1 + delta, 1); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`; };

  /* ================= Categories (customisable, saved in localStorage) ================= */
  const CAT_KEY = "budgetTracker.categories.v1";
  const FALLBACK_COLOUR = "#8a9a9b";
  const DEFAULT_CATS = [
    { type: "income", name: "Salary", colour: "#14855a" },
    { type: "income", name: "Interest", colour: "#5bb98b" },
    { type: "income", name: "Other", colour: FALLBACK_COLOUR },
    { type: "expense", name: "Bill", colour: "#e0a526" },
    { type: "expense", name: "Donation", colour: "#d9648a" },
    { type: "expense", name: "Education", colour: "#3340c9" },
    { type: "expense", name: "Entertainment", colour: "#8b5cd6" },
    { type: "expense", name: "Food", colour: "#e8742f" },
    { type: "expense", name: "Medical", colour: "#c8452f" },
    { type: "expense", name: "Shopping", colour: "#1fa3b8" },
    { type: "expense", name: "Transportation", colour: "#5a7184" },
    { type: "expense", name: "Other", colour: FALLBACK_COLOUR }
  ];

  const Cats = {
    items: [],
    load() {
      try {
        const p = JSON.parse(localStorage.getItem(CAT_KEY) || "[]");
        this.items = (Array.isArray(p) ? p : []).filter((c) =>
          c && (c.type === "income" || c.type === "expense") && typeof c.name === "string" && c.name && /^#[0-9a-f]{6}$/i.test(c.colour));
      } catch { this.items = []; }
      if (!this.items.length) this.items = DEFAULT_CATS.map((c) => ({ ...c }));
      for (const type of ["income", "expense"]) {
        if (!this.find(type, "Other")) this.items.push({ type, name: "Other", colour: FALLBACK_COLOUR });
      }
    },
    save() { try { localStorage.setItem(CAT_KEY, JSON.stringify(this.items)); } catch { toast("Could not save categories. Browser storage is full or blocked.", { error: true }); } },
    list(type) { return this.items.filter((c) => c.type === type); },
    find(type, name) { return this.items.find((c) => c.type === type && c.name === name); },
    colour(type, name) { const c = this.find(type, name); return c ? c.colour : FALLBACK_COLOUR; },
    check(type, name, except) {
      if (!name) return "Enter a category name.";
      if (name.length > 20) return "Keep the name to 20 characters or fewer.";
      if (this.items.some((c) => c.type === type && c.name !== except && c.name.toLowerCase() === name.toLowerCase()))
        return `You already have a ${type} category called “${name}”.`;
      return "";
    },
    add(type, rawName, colour) {
      const name = rawName.trim();
      const err = this.check(type, name);
      if (err) return err;
      this.items.push({ type, name, colour });
      this.save();
      return "";
    },
    rename(type, oldName, rawName) {
      const name = rawName.trim();
      if (name === oldName) return "";
      if (oldName === "Other") return "The “Other” category cannot be renamed.";
      const err = this.check(type, name, oldName);
      if (err) return err;
      this.find(type, oldName).name = name;
      Store.items.forEach((t) => { if (t.type === type && t.category === oldName) t.category = name; });
      this.save(); Store.save();
      return "";
    },
    recolour(type, name, colour) { const c = this.find(type, name); if (c) { c.colour = colour; this.save(); } },
    remove(type, name) {
      if (name === "Other") return 0;
      this.items = this.items.filter((c) => !(c.type === type && c.name === name));
      let moved = 0;
      Store.items.forEach((t) => { if (t.type === type && t.category === name) { t.category = "Other"; moved++; } });
      this.save(); Store.save();
      return moved;
    }
  };

  /* ================= Transactions (localStorage) ================= */
  const KEY = "budgetTracker.transactions.v1";
  const isValid = (t) =>
    t && typeof t.id === "string" && (t.type === "income" || t.type === "expense") &&
    Number.isFinite(t.amount) && t.amount > 0 && typeof t.category === "string";
  const normalise = (t) => {
    const created = new Date(t.createdAt);
    const createdAt = isNaN(created) ? new Date().toISOString() : created.toISOString();
    return { ...t, note: typeof t.note === "string" ? t.note : "", createdAt, date: validDate(t.date) ? t.date : toISO(new Date(createdAt)) };
  };

  const Store = {
    items: [],
    load() {
      try {
        const p = JSON.parse(localStorage.getItem(KEY) || "[]");
        this.items = (Array.isArray(p) ? p : []).filter(isValid).map(normalise);
      } catch { this.items = []; }
    },
    save() { try { localStorage.setItem(KEY, JSON.stringify(this.items)); } catch { toast("Could not save. Browser storage is full or blocked.", { error: true }); } },
    add(t) { this.items.unshift(t); this.save(); },
    update(id, fields) { const t = this.items.find((x) => x.id === id); if (t) { Object.assign(t, fields); this.save(); } },
    remove(id) { const r = this.items.find((t) => t.id === id); this.items = this.items.filter((t) => t.id !== id); this.save(); return r; },
    restore(t) { this.items.push(t); this.items.sort((a, b) => b.createdAt.localeCompare(a.createdAt)); this.save(); },
    byDate(list = this.items) { return [...list].sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt)); },
    totals() { const now = today(); const past = this.items.filter((t) => t.date <= now); const income = sum(past, "income"), expense = sum(past, "expense"); return { income, expense, balance: income - expense }; },
    upcoming() { const now = today(); const f = this.items.filter((t) => t.date > now); return { count: f.length, income: sum(f, "income"), expense: sum(f, "expense") }; }
  };

  /* ================= Cross-view plumbing ================= */
  const views = {};
  const refreshAll = (highlightId) => Object.values(views).forEach((r) => r(highlightId));
  let showView = () => {};
  let addApi = null;
  const pending = {};
  let returnTo = "#dashboard";
  const go = (hash) => { if (location.hash === hash) showView(); else location.hash = hash; };
  function startEdit(id) { returnTo = location.hash || "#dashboard"; pending.edit = id; pending.date = null; go("#add"); }
  function startAdd(date) { pending.edit = null; pending.date = date; go("#add"); }

  /* ================= Toast ================= */
  function toast(message, { error = false, action, onAction } = {}) {
    let box = $("#toasts");
    if (!box) {
      box = document.createElement("div");
      box.id = "toasts";
      box.setAttribute("aria-live", "polite");
      document.body.append(box);
    }
    const el = document.createElement("div");
    el.className = "toast" + (error ? " error" : "");
    el.innerHTML = `<span>${esc(message)}</span>`;
    if (action) {
      const b = document.createElement("button");
      b.type = "button"; b.textContent = action;
      b.addEventListener("click", () => { onAction && onAction(); close(); });
      el.append(b);
    }
    box.append(el);
    const timer = setTimeout(close, action ? 6000 : 3200);
    function close() { clearTimeout(timer); el.classList.add("out"); setTimeout(() => el.remove(), 260); }
  }

  /* ================= Transaction list ================= */
  const ICON = (d) => `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const TRASH = ICON('<path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14M10 11v6M14 11v6"/>');
  const PENCIL = ICON('<path d="M4 20h4L19 9l-4-4L4 16v4zM14 6l4 4"/>');

  function renderList(ul, items, { highlightId, emptyHtml } = {}) {
    if (!items.length) { ul.innerHTML = `<li class="empty">${emptyHtml || "<p>No transactions yet.</p>"}</li>`; return; }
    const now = today();
    ul.innerHTML = items.map((t) => {
      const sign = t.type === "income" ? "+" : "\u2212";
      const meta = [shortDate(t.date), t.note].filter(Boolean).join(" \u00b7 ");
      const amount = fmt(toCents(t.amount));
      return `<li class="tx${t.id === highlightId ? " enter" : ""}" data-id="${esc(t.id)}">
        <span class="dot" style="background:${Cats.colour(t.type, t.category)}"></span>
        <div class="tx-main"><strong>${esc(t.category)}${t.date > now ? '<span class="chip">Upcoming</span>' : ""}</strong><span class="tx-meta">${esc(meta)}</span></div>
        <span class="amt ${t.type}">${sign}${amount}</span>
        <div class="tx-actions">
          <button class="act edit" type="button" aria-label="Edit ${esc(t.category)} ${t.type} of ${amount}">${PENCIL}</button>
          <button class="act del" type="button" aria-label="Delete ${esc(t.category)} ${t.type} of ${amount}">${TRASH}</button>
        </div>
      </li>`;
    }).join("");
  }

  /* Event delegation for edit + delete (with exit animation and undo) */
  function bindActions(ul) {
    ul.addEventListener("click", (e) => {
      const li = e.target.closest(".tx");
      if (!li) return;
      if (e.target.closest(".edit")) { startEdit(li.dataset.id); return; }
      const btn = e.target.closest(".del");
      if (!btn) return;
      li.classList.add("removing");
      btn.disabled = true;
      setTimeout(() => {
        const removed = Store.remove(li.dataset.id);
        refreshAll();
        window.scrollTo(0, 0);
        if (removed) toast("Transaction deleted.", { action: "Undo", onAction: () => { Store.restore(removed); refreshAll(); } });
      }, 250);
    });
  }

  /* ================= Dashboard ================= */
  function initDashboard() {
    const ul = $("#tx-list");
    const pager = $("#tx-pager");
    const pageinfo = $("#tx-page-info");
    const prevBtn = $("#tx-prev");
    const nextBtn = $("#tx-next");
    let filter = "all";
    let page = 0;
    const PAGE_SIZE = 10;

    function refresh(highlightId) {
      const { income, expense, balance } = Store.totals();
      const bal = $("#balance");
      bal.textContent = fmt(balance);
      bal.classList.toggle("negative", balance < 0);
      $("#total-income").textContent = fmt(income);
      $("#total-expense").textContent = fmt(expense);
      const total = income + expense;
      $("#bar-in").style.width = total ? (income / total) * 100 + "%" : "0%";
      $("#bar-out").style.width = total ? (expense / total) * 100 + "%" : "0%";

      const up = Store.upcoming();
      const note = $("#upcoming");
      note.hidden = !up.count;
      if (up.count) note.textContent = `${up.count} scheduled ${up.count === 1 ? "entry" : "entries"} after today (+${fmt(up.income)} income, \u2212${fmt(up.expense)} expenses) will count once their date arrives.`;

      const all = Store.byDate(Store.items.filter((t) => filter === "all" || t.type === filter));
      const pages = Math.max(1, Math.ceil(all.length / PAGE_SIZE));
      if (page >= pages) page = pages - 1;
      const start = page * PAGE_SIZE;
      const shown = all.slice(start, start + PAGE_SIZE);
      renderList(ul, shown, {
        highlightId,
        emptyHtml: Store.items.length
          ? `<p>No ${filter} transactions to show.</p>`
          : `<p>Nothing recorded yet. Add your first income or expense to see your balance.</p><a class="btn small" href="#add">Add a transaction</a>`
      });
      $("#count").textContent = `${shown.length} ${shown.length === 1 ? "entry" : "entries"}`;
      pager.hidden = all.length <= PAGE_SIZE;
      pageinfo.textContent = `Page ${page + 1} of ${pages}`;
      prevBtn.disabled = page === 0;
      nextBtn.disabled = page === pages - 1;
    }

    $$("#filters button").forEach((b) => b.addEventListener("click", () => {
      filter = b.dataset.filter;
      $$("#filters button").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
      refresh();
    }));
    prevBtn.addEventListener("click", () => { if (page > 0) { page--; refresh(); } });
    nextBtn.addEventListener("click", () => { page++; refresh(); });
    bindActions(ul);
    return refresh;
  }

  /* ================= Add / edit form ================= */
  function initAdd() {
    const form = $("#tx-form");
    const amountEl = $("#amount"), dateEl = $("#date"), categoryEl = $("#category"), noteEl = $("#note");
    const ul = $("#recent-list");
    const getType = () => form.elements.type.value;
    let editingId = null;

    function fillCategories(keep) {
      const prev = keep !== undefined ? keep : categoryEl.value;
      const names = Cats.list(getType()).map((c) => c.name);
      categoryEl.innerHTML = `<option value="">Choose a category</option>` + names.map((n) => `<option value="${esc(n)}">${esc(n)}</option>`).join("");
      if (names.includes(prev)) categoryEl.value = prev;
    }

    const parseAmount = () => {
      const raw = amountEl.value.trim().replace(/,/g, "");
      return /^\d+(\.\d{1,2})?$/.test(raw) ? Number(raw) : NaN;
    };

    const rules = {
      amount() {
        const raw = amountEl.value.trim().replace(/,/g, "");
        if (!raw) return "Enter an amount.";
        if (!/^\d+(\.\d{1,2})?$/.test(raw)) return "Use numbers only, with up to 2 decimals (e.g. 25 or 25.50).";
        const n = Number(raw);
        if (n <= 0) return "Amount must be greater than 0.";
        if (n > 9999999.99) return "Amount must be under 10,000,000.";
        return "";
      },
      date() {
        if (!dateEl.value) return "Pick a date.";
        if (!validDate(dateEl.value)) return "Enter a valid date between 2000 and 2100.";
        return "";
      },
      category() { return categoryEl.value ? "" : "Choose a category."; },
      note() { return noteEl.value.length > 60 ? "Keep the note to 60 characters or fewer." : ""; }
    };
    const fields = { amount: amountEl, date: dateEl, category: categoryEl, note: noteEl };

    function show(name) {
      const el = fields[name];
      const msg = rules[name]();
      const field = el.closest(".field");
      $(`#err-${name}`).textContent = msg;
      field.classList.toggle("invalid", !!msg);
      field.classList.toggle("valid", !msg);
      el.setAttribute("aria-invalid", String(!!msg));
      return msg;
    }
    const clearStates = () => {
      $$(".field", form).forEach((f) => f.classList.remove("valid", "invalid"));
      $$(".error", form).forEach((x) => (x.textContent = ""));
      amountHint(); dateHint();
      $("#note-count").textContent = `${noteEl.value.length}/60`;
    };
    function amountHint() {
      const n = parseAmount();
      $("#amount-hint").textContent = n > 0 ? `Will be saved as ${fmt(toCents(n))}` : "";
    }
    function dateHint() {
      const v = dateEl.value;
      $("#date-hint").textContent = validDate(v) ? (v > today() ? "Future date: it will count toward your balance once that day arrives." : longDate(v)) : "";
    }
    function setMode(editing) {
      $("#add-title").textContent = editing ? "Edit transaction" : "Add a transaction";
      $("#add-sub").textContent = editing ? "Change any detail, then save." : "Record money coming in or going out. Future dates are allowed.";
      $("#submit-btn").textContent = editing ? "Save changes" : "Add transaction";
      $("#cancel-btn").hidden = !editing;
      $("#editing-banner").hidden = !editing;
    }

    addApi = {
      isEditing: () => editingId !== null,
      reset(date) {
        editingId = null;
        form.reset();
        dateEl.value = date || today();
        fillCategories("");
        clearStates();
        setMode(false);
      },
      loadForEdit(id) {
        const t = Store.items.find((x) => x.id === id);
        if (!t) { addApi.reset(); return; }
        editingId = id;
        form.elements.type.value = t.type;
        fillCategories(t.category);
        amountEl.value = t.amount.toFixed(2);
        dateEl.value = t.date;
        noteEl.value = t.note || "";
        clearStates();
        setMode(true);
      }
    };

    amountEl.addEventListener("input", () => { show("amount"); amountHint(); });
    amountEl.addEventListener("blur", () => show("amount"));
    dateEl.addEventListener("input", () => { show("date"); dateHint(); });
    dateEl.addEventListener("change", () => { show("date"); dateHint(); });
    categoryEl.addEventListener("change", () => show("category"));
    noteEl.addEventListener("input", () => { $("#note-count").textContent = `${noteEl.value.length}/60`; show("note"); });
    $$('input[name="type"]').forEach((r) => r.addEventListener("change", () => {
      fillCategories();
      if (categoryEl.value) show("category"); else { $("#err-category").textContent = ""; categoryEl.closest(".field").classList.remove("valid", "invalid"); }
    }));

    $("#cancel-btn").addEventListener("click", () => { addApi.reset(); go(returnTo); });

    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const bad = Object.keys(fields).filter((n) => show(n));
      if (bad.length) { fields[bad[0]].focus(); return; }

      const data = { amount: parseAmount(), type: getType(), category: categoryEl.value, date: dateEl.value, note: noteEl.value.trim() };

      if (editingId) {
        Store.update(editingId, data);
        addApi.reset();
        toast("Changes saved.");
        go(returnTo);
        refreshAll();
        return;
      }
      const t = { id: newId(), createdAt: new Date().toISOString(), ...data };
      Store.add(t);
      refreshAll(t.id);
      toast(`${t.type === "income" ? "Income" : "Expense"} of ${fmt(toCents(t.amount))} added.`);
      addApi.reset(data.date);   /* keep the chosen date, handy when entering several for one day */
      window.scrollTo({ top: 0, behavior: "smooth" });  //or scrollTo(0, 0);
      amountEl.focus({preventScroll: true});
    });

    bindActions(ul);
    addApi.reset();

    return (highlightId) => {
      fillCategories();
      renderList(ul, Store.items.slice(0, 5), { highlightId, emptyHtml: "<p>Your latest entries will appear here.</p>" });
    };
  }

  /* ================= Month navigation helper ================= */
  function bindMonthNav(nav, get, set) {
    nav.addEventListener("click", (e) => {
      const b = e.target.closest("button");
      if (!b) return;
      if (b.dataset.step) set(shiftMonth(get(), Number(b.dataset.step)));
      else if (b.hasAttribute("data-today")) set(today().slice(0, 7));
    });
  }
  const netText = (el, cents) => { el.textContent = (cents > 0 ? "+" : "") + fmt(cents); el.classList.toggle("negative", cents < 0); };

  /* ================= Calendar ================= */
  function initCalendar() {
    const nav = $("#cal-nav"), grid = $("#cal-grid"), dayList = $("#day-list");
    let month = today().slice(0, 7);
    let selected = today();
    const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

    function setMonth(m) {
      month = m;
      selected = monthOf(today()) === m ? today() : `${m}-01`;
      refresh();
    }
    bindMonthNav(nav, () => month, setMonth);

    grid.addEventListener("click", (e) => {
      const cell = e.target.closest(".cell[data-date]");
      if (!cell) return;
      selected = cell.dataset.date;
      refresh();
    });
    $("#day-add").addEventListener("click", () => startAdd(selected));
    bindActions(dayList);

    function refresh() {
      if (monthOf(selected) !== month) selected = monthOf(today()) === month ? today() : `${month}-01`;
      const [y, m] = month.split("-").map(Number);
      $(".month-label", nav).innerHTML = monthLabelHtml(month);

      const monthItems = Store.items.filter((t) => monthOf(t.date) === month);
      const inc = sum(monthItems, "income"), exp = sum(monthItems, "expense");
      $("#cal-income").textContent = fmt(inc);
      $("#cal-expense").textContent = fmt(exp);
      netText($("#cal-net"), inc - exp);

      const per = {};
      monthItems.forEach((t) => {
        const p = per[t.date] || (per[t.date] = { in: 0, out: 0 });
        if (t.type === "income") p.in += toCents(t.amount); else p.out += toCents(t.amount);
      });

      const days = new Date(y, m, 0).getDate();
      const lead = new Date(y, m - 1, 1).getDay();
      const now = today();
      let html = DOW.map((d) => `<div class="cal-dow">${d}</div>`).join("");
      html += '<div class="cell out" aria-hidden="true"></div>'.repeat(lead);
      for (let d = 1; d <= days; d++) {
        const iso = `${month}-${pad(d)}`;
        const p = per[iso];
        const label = longDate(iso) + (p ? `, income ${fmt(p.in)}, expenses ${fmt(p.out)}` : "");
        html += `<button type="button" class="cell${iso === now ? " today" : ""}${iso === selected ? " sel" : ""}" data-date="${iso}" aria-pressed="${iso === selected}" aria-label="${esc(label)}">
          <span class="c-num">${d}</span>${p ? `<span class="c-amts">${p.in ? `<span class="c-in">+${compact.format(p.in / 100)}</span>` : ""}${p.out ? `<span class="c-out">\u2212${compact.format(p.out / 100)}</span>` : ""}</span><span class="c-dots">${p.in ? '<i class="in"></i>' : ""}${p.out ? '<i class="out"></i>' : ""}</span>` : ""}
        </button>`;
      }
      grid.innerHTML = html;

      $("#day-title").textContent = longDate(selected);
      $("#day-add").textContent = `Add transaction on ${shortDate(selected)}`;
      renderList(dayList, Store.byDate(Store.items.filter((t) => t.date === selected)), { emptyHtml: "<p>No transactions on this day.</p>" });
    }
    return refresh;
  }

  /* ================= Reports ================= */
  function initReports() {
    const nav = $("#rep-nav");
    let month = today().slice(0, 7);
    const charts = {};
    bindMonthNav(nav, () => month, (m) => { month = m; refresh(); });

    $("#overview").addEventListener("click", (e) => {
      const b = e.target.closest("[data-month]");
      if (b) { month = b.dataset.month; refresh(); window.scrollTo({ top: 0, behavior: "smooth" }); }
    });

    function byCategory(items, type) {
      const map = {};
      let total = 0;
      for (const t of items) {
        if (t.type !== type) continue;
        const c = toCents(t.amount);
        map[t.category] = (map[t.category] || 0) + c;
        total += c;
      }
      return { rows: Object.entries(map).sort((a, b) => b[1] - a[1]), total };
    }

    function drawSection(key, type, items) {
      const { rows, total } = byCategory(items, type);
      const word = type === "income" ? "income" : "expenses";
      $(`#${key}-total`).textContent = fmt(total);
      $(`#${key}-note`).textContent = rows.length ? `Biggest: ${rows[0][0]} (${Math.round((rows[0][1] / total) * 100)}%)` : `No ${word} in ${monthLabel(month)}.`;

      $(`#${key}-list`).innerHTML = rows.map(([name, c]) => {
        const pct = (c / total) * 100;
        const col = Cats.colour(type, name);
        return `<li><div class="bd-row"><span class="dot" style="background:${col}"></span><strong>${esc(name)}</strong><span class="val">${fmt(c)} \u00b7 ${pct.toFixed(1)}%</span></div>
          <div class="bd-bar"><i style="width:${pct}%;background:${col}"></i></div></li>`;
      }).join("");

      const box = $(`#${key}-box`), canvas = $(`#${key}-pie`);
      const old = $(".chart-msg", box);
      if (old) old.remove();
      if (charts[key]) { charts[key].destroy(); charts[key] = null; }
      canvas.hidden = true;

      if (!rows.length) {
        box.insertAdjacentHTML("beforeend", `<div class="chart-msg"><p>No ${word} recorded for ${esc(monthLabel(month))}.</p><a class="btn small" href="#add">Add ${type === "income" ? "income" : "an expense"}</a></div>`);
        return;
      }
      if (typeof Chart === "undefined") {
        box.insertAdjacentHTML("beforeend", `<div class="chart-msg"><p>The chart library could not load. Check your internet connection and reload the page.</p></div>`);
        return;
      }
      canvas.hidden = false;
      charts[key] = new Chart(canvas, {
        type: "pie",
        data: {
          labels: rows.map(([n]) => n),
          datasets: [{ data: rows.map(([, c]) => c / 100), backgroundColor: rows.map(([n]) => Cats.colour(type, n)), borderColor: "#fbfcfa", borderWidth: 3, hoverOffset: 14 }]
        },
        options: {
          responsive: true, maintainAspectRatio: false, animation: { duration: 600 },
          plugins: {
            legend: { position: "bottom", labels: { usePointStyle: true, padding: 14, font: { family: "Figtree, sans-serif", size: 13 } } },
            tooltip: { callbacks: { label: (ctx) => {
              const v = ctx.parsed, s = ctx.dataset.data.reduce((a, b) => a + b, 0);
              return ` ${ctx.label}: ${money.format(v)} (${((v / s) * 100).toFixed(1)}%)`;
            } } }
          }
        }
      });
    }

    function refresh() {
      $(".month-label", nav).innerHTML = monthLabelHtml(month);
      const items = Store.items.filter((t) => monthOf(t.date) === month);
      const inc = sum(items, "income"), exp = sum(items, "expense");
      $("#rep-income").textContent = fmt(inc);
      $("#rep-expense").textContent = fmt(exp);
      netText($("#rep-net"), inc - exp);
      drawSection("exp", "expense", items);
      drawSection("inc", "income", items);

      /* All-months overview */
      const months = [...new Set(Store.items.map((t) => monthOf(t.date)))].sort().reverse();
      $("#overview").innerHTML = months.length
        ? `<table><thead><tr><th scope="col">Month</th><th scope="col">Income</th><th scope="col">Expenses</th><th scope="col">Net</th></tr></thead><tbody>${
            months.map((m) => {
              const mi = Store.items.filter((t) => monthOf(t.date) === m);
              const i = sum(mi, "income"), x = sum(mi, "expense"), n = i - x;
              return `<tr class="${m === month ? "current" : ""}"><th scope="row" data-label="Month"><button type="button" class="link-btn" data-month="${m}">${monthLabel(m)}</button></th><td class="in" data-label="Income">${fmt(i)}</td><td class="out" data-label="Expenses">${fmt(x)}</td><td class="${n > 0 ? "pos" : n < 0 ? "neg" : ""}" data-label="Net">${n > 0 ? "+" : ""}${fmt(n)}</td></tr>`;
            }).join("")
          }</tbody></table>`
        : `<div class="empty"><p>Add some transactions to see a month-by-month summary.</p></div>`;
    }
    return refresh;
  }

  /* ================= Categories view ================= */
  function initCategories() {
    const lists = { expense: $("#cat-list-expense"), income: $("#cat-list-income") };

    function refresh() {
      for (const type of ["expense", "income"]) {
        const counts = {};
        Store.items.forEach((t) => { if (t.type === type) counts[t.category] = (counts[t.category] || 0) + 1; });
        lists[type].innerHTML = Cats.list(type).map((c) => {
          const n = counts[c.name] || 0;
          const locked = c.name === "Other";
          return `<li class="cat-row" data-type="${type}" data-name="${esc(c.name)}">
            <input type="color" class="cat-colour" value="${c.colour}" aria-label="Colour for ${esc(c.name)}">
            <input type="text" class="cat-name" value="${esc(c.name)}" maxlength="20" aria-label="Name of category ${esc(c.name)}"${locked ? " readonly" : ""}>
            <span class="cat-count">${n} ${n === 1 ? "entry" : "entries"}</span>
            <button type="button" class="act del" aria-label="Delete category ${esc(c.name)}"${locked ? ' disabled title="“Other” cannot be deleted"' : ""}>${TRASH}</button>
          </li>`;
        }).join("");
      }
    }

    for (const type of ["expense", "income"]) {
      const ul = lists[type];
      ul.addEventListener("change", (e) => {
        const row = e.target.closest(".cat-row");
        if (!row) return;
        const name = row.dataset.name;
        if (e.target.classList.contains("cat-colour")) {
          Cats.recolour(type, name, e.target.value);
        } else if (e.target.classList.contains("cat-name")) {
          const err = Cats.rename(type, name, e.target.value);
          if (err) toast(err, { error: true });
        }
        refreshAll();
      });
      ul.addEventListener("keydown", (e) => { if (e.key === "Enter" && e.target.classList.contains("cat-name")) e.target.blur(); });
      ul.addEventListener("click", (e) => {
        const btn = e.target.closest(".del");
        if (!btn || btn.disabled) return;
        const name = btn.closest(".cat-row").dataset.name;
        const used = Store.items.filter((t) => t.type === type && t.category === name).length;
        if (used && !confirm(`Delete “${name}”? Its ${used} ${used === 1 ? "transaction" : "transactions"} will be moved to “Other”.`)) return;
        const moved = Cats.remove(type, name);
        refreshAll();
        toast(moved ? `Deleted “${name}”. ${moved} moved to “Other”.` : `Deleted “${name}”.`);
      });
    }

    $$(".cat-add").forEach((form) => {
      form.addEventListener("submit", (e) => {
        e.preventDefault();
        const type = form.dataset.type;
        const [nameEl, colourEl] = $$("input", form);
        const errEl = form.nextElementSibling;
        const err = Cats.add(type, nameEl.value, colourEl.value);
        errEl.textContent = err;
        if (err) { nameEl.focus(); return; }
        nameEl.value = "";
        refreshAll();
        toast("Category added.");
      });
      $("input[type=text]", form).addEventListener("input", () => { form.nextElementSibling.textContent = ""; });
    });
    return refresh;
  }

  /* ================= Router: one HTML file, four views ================= */
  const TITLES = { dashboard: "Dashboard", add: "Add Transaction", reports: "Reports", categories: "Categories" };

  function initRouter() {
    showView = function () {
      let name = location.hash.slice(1);
      if (!TITLES[name]) name = "dashboard";

      if (name === "add") {
        if (pending.edit) addApi.loadForEdit(pending.edit);
        else if (pending.date) addApi.reset(pending.date);
        else if (addApi.isEditing()) addApi.reset();
      }
      pending.edit = null; pending.date = null;

      for (const n of Object.keys(TITLES)) {
        const sec = $("#view-" + n);
        sec.hidden = n !== name;
        if (n === name) { sec.classList.remove("view-in"); void sec.offsetWidth; sec.classList.add("view-in"); }
        const link = $(`.site-header nav a[data-nav="${n}"]`);
        if (n === name) link.setAttribute("aria-current", "page"); else link.removeAttribute("aria-current");
      }
      document.title = `${TITLES[name]} \u2013 Budget Tracker`;
      window.scrollTo(0, 0);
      refreshAll();
    };
    window.addEventListener("hashchange", showView);
    showView();
  }

  /* ================= Boot ================= */
  document.addEventListener("DOMContentLoaded", () => {
    /* keep toasts just under the sticky header, whatever its height (wraps differently on mobile) */
    const setHeaderH = () => document.documentElement.style.setProperty("--header-h", $(".site-header").offsetHeight + "px");
    setHeaderH();
    window.addEventListener("resize", setHeaderH);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(setHeaderH);
    Cats.load();
    Store.load();
    views.dashboard = initDashboard();
    views.add = initAdd();
    views.calendar = initCalendar();
    const drawReports = initReports();
    views.reports = () => { if (!$("#view-reports").hidden) drawReports(); };
    views.categories = initCategories();
    initRouter();

    /* keep other open tabs in sync */
    window.addEventListener("storage", (e) => {
      if (e.key === KEY || e.key === CAT_KEY) { Cats.load(); Store.load(); refreshAll(); }
    });
  });
})();
