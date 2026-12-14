# Budget Tracker

A client-side personal finance web app: record income and expenses, see them on a calendar, and review monthly reports with charts. Built with plain HTML, CSS and JavaScript. There is no server or database; everything is stored in the browser.

**COMP3421 Web Application Design and Development, Final Project 2026/27 (solo)**
Student: Cheung Kei Yau (23088621d)

## Features

- **Four views** (hash-based routing, one `index.html`): Dashboard, Add Transaction, Reports, Categories.
- **Transactions:** add, edit and delete, with instant updates, an Undo option after deleting, and a 10-per-page list with a type filter (All / Income / Expenses).
- **Live totals:** balance, total income and total expenses recalculate after every change. Only transactions dated up to today count toward the balance; future-dated ones are shown as "Upcoming" and counted once their day arrives.
- **Validated form:** immediate feedback while typing (amount, date, category, note length) with accessible error messages.
- **Calendar (on the Dashboard):** month grid with each day's income and expenses; select a day to view, edit, delete or add transactions for it.
- **Reports:** month selector, income / expenses / net for the month, two interactive pie charts (expenses by category, income by category) built with Chart.js, category breakdown bars, and an "All months" summary table.
- **Customisable categories:** add, rename, recolour and delete categories for income and expenses. Renaming updates existing transactions; deleting moves them to "Other". "Other" can be recoloured but not renamed or deleted.
- **Persistence:** all data is saved in `localStorage`, and other open tabs stay in sync.
- **Responsive and accessible:** designed from 360 px phones up to desktop; semantic HTML, labelled controls, keyboard-operable calendar and lists, ARIA live regions, and `prefers-reduced-motion` support.

## Project structure

```
COMP3421_Project_Cheung_Kei_Yau_23088621d/
├── report.pdf
├── contribution-declaration.pdf
├── ai-use.md
├── README.md
├── source/
│   └── client/
│       ├── index.html
│       ├── style.css
│       └── script.js
└── demo_video.mp4
```

## Prerequisites

- A modern desktop or mobile browser (current Chrome, Edge, Firefox or Safari).
- **An internet connection** the first time you open it: Chart.js and the Google Fonts load from CDNs. Without internet the app still works, but the pie charts show a "chart library could not load" message and fonts fall back to system fonts.
- No Node.js, build step or package installation is needed.

## Install and run

1. Unzip the project package. The app is in `source/client/`, where `index.html`, `style.css` and `script.js` sit together in the same folder.
2. Open `source/client/index.html` in a browser (double-click it, or drag it into a browser window).

## Environment variables, database and test accounts

- **Environment variables:** none.
- **Database:** none. Data lives in the browser's `localStorage` under two keys:
  - `budgetTracker.transactions.v1`
  - `budgetTracker.categories.v1`
- **Test accounts:** none; the app has no login.
- **Deployment URL:** not deployed.

## Data model

**Transaction** (`budgetTracker.transactions.v1`): `id`, `type` ("income" or "expense"), `amount` (number, up to 2 decimals), `category` (name), `date` ("YYYY-MM-DD", future dates allowed), `note` (optional, up to 60 characters), `createdAt` (ISO timestamp).

**Category** (`budgetTracker.categories.v1`): `type`, `name` (up to 20 characters, unique within its type), `colour` (hex).

One category can have many transactions; a transaction refers to its category by name and type.

## Demo / test data

To fill the app with sample data, open the app, open the browser console (F12, Console tab), paste the snippet below and press Enter. It adds ten sample transactions (two of them in the future) to anything already saved and reloads the page.

```js
(() => {
  const KEY = "budgetTracker.transactions.v1";
  const day = (offset) => { const d = new Date(); d.setDate(d.getDate() + offset); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
  const rows = [
    ["income", 18000, -20, "Salary", "Monthly pay"], ["income", 120, -12, "Interest", "Savings interest"],
    ["expense", 4500, -18, "Bill", "Rent share"], ["expense", 86, -15, "Food", "Lunch"], ["expense", 240, -10, "Shopping", "Clothes"],
    ["expense", 35, -7, "Transportation", "Octopus top-up"], ["expense", 180, -5, "Entertainment", "Cinema"], ["expense", 62.5, -2, "Food", "Dinner"],
    ["income", 18000, 10, "Salary", "Next month's pay (future)"], ["expense", 300, 5, "Bill", "Phone plan (future)"]
  ];
  const old = JSON.parse(localStorage.getItem(KEY) || "[]");
  const add = rows.map(([type, amount, off, category, note], i) => ({
    id: "seed" + Date.now().toString(36) + i, type, amount, category, note, date: day(off), createdAt: new Date().toISOString()
  }));
  localStorage.setItem(KEY, JSON.stringify([...add, ...old]));
  location.reload();
})();
```

To start again from empty, run `localStorage.clear()` in the console and reload. That deletes all saved transactions and categories for this page.

## Manual test checklist

| # | Action | Expected result |
|---|--------|-----------------|
| 1 | Add Transaction: type letters in Amount | Error shown immediately; form will not submit |
| 2 | Submit with no category | "Choose a category." and focus moves to the field |
| 3 | Add an expense of 25.50 dated today | Appears in the list, balance drops by 25.50, toast shown |
| 4 | Add an income dated in the future | Shown with an "Upcoming" tag; not yet in the balance |
| 5 | Edit a transaction and save | Changes appear in the list, calendar and reports |
| 6 | Delete a transaction | Row animates out, page scrolls to top, toast offers Undo; Undo restores it |
| 7 | Reload the page | All transactions and categories are still there |
| 8 | Calendar: select a day | That day's transactions are listed; "Add transaction" pre-fills the date |
| 9 | Reports: change month | Totals, both pie charts and breakdown update |
| 10 | Categories: rename "Food" | Existing Food transactions now show the new name |
| 11 | Categories: delete a used category | Confirmation shown; its transactions move to "Other" |
| 12 | Resize to 360 px wide | No sideways scrolling; navigation on one row; boxes aligned |

## Third-party libraries and assets

- [Chart.js](https://www.chartjs.org/) 4.4.1 (MIT licence), loaded from the jsDelivr CDN.
- [Bricolage Grotesque](https://fonts.google.com/specimen/Bricolage+Grotesque) and [Figtree](https://fonts.google.com/specimen/Figtree) fonts (SIL Open Font Licence), loaded from Google Fonts.

AI use is declared separately in `ai-use.md`.

## Known limitations

- Data is stored per browser and device. It is not shared between devices or browsers, and clearing site data deletes it. Browser storage is limited (about 5 MB).
- Data is saved for the file's location on your computer. If you move or copy the project to a different folder, or open it in a different browser, the saved transactions and categories will not appear there.
- No user accounts, no server, no data export or import.
- Single currency (HKD, shown as HK$).
- Dates use the device's local time zone.
- Pie charts need the Chart.js CDN, so they do not render offline.
- On very small screens (about 320 px) the large balance figure can overflow when the balance is a very large negative number.
- No automated tests; testing is manual (see the checklist above).
