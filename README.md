# Boutique POS: billing, inventory and GST for an Indian clothing boutique

This is a web-based point of sale and inventory system built for a clothing and accessories store: sarees, kurtis, lehengas, blouses, dupattas, jewellery, bags and footwear. It runs in Chrome or Edge on a billing PC or a tablet. It works with a USB or Bluetooth barcode scanner, 80mm thermal receipt printers and 50 × 25 mm thermal label printers.

| Layer | Tech |
|---|---|
| Frontend | React 18 + Vite, Tailwind CSS, React Router, JsBarcode (Code128 / EAN-13), `qrcode` (UPI QR) |
| Backend | Node.js 18+ / Express, JWT auth with Admin and Cashier roles, Server-Sent Events for live stock |
| Database | PostgreSQL 13+ (local, or Supabase / any hosted Postgres) via `pg`, plain SQL schema in `server/db/schema.sql` |
| Shared | `shared/gst.js` is a single GST engine. The POS screen uses it for live totals, and the API uses it for the saved totals. |

> **About the ORM:** the database layer uses plain SQL through `pg`, not Prisma. That means no engine binaries to download, and the schema is plain SQL that you can read and run anywhere, including the Supabase SQL editor. If you want Prisma later, `npx prisma db pull` will generate a `schema.prisma` from this database.

---

## 1. Setup (about 10 minutes)

### Prerequisites
* **Node.js 18 or newer** (`node -v`)
* **PostgreSQL 13 or newer**: install it locally, or create a free Supabase project

### Step 1: Create the database

**Local PostgreSQL**
```bash
psql -U postgres -c "CREATE USER pos WITH PASSWORD 'pos' CREATEDB;"
psql -U postgres -c "CREATE DATABASE boutique_pos OWNER pos;"
```
**Supabase:** go to Project → Settings → Database → Connection string → *Session pooler*, and copy the URI.

### Step 2: Configure
```bash
cd boutique-pos
cp server/.env.example server/.env
```
Edit `server/.env`:
```
DATABASE_URL=postgres://pos:pos@localhost:5432/boutique_pos   # or your Supabase URI
JWT_SECRET=<a long random string>
PORT=4000
STORE_TZ=Asia/Kolkata
```

### Step 3: Install and load sample data
```bash
npm install            # installs server + client (npm workspaces)
npm run db:init        # creates tables + sample boutique, customers and 2 weeks of bills
```
Use `npm run db:empty` instead to start empty, with only the settings row and two users. ⚠️ `db:init` **drops and recreates** the schema, so never run it on a live database.

### Step 4: Run
```bash
npm run dev            # API on :4000, app on http://localhost:5173
```
Open **http://localhost:5173** and sign in:

| Role | Username | Password | Approval PIN |
|---|---|---|---|
| Admin (owner) | `admin` | `admin123` | `1234` |
| Cashier | `cashier` | `cashier123` | – |

**Change these on day one** under Settings → Staff & PINs. Also set your real store name, address, **GSTIN**, **state** and **UPI ID** under Settings → Store & GSTIN.

