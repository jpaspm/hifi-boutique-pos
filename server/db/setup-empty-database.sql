-- Hi-Fi Boutique POS: create all tables, store settings and the two logins in an EMPTY database.
-- Paste into any PostgreSQL SQL editor (Railway Database tab, Supabase SQL Editor) and run once.
-- Running it a second time fails with "already exists" and changes nothing.
-- Logins: admin / admin123 (PIN 1234) and cashier / cashier123. Change them in Settings after signing in.
BEGIN;
-- ---------------------------------------------------------------- settings
CREATE TABLE settings (
  id                 INT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  store_name         TEXT NOT NULL,
  legal_name         TEXT,
  address            TEXT,
  city               TEXT,
  state_code         CHAR(2) NOT NULL,          -- GST state code, e.g. 29 = Karnataka
  gstin              TEXT,
  phone              TEXT,
  email              TEXT,
  invoice_prefix     TEXT NOT NULL DEFAULT 'INV',
  return_prefix      TEXT NOT NULL DEFAULT 'SR',
  price_mode         TEXT NOT NULL DEFAULT 'INCLUSIVE' CHECK (price_mode IN ('INCLUSIVE','EXCLUSIVE')),
  upi_vpa            TEXT,
  upi_payee_name     TEXT,
  -- Apparel rule (GST rates from 22 Sep 2025): <= threshold per piece -> low rate, else high rate
  apparel_threshold  NUMERIC(12,2) NOT NULL DEFAULT 2500,
  apparel_low_rate   NUMERIC(5,2)  NOT NULL DEFAULT 5,
  apparel_high_rate  NUMERIC(5,2)  NOT NULL DEFAULT 18,
  discount_pin_pct   NUMERIC(5,2)  NOT NULL DEFAULT 10,   -- discounts above this % need an Admin PIN
  loyalty_earn_per_100 NUMERIC(6,2) NOT NULL DEFAULT 1,   -- points earned per ₹100 billed
  loyalty_point_value  NUMERIC(6,2) NOT NULL DEFAULT 1,   -- ₹ value of one point when redeemed
  receipt_footer     TEXT,
  receipt_format     TEXT NOT NULL DEFAULT '80MM' CHECK (receipt_format IN ('80MM','A4')),
  label_width_mm     NUMERIC(5,1) NOT NULL DEFAULT 50,
  label_height_mm    NUMERIC(5,1) NOT NULL DEFAULT 25,
  label_columns      INT NOT NULL DEFAULT 1,
  label_gap_mm       NUMERIC(4,1) NOT NULL DEFAULT 2,
  barcode_format     TEXT NOT NULL DEFAULT 'CODE128' CHECK (barcode_format IN ('CODE128','EAN13')),
  label_style        TEXT NOT NULL DEFAULT 'GARMENT' CHECK (label_style IN ('GARMENT','JEWELLERY')),
  label_rotate       BOOLEAN NOT NULL DEFAULT FALSE,          -- print sideways (narrow jewellery tags)
  store_district     TEXT NOT NULL DEFAULT 'Namakkal',       -- villages of this district are listed first
  receipt_font_weight TEXT NOT NULL DEFAULT 'BOLD',          -- 80mm bill text: NORMAL / BOLD / EXTRA
  receipt_font_size  NUMERIC(4,1) NOT NULL DEFAULT 12.5,
  receipt_width_mm   NUMERIC(4,1) NOT NULL DEFAULT 67,
  receipt_left_mm    NUMERIC(4,1) NOT NULL DEFAULT 1,
  receipt_tuned_v2   BOOLEAN NOT NULL DEFAULT TRUE,        -- marks the 004 upgrade as done
  receipt_paper_mm   NUMERIC(4,1) NOT NULL DEFAULT 72,      -- printable width the printer reports (80mm roll = 72)
  receipt_tuned_v3   BOOLEAN NOT NULL DEFAULT TRUE,        -- marks the 005 upgrade as done
  receipt_font_face  TEXT NOT NULL DEFAULT 'CONDENSED',     -- 80mm bill font: CONDENSED / ARIAL / MONO
  receipt_tuned_v4   BOOLEAN NOT NULL DEFAULT TRUE         -- marks the 006 upgrade as done
);

CREATE TABLE doc_counters (
  series   TEXT NOT NULL,       -- INV / SR / CN
  fy       TEXT NOT NULL,       -- e.g. 26-27
  last_no  INT  NOT NULL DEFAULT 0,
  PRIMARY KEY (series, fy)
);

