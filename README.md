# TRACE

**Find what quietly drains you.**

A privacy-first, 100% offline browser app that uncovers recurring subscriptions and stealth price hikes from your bank and credit card CSV statements. No bank logins, no backend server, no external CDNs, and no local LLM setup—just open `index.html` and drop your statements.

---

### Preview

![TRACE Dashboard with Expandable Charge History](assets/dashboard-preview.png)

![TRACE Category-Aware Action Modal](assets/action-modal.png)

---

### Key Features

* **100% Offline & In-Memory Privacy:** Runs directly from `index.html` in any modern browser with zero backend, zero external CDNs or fonts, and zero automatic network calls. All CSV parsing happens strictly in browser memory.
* **Multi-Statement Upload & Deduplication:** Upload up to **36 CSV files** at once (3 years of statements) with cumulative drag-and-drop and per-file chip removal. Supports headered and **headerless bank CSVs** (e.g., TD/CIBC `date, description, debit, credit, balance`), 6 common bank date formats, automatic expense vs. refund/credit filtering, and cross-file deduplication.
* **Smart Price-Hike Detection:** Clusters separate price tiers under umbrella billing descriptors (`APPLE.COM/BILL`, `GOOGLE *SERVICES`, `AMZN`), detects true recurring cadences (`Weekly`, `Bi-weekly`, `Monthly`, `Quarterly`, `Annual`), filters out minor FX/tax jitter (`< $0.50` and `< 2%`), and ignores temporary discount rebounds (`$20 → $10 → $20`).
* **Interactive Dashboard:** Inspect any subscription's full chronological **Charge History** timeline with highlighted hike rows and raw statement metadata, filter by **Price Hikes**, sort by **Hikes First** or **Highest Cost**, and one-click **Ignore / Restore** false positives with instant metric recalculation.
* **Category-Aware Actions:** Self-serve subscriptions (Netflix, Spotify, Apple, YouTube, ChatGPT, etc.) link straight to their official billing page with concise cancellation steps, while negotiable bills (telecoms, gyms, insurance, news, and custom bills) provide ready-to-send **Negotiate / Cancel** email drafts and **Live Chat Scripts** pre-filled with your exact amounts and hike dates.

---

### Quickstart

1. Clone or download the repository:
   ```bash
   git clone https://github.com/jae-notes/trace-saas.git
   cd trace-saas
   ```
2. Open **`index.html`** directly in your browser (double-click it, or drag it into a browser tab).
3. Drag & drop one or more bank or credit card `.csv` exports and click **Analyze**.

---

### Project Structure

```text
trace-saas/
├── index.html              # Entry point — open directly in your browser
├── styles.css              # Self-contained offline liquid-glass stylesheet
├── assets/
│   ├── dashboard-preview.png
│   └── action-modal.png
└── js/
    ├── csv-parser.js       # RFC-4180 CSV parser, date normalizer & refund filter
    ├── classifier.js       # Merchant normalizer, brand cleaner & action metadata
    ├── analyzer.js         # Deduplication, umbrella clustering, cadence & hike engine
    ├── email-templates.js  # Local email draft & live-chat script templates
    └── app.js              # Safe DOM rendering, file chips, timeline & modal UI
```

---

### License

MIT License — free to use, modify, and self-host.