### Windows 11 (laptop or shop PC)
1. Install **Node.js LTS** from nodejs.org (accept the defaults).
2. Install **PostgreSQL** with the EDB installer from postgresql.org. Remember the password you give the `postgres` user and keep port 5432. You can skip Stack Builder.
3. Create the database: open **SQL Shell (psql)** from the Start menu, press Enter through the prompts, type your postgres password, then run:
   ```sql
   CREATE USER pos WITH PASSWORD 'pos' CREATEDB;
   CREATE DATABASE boutique_pos OWNER pos;
   ```
   (`psql` isn't on the PATH by default, which is why this uses the Start-menu shell. pgAdmin works too.)
4. Unzip the project to a folder such as `C:\boutique-pos`, then open **PowerShell** or **Terminal** in that folder:
   ```powershell
   copy server\.env.example server\.env
   notepad server\.env        # set JWT_SECRET; DATABASE_URL already matches step 3
   npm install
   npm run db:init
   npm run dev                 # open http://localhost:5173
   ```
   For daily use, run `npm run build` once, then `npm start` and open **http://localhost:4000**.
5. If PowerShell says *"running scripts is disabled"* when you run `npm`, run this once: `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`.
6. **Tablets or other counters:** the first time the server starts, Windows Firewall asks whether to allow Node.js. Tick **Private networks** and allow it. Other devices then open `http://<laptop-ip>:4000` (find the IP with `ipconfig`).
7. **Start automatically at boot:** `npm i -g pm2 pm2-windows-startup`, then `pm2-startup install`, then `cd C:\boutique-pos\server` and `pm2 start src/index.js --name pos`, then `pm2 save`. Alternatively, put a shortcut to a `.bat` file containing `cd /d C:\boutique-pos && npm start` in the `shell:startup` folder.
8. **Nightly backup** (Task Scheduler or by hand): `"C:\Program Files\PostgreSQL\16\bin\pg_dump.exe" -U pos boutique_pos > D:\backup\pos.sql`. Change `16` to your PostgreSQL version.
9. **Laptop power:** set *Settings → System → Power → Screen and sleep* so it doesn't sleep while plugged in. If it sleeps, tablets lose their connection.

### Test deployment on Vercel + Supabase
Vercel runs the Express API as a single serverless function (`api/index.js`) and serves the React app as static files. The database lives on Supabase, because Vercel doesn't host PostgreSQL.

1. **Create a Supabase project** (free tier) and choose the **Mumbai (ap-south-1)** region, which is near Vercel's `bom1` region set in `vercel.json`. Then open **Connect** and copy two connection strings:
   * **Session pooler** (port 5432): used once from your laptop to create the tables.
   * **Transaction pooler** (port 6543): used by Vercel.
2. **Load the tables and sample data from your laptop.** Put the *session pooler* URI in `server/.env` as `DATABASE_URL`, then run `npm run db:init`. This drops and recreates only this app's tables.
3. **Deploy:** push the project to a GitHub repo and click **Import** in Vercel, or run `npx vercel` in the project folder. `vercel.json` already sets the build command, output folder and routing.
4. **Environment variables** (Vercel → Project → Settings → Environment Variables), then **Redeploy**:
   | Name | Value |
   |---|---|
   | `DATABASE_URL` | Supabase *transaction pooler* URI (port 6543), with your database password filled in |
   | `JWT_SECRET` | a long random string |
   | `STORE_TZ` | `Asia/Kolkata` |
5. Open `https://<your-project>.vercel.app`, sign in, and **change the default passwords and PIN**.

**Differences on Vercel:**
* **Live stock refreshes every 10 seconds** instead of instantly, because serverless functions can't hold a live connection. Billing still blocks overselling, because stock is always checked on the server.
* **Check the database connection** at `https://<your-site>.vercel.app/api/health?db=1`. It should say `"database":"connected"` and `"tables":"present"`.
* Each request has a 30-second limit and there may be a short delay after the app has been idle. Neither matters for normal billing.
* Scanners, printing, UPI QR codes and WhatsApp sharing all work the same, because they run in the browser.
* The free Supabase tier can pause a project after a period of inactivity. Resume it from the Supabase dashboard.

### Upgrading an existing database (keeps your data)
New versions may need database changes. After replacing the project files, run:
```bash
npm run db:migrate
```
It applies everything in `server/db/migrations/` and is safe to run more than once. For Supabase, you can instead paste each migration file into the **SQL Editor** and click **Run**.

### Production (one shop PC acting as server)
```bash
npm run build          # builds the React app into client/dist
npm start              # Express serves the API and the app on http://<pc-ip>:4000
```
Tablets on the same Wi-Fi open `http://<pc-ip>:4000`. To keep it running after reboots, use `pm2` (`npm i -g pm2`, then from the `server` folder `pm2 start src/index.js --name pos && pm2 save && pm2 startup`) or a Windows service wrapper such as NSSM. Back up the database every night with `pg_dump` (Supabase does this for you).

---

## 2. What's included

### Product catalogue and variants
* Each parent product (for example *Anarkali Kurti Set*, design `AN-101`, HSN `6204`) has **variants by size × colour** (XS–XXL, Free Size, blouse 32–42, kids' ages, footwear sizes) plus fabric.
* Each variant has cost price, MRP, selling price (must be ≤ MRP), GST slab, stock and a low-stock alert level.
* **Variant generator:** enter sizes and colours, set prices once, and it creates every combination. SKUs (`KUR-AN101-M-TEA`) and barcodes are generated automatically.
* **Barcodes** are valid EAN-13 numbers in the in-store range `29xxxxxxxxxxx`, so they scan as both EAN-13 and Code128.
* **Inventory:** bulk stock inward (purchase log with supplier and bill number, updates cost), manual adjustment with a required reason (Damaged, Misplaced, Audit correction, Found, Other), and full movement history.

### Fabric sold by the metre
* Set **Sold by: Metres (fabric)** on a product. Prices are per metre and stock is kept in metres.
* At billing, scanning the roll's tag asks for the length (quick buttons for 0.5, 1, 1.25, 1.5 m and so on), or type `1.25*` before the scan.
* Lengths go up to 2 decimals. Returns, stock inward, adjustments, reports and bills all show metres ("1.25 m x 299.00/m").

### 80mm bill print darkness and width
* **Settings → Printing → 80mm bill print** has six settings:
  * **Font:** Condensed (the default; bold Roboto Condensed, bundled with the app, so more characters fit on each line), Arial or Typewriter.
  * **Paper width:** set it to match the printer's paper size. An 80mm roll prints 72 mm wide (the driver shows 72mm × 3276mm), and a 58mm roll prints 48 mm wide.
  * **Text darkness:** Normal, Bold (the default) or Extra bold.
  * **Text size:** 12.5 px is normal for the condensed font. Choose a lower size if text is still trimmed.
  * **Print width:** lower it if the right side is cut off.
  * **Space on left:** raise it if the left side is cut off.
* **Test print** prints arrows at both edges, so you can check the settings.
* Bills use a bold sans-serif font in pure black, which prints much darker on thermal paper than the old typewriter font. The emoji has been removed, because thermal printers can't print it.
* In the Chrome print dialog, keep the printer's own paper size (for example 72mm × 3276mm), and use **Scale: Default** (not "Fit to page") and **Margins: None**.

### Importing products from a spreadsheet
* **Products → ⬆ Import** loads products from a CSV file: one row per product, with sizes and colours as lists such as `S, M, L` and `White, Navy`. The app creates a row for each size and colour, each with its own SKU and barcode.
* The **starter catalogue** (`client/public/starter-catalogue.csv`, also downloadable from the Import window) lists 120 common items for an Indian dress shop, with HSN, GST, sizes and design codes, and the prices left blank:
  * gents shirts, pants, T-shirts and inners
  * dhotis, lungis, thundus and dhoti + shirt sets
  * kurtas and sherwanis
  * nighties and night dresses
  * ladies and girls' inners, kurtis, sarees and blouses
  * girls' wear: tops, T-shirts, pants, jeans, jeggings, leggings, palazzos, skirts, gowns, lehengas, sets, inners
  * ladies' western wear: tops, shirts, jeans, jeggings, pants, skirts, dresses, co-ord sets
  * boys' and baby wear
  * winterwear
* Rows without an MRP are skipped, and so are design codes that already exist, so the same file can be priced and imported in batches.
* **Start from a template** on the New product form picks any catalogue item and fills its category, a free design code, HSN, GST, sizes and colours; you add the prices.
* The product form's size buttons now include Shirt 38–46, Waist 28–40, Inner 75–110, Bra 30–40, Nighty L–3XL, Dhoti (single or double), Kids age, Kids 16–34 and Baby.

### Barcode label studio
* Queue any items, set the number of copies (or "copies = stock in hand") and print.
* **Two tag layouts:** *Garment* (store name, product, size and colour, barcode, MRP) and *Jewellery / small* (design code, barcode, number, MRP) for jewellery and accessories, with presets for 30 × 15, 25 × 12, 2-up and 38 × 25 hang cards, and a **Print sideways** option for long narrow tags.
* Presets for 50 × 25 mm 1-up and 2-up, 38 × 25 mm 2-up, 40 × 30 mm and 50 × 38 mm, plus fully custom size, columns and gap.
* Each tag shows store name, product, size and colour, the barcode and number, and **MRP ₹X (Incl. of all taxes)**.
* The browser print dialog opens with `@page` set to the exact label size. See `docs/HARDWARE.md`.
* **Printers without a gap sensor** (receipt / 2-in-1 printers such as the Posiflow KP-307): *Fine-tune for this printer* sets the gap between labels and moves the print up or down. It is saved on each computer.
* **Saving labels:**
  * **Test print (1 row)** prints one row with the label border, so you can check alignment on plain receipt paper first.
  * **Stock inward** opens the label screen with one label per piece received.
  * On 2-up and 3-up rolls, **Skip labels at start** uses up a half-used row, and a warning offers to fill an empty last row.
  * A confirmation appears before printing more than 40 labels.
  * Each label is sized 0.3 mm short of the page, so the browser never adds a trailing blank label.

### Themes and phones
* **🎨 Theme** (sidebar, or the top bar on phones) has 7 colour themes (Maroon, Royal blue, Emerald, Purple, Rani pink, Peacock, Charcoal) and Light / Dark / Auto mode. It's saved on each device. Printouts stay black on white.
* **On phones and tablets:**
  * A bottom tab bar (Home, Billing, Bills, Products, More).
  * Card-style lists for the bill cart, Bills and Customers.
  * The total and **Pay** button are always visible on the Billing screen.
  * Larger touch buttons.
  * No zooming in when you tap a field on an iPhone.

### Billing screen (scanner-first)
* The scan box is **always focused**. A scan adds the item, or adds 1 to its quantity if it's already in the cart, with a beep. An unknown code gives a low error beep.
* Predictive search by name, SKU, design code, colour or size (`chikan white m`). Type `3*` before a scan to add 3 pieces.
* **GST engine:**
  * Intra-state sales are split into CGST + SGST. Inter-state sales use IGST, based on the customer's state or a place-of-supply override.
  * Prices can be tax-inclusive (default) or tax-exclusive.
  * **Apparel price-band rule:** ready-made garments and footwear are charged 5% up to ₹2,500 per piece and 18% above. The rate is worked out per item *after* discount, using the rates that took effect on 22 Sep 2025. You can change the threshold and rates in Settings.
  * Fixed slabs for sarees and fabric (5%), imitation jewellery (3%) and others.
* **Discounts** per item or per bill, flat ₹ or %. Anything above the limit (10% by default) needs an **Admin PIN**, and every discount is logged.
* **Hold / park** bills and **recall** them later. Parked bills are stored on the server, so any counter can pick them up.
* **Split payment:** Cash (with change calculation), UPI (shows a **dynamic UPI QR** for the exact amount), Card, Credit note or gift voucher, Customer advance, Loyalty points, or **Khata** (pay later).
* **Invoices:** 80mm thermal receipt or A4 tax invoice, with GSTIN, FY-wise numbering (`INV/26-27/00001`), place of supply, an HSN summary, tax breakup, amount in words and the invoice number as a barcode. One click shares the bill on **WhatsApp** through a `wa.me` link.
* **Live stock:** every sale, return or stock edit is pushed straight to every open screen.

### Returns, exchanges and credit notes
* Find the bill by **scanning the receipt barcode**, typing the bill number, or using the customer's mobile number.
* Return any quantity (it can't exceed what was sold minus earlier returns) and scan replacement items **in the same transaction**. Returned stock goes back on the shelf and replacement stock is deducted. **Only the difference** is collected or refunded.
* A refund can go out as a **store credit note** or **gift voucher** (printable slip with barcode and expiry), as credit to the customer's account, or as a Cash, UPI or Card refund.
* Returns are numbered in their own series (`SR/26-27/…`), and loyalty points earned on returned items are reversed.

### Customers and khata
* Look up a customer at the counter by 10-digit mobile number, or create one there.
* Each customer has purchase history, preferred sizes plus sizes actually bought, loyalty points, **advance balance** (deposits for custom orders) and **khata due** (credit sales).
* Record advances received, khata payments and advance refunds by Cash, UPI or Card. These flow into the day-end cash count.

### Alteration and custom order tracker
* Tag any bill line with ✂ **Alteration**: notes (quick chips for sleeve, waist, hem, blouse stitching, fall & pico), a ready-by date and a status (Pending → In progress → Ready for pickup → Delivered).
* Jobs that aren't on a bill (for example, the customer's own saree) can be added directly. Overdue jobs are highlighted, and "Notify" opens a WhatsApp "ready for pickup" message.

### Customer address: Tamil Nadu villages, districts and pincodes
* Type a few letters of a village or town, or a pincode, and pick it from the list. The district and pincode fill in by themselves.
* The list covers 11,733 Tamil Nadu villages and towns across all 38 districts. It comes from the India Post pincode directory (data.gov.in, Open Government Data Licence – India) and is stored in `shared/tn-places.json`.
* Villages in the shop's district (**Settings → Shop's district**, default Namakkal) are listed first.
* A village that isn't on the list can just be typed in. After that it's suggested for later customers too.
* For customers from another state, tick "Customer from another state" and pick the state. The bill then uses IGST.
* Search customers by village or pincode. The A4 invoice prints the customer's address.
* The billing screen shows "Tamil Nadu · local sale (CGST + SGST)" instead of a state-code dropdown. "Change" picks another state.
* The server upgrades the database by itself when it starts (`db/migrations`), so new versions need no manual database step.

### Reports, day closing and audit
* **Z-report:**
  * Sales, returns, discounts and GST collected (CGST, SGST, IGST)
  * **HSN-wise summary** with CSV export for GSTR-1
  * Payment-mode breakdown and sales by cashier
  * **Cash drawer reconciliation:** opening float + cash sales + cash advances or khata received = expected cash, compared with what you counted. The difference is saved with the day closing and printed on 80mm.
* **Inventory reports:** low stock, slow-moving items (not sold in 30, 60, 90 or 180 days, valued at cost) and item-wise **profit margin** on taxable value, with CSV export.
* **Audit log:** voids, discounts (and who approved them), returns, stock adjustments and inward entries, price changes, settings changes, day closings and logins, each with a timestamp and staff ID.

### Roles
| | Admin | Cashier |
|---|---|---|
| Billing, holds, returns, customers, khata entries, alterations, label printing | ✅ | ✅ |
| See cost prices and margins | ✅ | ❌ |
| Products, stock inward and adjustments, void bills, reports, audit, settings, users | ✅ | ❌ |
| Discount above the limit | ✅ | Needs Admin PIN |

---

## 3. Billing keyboard shortcuts

| Key | Action |
|---|---|
| `F2` | Focus the scan / search box |
| `F3` | Customer mobile |
| `F6` / `F7` | Hold bill / Recall a held bill |
| `F8` | Bill discount |
| `F9` | Pay |
| `+` / `−` | Quantity of the selected line (when the scan box is empty) |
| `Del` | Remove the selected line |
| `Alt + ↑ / ↓` | Select a line |
| In payment: `F1` Cash, `F2` UPI, `F3` Card, `F4` Credit note, `Enter` Complete | |
| After payment: `Enter` prints the receipt, `Esc` starts a new bill | |

---

## 4. Project layout
```
boutique-pos/
├── api/index.js               Vercel entry point (re-exports server/src/app.js)
├── vercel.json                Vercel build + routing
├── shared/gst.js              GST engine (rates, CGST/SGST/IGST, discounts, round-off, HSN summary, amount in words)
├── server/
│   ├── db/schema.sql          Complete PostgreSQL schema
│   ├── db/init.js             Creates the schema + seed data (sample boutique catalogue, customers, bills)
│   └── src/
│       ├── app.js             Express app (all API routes)
│       ├── index.js           Local server: app.js + the built React app on one port
│       ├── billing.js         Sale / return / exchange / void logic (transactions, stock, payments, loyalty, credit notes)
│       ├── stock.js           Stock movement helper (every change is logged)
│       ├── auth.js, events.js, util.js, db.js
│       └── routes/            core (auth, settings, users, holds, audit) · catalog · sales · reports
├── client/src/
│   ├── pages/                 POS, Returns, Bills, Customers, Alterations, Products, ProductForm, Inventory, Labels, Reports, Audit, Settings
│   ├── components/            VariantSearch (scanner input), PaymentModal, CustomerBox, BillView, Codes (barcode/QR), ui
│   ├── print/Templates.jsx    80mm receipt, A4 tax invoice, label sheet, Z-report, credit-note slip
│   └── lib/                   api, auth, print (exact @page sizing), util (beep, SSE, WhatsApp/UPI links, CSV)
└── docs/HARDWARE.md           Scanner, label printer and receipt printer setup
```

### API at a glance
All routes are under `/api` and need `Authorization: Bearer <token>` except login.
`POST /auth/login` · `GET/PUT /settings` · `GET/POST/PUT /users` · `GET/POST/DELETE /holds`
`GET /products` · `POST/PUT /products/:id` · `GET /variants/scan/:code` · `GET /variants/search?q=` · `POST /inventory/inward` · `POST /inventory/adjust` · `GET /inventory/movements`
`POST /sales` · `GET /sales` · `GET /sales/:id` · `GET /sales/lookup?q=` · `POST /sales/:id/void` · `POST /returns` · `GET /credit-notes/:code`
`GET/POST/PUT /customers` · `GET /customers/phone/:phone` · `POST /customers/:id/ledger` · `GET/POST/PUT /alterations`
`GET /reports/z?date=` · `POST /reports/z/close` · `GET /reports/low-stock|dead-stock|margin|dashboard` · `GET /audit`

The server **recalculates every total**. Prices, GST, discounts, the PIN check, tender validation and stock checks all run inside one database transaction, so a modified client cannot change what gets saved.

---

## 5. Compliance notes (please read)
* **GST rates and HSN codes** in the seed data follow the rates effective 22 September 2025: apparel and footwear at 5% up to ₹2,500 per piece and 18% above; sarees and fabric at 5%; handmade imitation jewellery at 3%; handcrafted handbags at 5%; glass bangles at nil. **Confirm every product's classification with your CA**, because the right HSN depends on what the item actually is. All rates can be changed in the app.
* **Invoice numbering** restarts each financial year (April) and stays within GST's 16-character limit.
* **Price labels:** tags print "MRP ₹X (Incl. of all taxes)". Pre-packed goods may need more declarations under the Legal Metrology (Packaged Commodities) Rules, such as net quantity, month and year of manufacture, and manufacturer or packer address. Check with your supplier or consultant if your items are pre-packed.
* **E-invoicing (IRN)** only applies to B2B invoices for businesses above the turnover threshold. This system makes B2C retail invoices and records the customer's GSTIN when you enter one.
* The sample GSTIN, UPI ID and company name in the seed data are placeholders.

## 6. Next steps you might add
Thermal printing straight to the printer with no dialog (QZ Tray, or a small ESC/POS bridge), SMS or WhatsApp Business API receipts, multi-store stock transfer, GSTR-1 JSON export, and offline mode (service worker + IndexedDB queue).