CREATE SEQUENCE barcode_seq START 1001;

-- ---------------------------------------------------------------- users
CREATE TABLE users (
  id            SERIAL PRIMARY KEY,
  name          TEXT NOT NULL,
  username      TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  pin_hash      TEXT,                          -- Admin approval PIN
  role          TEXT NOT NULL CHECK (role IN ('ADMIN','CASHIER')),
  active        BOOLEAN NOT NULL DEFAULT TRUE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------- catalogue
CREATE TABLE products (
  id           SERIAL PRIMARY KEY,
  name         TEXT NOT NULL,
  category     TEXT NOT NULL,
  brand        TEXT,
  design_code  TEXT,
  hsn_code     TEXT NOT NULL,
  gst_rule     TEXT NOT NULL DEFAULT 'FIXED' CHECK (gst_rule IN ('FIXED','APPAREL')),
  unit         TEXT NOT NULL DEFAULT 'PCS' CHECK (unit IN ('PCS','MTR')),   -- MTR = sold by the metre (fabric)
  description  TEXT,
  active       BOOLEAN NOT NULL DEFAULT TRUE,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX products_design_idx ON products (design_code);

CREATE TABLE variants (
  id                  SERIAL PRIMARY KEY,
  product_id          INT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  sku                 TEXT NOT NULL UNIQUE,
  barcode             TEXT NOT NULL UNIQUE,
  size                TEXT,
  color               TEXT,
  fabric              TEXT,
  cost_price          NUMERIC(12,2) NOT NULL DEFAULT 0,
  mrp                 NUMERIC(12,2) NOT NULL,
  selling_price       NUMERIC(12,2) NOT NULL,
  gst_rate            NUMERIC(5,2)  NOT NULL DEFAULT 5,   -- used when product.gst_rule = FIXED
  stock               NUMERIC(12,3) NOT NULL DEFAULT 0,      -- pieces, or metres for fabric
  low_stock_threshold NUMERIC(12,3) NOT NULL DEFAULT 2,
  active              BOOLEAN NOT NULL DEFAULT TRUE,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (selling_price <= mrp),
  CHECK (gst_rate IN (0, 0.25, 3, 5, 12, 18, 28, 40))
);
CREATE INDEX variants_product_idx ON variants (product_id);

-- ---------------------------------------------------------------- customers & khata
CREATE TABLE customers (
  id              SERIAL PRIMARY KEY,
  phone           CHAR(10) NOT NULL UNIQUE,
  name            TEXT NOT NULL,
  email           TEXT,
  state_code      CHAR(2),
  gstin           TEXT,
  preferred_sizes TEXT,
  notes           TEXT,
  loyalty_points  NUMERIC(12,2) NOT NULL DEFAULT 0,
  advance_balance NUMERIC(12,2) NOT NULL DEFAULT 0,   -- store owes customer (advance / deposit)
  due_balance     NUMERIC(12,2) NOT NULL DEFAULT 0,   -- customer owes store (khata / credit sale)
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  address         TEXT,             -- door no / street
  area            TEXT,             -- village / town
  district        TEXT,
  pincode         TEXT
);

-- ---------------------------------------------------------------- invoices
CREATE TABLE invoices (
  id                    SERIAL PRIMARY KEY,
  invoice_no            TEXT NOT NULL UNIQUE,
  doc_type              TEXT NOT NULL CHECK (doc_type IN ('SALE','RETURN','EXCHANGE')),
  created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  customer_id           INT REFERENCES customers(id),
  customer_name         TEXT,
  customer_phone        TEXT,
  customer_gstin        TEXT,
  place_of_supply       CHAR(2) NOT NULL,
  is_interstate         BOOLEAN NOT NULL DEFAULT FALSE,
  price_mode            TEXT NOT NULL,
  gross_amount          NUMERIC(12,2) NOT NULL DEFAULT 0,
  discount_total        NUMERIC(12,2) NOT NULL DEFAULT 0,
  taxable_total         NUMERIC(12,2) NOT NULL DEFAULT 0,
  cgst_total            NUMERIC(12,2) NOT NULL DEFAULT 0,
  sgst_total            NUMERIC(12,2) NOT NULL DEFAULT 0,
  igst_total            NUMERIC(12,2) NOT NULL DEFAULT 0,
  round_off             NUMERIC(6,2)  NOT NULL DEFAULT 0,
  grand_total           NUMERIC(12,2) NOT NULL DEFAULT 0,
  cash_tendered         NUMERIC(12,2),
  change_given          NUMERIC(12,2),
  loyalty_earned        NUMERIC(12,2) NOT NULL DEFAULT 0,
  status                TEXT NOT NULL DEFAULT 'COMPLETED' CHECK (status IN ('COMPLETED','VOIDED')),
  ref_invoice_id        INT REFERENCES invoices(id),
  notes                 TEXT,
  cashier_id            INT NOT NULL REFERENCES users(id),
  discount_approved_by  INT REFERENCES users(id),
  voided_at             TIMESTAMPTZ,
  voided_by             INT REFERENCES users(id),
  void_reason           TEXT
);
CREATE INDEX invoices_created_idx  ON invoices (created_at);
CREATE INDEX invoices_customer_idx ON invoices (customer_id);

CREATE TABLE invoice_items (
  id              SERIAL PRIMARY KEY,
  invoice_id      INT NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
  variant_id      INT NOT NULL REFERENCES variants(id),
  orig_item_id    INT REFERENCES invoice_items(id),     -- set on return lines
  product_name    TEXT NOT NULL,
  sku             TEXT NOT NULL,
  barcode         TEXT,
  hsn_code        TEXT NOT NULL,
  size            TEXT,
  color           TEXT,
  qty             NUMERIC(12,3) NOT NULL,                -- negative on return lines; metres for fabric
  unit            TEXT NOT NULL DEFAULT 'PCS',
  mrp             NUMERIC(12,2) NOT NULL,
  unit_price      NUMERIC(12,2) NOT NULL,
  discount_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  taxable_value   NUMERIC(12,2) NOT NULL,
  gst_rate        NUMERIC(5,2)  NOT NULL,
  cgst            NUMERIC(12,2) NOT NULL DEFAULT 0,
  sgst            NUMERIC(12,2) NOT NULL DEFAULT 0,
  igst            NUMERIC(12,2) NOT NULL DEFAULT 0,
  line_total      NUMERIC(12,2) NOT NULL,
  cost_price      NUMERIC(12,2) NOT NULL DEFAULT 0,
  returned_qty    NUMERIC(12,3) NOT NULL DEFAULT 0
);
CREATE INDEX invoice_items_invoice_idx ON invoice_items (invoice_id);
CREATE INDEX invoice_items_variant_idx ON invoice_items (variant_id);

CREATE TABLE payments (
  id          SERIAL PRIMARY KEY,
  invoice_id  INT NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
  mode        TEXT NOT NULL CHECK (mode IN ('CASH','UPI','CARD','CREDIT_NOTE','ADVANCE','LOYALTY','KHATA')),
  amount      NUMERIC(12,2) NOT NULL,                    -- negative = refund
  reference   TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX payments_invoice_idx ON payments (invoice_id);

CREATE TABLE held_bills (
  id          SERIAL PRIMARY KEY,
  label       TEXT,
  customer_id INT REFERENCES customers(id),
  cart        JSONB NOT NULL,
  user_id     INT NOT NULL REFERENCES users(id),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE customer_ledger (
  id          SERIAL PRIMARY KEY,
  customer_id INT NOT NULL REFERENCES customers(id),
  entry_type  TEXT NOT NULL,  -- ADVANCE_IN, ADVANCE_USED, ADVANCE_REFUND, ADVANCE_CREDIT, KHATA_SALE, KHATA_PAYMENT, LOYALTY_EARN, LOYALTY_REDEEM, LOYALTY_REVERSE
  amount      NUMERIC(12,2) NOT NULL DEFAULT 0,
  points      NUMERIC(12,2) NOT NULL DEFAULT 0,
  pay_mode    TEXT,           -- CASH/UPI/CARD when money actually moved
  invoice_id  INT REFERENCES invoices(id),
  note        TEXT,
  user_id     INT REFERENCES users(id),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX customer_ledger_customer_idx ON customer_ledger (customer_id);

CREATE TABLE credit_notes (
  id                SERIAL PRIMARY KEY,
  code              TEXT NOT NULL UNIQUE,
  kind              TEXT NOT NULL CHECK (kind IN ('CREDIT_NOTE','GIFT_VOUCHER')),
  customer_id       INT REFERENCES customers(id),
  amount            NUMERIC(12,2) NOT NULL,
  balance           NUMERIC(12,2) NOT NULL,
  source_invoice_id INT REFERENCES invoices(id),
  status            TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','USED','CANCELLED')),
  expires_on        DATE,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------- alterations
CREATE TABLE alterations (
  id              SERIAL PRIMARY KEY,
  invoice_id      INT REFERENCES invoices(id),
  invoice_item_id INT REFERENCES invoice_items(id),
  customer_id     INT REFERENCES customers(id),
  item_desc       TEXT NOT NULL,
  notes           TEXT NOT NULL,
  due_date        DATE,
  status          TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','IN_PROGRESS','READY','DELIVERED')),
  created_by      INT REFERENCES users(id),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------- inventory
CREATE TABLE purchases (
  id          SERIAL PRIMARY KEY,
  supplier    TEXT,
  bill_no     TEXT,
  bill_date   DATE,
  total_cost  NUMERIC(12,2) NOT NULL DEFAULT 0,
  notes       TEXT,
  user_id     INT NOT NULL REFERENCES users(id),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE purchase_items (
  id          SERIAL PRIMARY KEY,
  purchase_id INT NOT NULL REFERENCES purchases(id) ON DELETE CASCADE,
  variant_id  INT NOT NULL REFERENCES variants(id),
  qty         NUMERIC(12,3) NOT NULL CHECK (qty > 0),
  cost_price  NUMERIC(12,2) NOT NULL
);

CREATE TABLE stock_movements (
  id          SERIAL PRIMARY KEY,
  variant_id  INT NOT NULL REFERENCES variants(id),
  qty_change  NUMERIC(12,3) NOT NULL,
  stock_after NUMERIC(12,3) NOT NULL,
  move_type   TEXT NOT NULL CHECK (move_type IN ('OPENING','INWARD','SALE','RETURN','ADJUSTMENT','VOID')),
  reason      TEXT,          -- DAMAGED, MISPLACED, AUDIT_CORRECTION, OTHER
  note        TEXT,
  ref_type    TEXT,
  ref_id      INT,
  user_id     INT REFERENCES users(id),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX stock_movements_variant_idx ON stock_movements (variant_id, created_at);

-- ---------------------------------------------------------------- closing & audit
CREATE TABLE day_closings (
  id            SERIAL PRIMARY KEY,
  business_date DATE NOT NULL UNIQUE,
  opening_cash  NUMERIC(12,2) NOT NULL DEFAULT 0,
  expected_cash NUMERIC(12,2) NOT NULL,
  counted_cash  NUMERIC(12,2) NOT NULL,
  difference    NUMERIC(12,2) NOT NULL,
  summary       JSONB NOT NULL,
  notes         TEXT,
  user_id       INT NOT NULL REFERENCES users(id),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE audit_logs (
  id          SERIAL PRIMARY KEY,
  user_id     INT REFERENCES users(id),
  action      TEXT NOT NULL,   -- LOGIN, DISCOUNT, VOID, STOCK_ADJUST, STOCK_INWARD, PRODUCT_EDIT, PRICE_CHANGE, SETTINGS, RETURN, ...
  entity      TEXT,
  entity_id   INT,
  details     JSONB,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX audit_logs_created_idx ON audit_logs (created_at);

INSERT INTO settings (id, store_name, legal_name, address, city, state_code, gstin, phone, email, upi_vpa, upi_payee_name, receipt_footer)
VALUES (1, 'Hi-Fi Boutique', 'Hi-Fi Boutique', 'Nallur Kandampalayam, Paramathi Velur Main Road', 'Namakkal DT. 637203', '33',
        NULL, NULL, NULL, NULL, 'Hi-Fi Boutique',
        'Exchange within 7 days with bill & tags intact. No cash refunds on sale items.');

INSERT INTO users (name, username, password_hash, pin_hash, role) VALUES
  ('Owner', 'admin', '$2a$10$xnqplyED.W0uME7n7eIXZeP/mkf.hv4Hg7.4HwJ7hL09slE0mlHi6', '$2a$10$oPNpQ82cH6YHU1L3rIgMmeAlWR/oXI72LxmFofdEMArMCPfCC1aWC', 'ADMIN'),
  ('Cashier', 'cashier', '$2a$10$C7cCDA2fg2Ao.5HtY5YJT.OfbNMkI3DVQ4b0esmrG8p/Giat.Be62', NULL, 'CASHIER');
COMMIT;
