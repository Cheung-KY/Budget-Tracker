# Budget Tracker

A client-side personal finance web app: record income and expenses, see them on a calendar, and review monthly reports with charts. Built with plain HTML, CSS and JavaScript. There is no server or database; all data is stored in the browser.

**COMP3421 Web Application Design and Development, Final Project 2026/27 (solo, front end only)**
Student: Cheung Kei Yau (23088621d)

## Features

- **Four views** (hash-based routing in one `index.html`): Dashboard, Add Transaction, Reports, Categories.
- **Transactions:** add, edit and delete with instant updates, Undo after deleting, a type filter (All / Income / Expenses) and a 10-per-page list.
- **Live totals:** balance, total income and total expenses update after every change. Only transactions dated up to today count; future-dated ones are tagged "Upcoming" until their day arrives.
- **Validated form:** immediate feedback on amount, date, category and note length.
- **Calendar (on the Dashboard):** month grid with each day's income and expenses; select a day to view, edit, delete or add transactions for it.
- **Reports:** month selector, income / expenses / net, two Chart.js pie charts (expenses and income by category), category breakdown and an "All months" table.
- **Customisable categories:** add, rename, recolour and delete. Renaming updates existing transactions; deleting moves them to "Other", which cannot be renamed or deleted.
- **Persistence:** everything is saved in `localStorage`; other open tabs stay in sync.
- **Responsive and accessible:** designed from 360 px phones up to desktop, with labelled controls, keyboard-operable lists and calendar, and `prefers-reduced-motion` support.

## Project structure

```
COMP3421_Project_Cheung_Kei_Yau_23088621d/
├── report.pdf
├── contribution-declaration.pdf
├── ai-use.md
├── ai-use-Claude.pdf
├── README.md
├── source/
│   ├── client/
│   │   ├── index.html
│   │   ├── style.css
│   │   └── script.js
│   └── tests/
│       ├── package.json
│       ├── package-lock.json
│       ├── harness.js
│       ├── unit.test.js
│       ├── module.test.js
└── demo_video.mp4
```

## Prerequisites

- **To run the app:** a modern browser (current Chrome, Edge, Firefox or Safari). An internet connection is needed because Chart.js and the Google Fonts load from CDNs. Without it the app still works, but the pie charts show a "chart library could not load" message and fonts fall back to system fonts.
- **To run the automated tests only:** Node.js 18 or newer (developed with Node 22).

## Install

The app needs no installation, build step or packages. Only the automated tests need `npm install` (see "Automated tests" below).

## Environment variables

None. There is no `.env` file.

## Database setup

None. Data is stored in the browser's `localStorage` under two keys:

- `budgetTracker.transactions.v1`
- `budgetTracker.categories.v1`

**Transaction:** `id`, `type` ("income" or "expense"), `amount` (up to 2 decimals), `category` (name), `date` ("YYYY-MM-DD", future dates allowed), `note` (optional, up to 60 characters), `createdAt` (ISO timestamp).
**Category:** `type`, `name` (up to 20 characters, unique within its type), `colour` (hex). One category can have many transactions.

### Sample data (optional)

To fill the app with ten sample transactions (two of them in the future): open the app, press F12, open the Console tab, paste the snippet below and press Enter. It adds to anything already saved and reloads the page.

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

To start again from empty, run `localStorage.clear()` in the console and reload. This deletes all saved transactions and categories for this page.

## How to run the app

1. Unzip the project package. The app is in `source/client/`, where `index.html`, `style.css` and `script.js` sit together in the same folder.
2. Open `source/client/index.html` in a browser (double-click it, or drag it into a browser window).

## Automated tests

Unit and module tests (33 + 74) load the real `source/client/index.html` and `script.js` into jsdom, a simulated browser, so the shipped code is what gets tested. Nothing in `client/` is changed.

```
cd source/tests
npm install
npm test
```

`npm run test:unit` runs only the unit tests and `npm run test:module` only the module tests. Do not include `node_modules/` in a zip of the project. More detail is in `source/tests/README.md`.

Visual layout and responsiveness (360 px and desktop) and real Chart.js rendering are not covered by the automated tests; they are checked manually and recorded in the report.

## Test accounts

None. This is a front-end-only app with no login.

## Deployment URL

Not deployed.

## Third-party libraries and assets

- [Chart.js](https://www.chartjs.org/) 4.4.1 (MIT), loaded from the jsDelivr CDN.
- [Bricolage Grotesque](https://fonts.google.com/specimen/Bricolage+Grotesque) and [Figtree](https://fonts.google.com/specimen/Figtree) fonts (SIL Open Font Licence), loaded from Google Fonts.
- [jsdom](https://github.com/jsdom/jsdom) (MIT), used only by the automated tests.

AI use is declared in `ai-use.md`.

## Known limitations

- Data is stored per browser and device, is not shared between them, and is deleted if site data is cleared. Browser storage is limited (about 5 MB).
- Data is saved for the file's location on the computer: if the project is moved or copied to a different folder, or opened in a different browser, the saved data will not appear there.
- No user accounts, no server, and no data export or import.
- Single currency (HKD, shown as HK$). Dates use the device's local time zone.
- Pie charts need the Chart.js CDN, so they do not render offline.
- On very small screens (about 320 px) the large balance figure can overflow when the balance is a very large negative number.
