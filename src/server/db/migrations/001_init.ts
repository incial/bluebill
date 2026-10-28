/**
 * Schema v1. Conventions:
 *  - money is bigint PAISE, never floating point; tax rates are integer basis points (1800 = 18%)
 *  - every owned row carries user_id, and cross-table references include it (composite FKs) so a row can
 *    never point at another account's data
 *  - integrity rules live in the database (CHECKs, FKs, partial/unique indexes), not only in application code
 */
const sql = `
CREATE TABLE users (
  id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  google_sub    text NOT NULL UNIQUE,
  email         text NOT NULL,
  name          text NOT NULL DEFAULT '',
  picture       text NOT NULL DEFAULT '',
  role          text NOT NULL DEFAULT 'user'   CONSTRAINT users_role_check   CHECK (role IN ('user', 'admin')),
  status        text NOT NULL DEFAULT 'active' CONSTRAINT users_status_check CHECK (status IN ('active', 'suspended')),
  created_at    timestamptz NOT NULL DEFAULT now(),
  last_login_at timestamptz,
  CONSTRAINT users_email_lowercase CHECK (email = lower(email))
);
CREATE UNIQUE INDEX users_email_key ON users (email);
CREATE INDEX users_created_idx ON users (created_at DESC, id DESC);

CREATE TABLE sessions (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id    bigint NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE,
  user_agent text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL
);
CREATE INDEX sessions_user_idx ON sessions (user_id);
CREATE INDEX sessions_expires_idx ON sessions (expires_at);

CREATE TABLE businesses (
  user_id             bigint PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  name                text NOT NULL DEFAULT '',
  address             text NOT NULL DEFAULT '',
  email               text NOT NULL DEFAULT '',
  phone               text NOT NULL DEFAULT '',
  footer              text NOT NULL DEFAULT '',
  upi                 text NOT NULL DEFAULT '',
  account_name        text NOT NULL DEFAULT '',
  account_number      text NOT NULL DEFAULT '',
  ifsc                text NOT NULL DEFAULT '',
  gstin               text NOT NULL DEFAULT '' CONSTRAINT businesses_gstin_check CHECK (gstin = '' OR gstin ~ '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$'),
  logo                text NOT NULL DEFAULT '' CONSTRAINT businesses_logo_size CHECK (char_length(logo) <= 400000),
  template            text NOT NULL DEFAULT 'standard' CONSTRAINT businesses_template_check CHECK (template IN ('standard', 'compact', 'receipt')),
  default_tax_bp      integer NOT NULL DEFAULT 1800 CONSTRAINT businesses_tax_check CHECK (default_tax_bp BETWEEN 0 AND 10000),
  invoice_prefix      text NOT NULL DEFAULT 'INV' CONSTRAINT businesses_prefix_check CHECK (char_length(invoice_prefix) BETWEEN 1 AND 20),
  next_invoice_number integer NOT NULL DEFAULT 1 CONSTRAINT businesses_next_check CHECK (next_invoice_number >= 1),
  updated_at          timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE business_notes (
  id       bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id  bigint NOT NULL REFERENCES businesses (user_id) ON DELETE CASCADE,
  position smallint NOT NULL CHECK (position >= 0),
  label    text NOT NULL DEFAULT '',
  body     text NOT NULL DEFAULT '',
  UNIQUE (user_id, position)
);

CREATE TABLE gst_filings (
  user_id     bigint NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  period      char(7) NOT NULL CONSTRAINT gst_filings_period_check CHECK (period ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  return_type text NOT NULL CONSTRAINT gst_filings_type_check CHECK (return_type IN ('GSTR-1', 'GSTR-3B')),
  filed_at    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, period, return_type)
);

CREATE TABLE customers (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id    bigint NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  name       text NOT NULL CONSTRAINT customers_name_check CHECK (btrim(name) <> ''),
  contact    text NOT NULL DEFAULT '',
  email      text NOT NULL DEFAULT '',
  phone      text NOT NULL DEFAULT '',
  address    text NOT NULL DEFAULT '',
  gstin      text NOT NULL DEFAULT '' CONSTRAINT customers_gstin_check CHECK (gstin = '' OR gstin ~ '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$'),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, user_id)
);
CREATE INDEX customers_user_name_idx ON customers (user_id, lower(name), id);

CREATE TABLE invoices (
  id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id      bigint NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  customer_id  bigint,
  number       text NOT NULL CONSTRAINT invoices_number_check CHECK (btrim(number) <> ''),
  public_token text NOT NULL UNIQUE CONSTRAINT invoices_token_check CHECK (char_length(public_token) >= 22),
  issue_date   date NOT NULL,
  due_date     date NOT NULL,
  tax_bp       integer NOT NULL DEFAULT 0 CONSTRAINT invoices_tax_check CHECK (tax_bp BETWEEN 0 AND 10000),
  status       text NOT NULL CONSTRAINT invoices_status_check CHECK (status IN ('draft', 'sent', 'paid')),
  paid_on      date,
  style        text NOT NULL DEFAULT 'standard' CONSTRAINT invoices_style_check CHECK (style IN ('standard', 'compact', 'receipt')),
  pay_reported boolean NOT NULL DEFAULT false,
  recur_every  text CONSTRAINT invoices_recur_check CHECK (recur_every IN ('Weekly', 'Monthly', 'Quarterly', 'Yearly')),
  recur_next   date,
  cust_name    text NOT NULL CONSTRAINT invoices_cust_name_check CHECK (btrim(cust_name) <> ''),
  cust_contact text NOT NULL DEFAULT '',
  cust_email   text NOT NULL DEFAULT '',
  cust_phone   text NOT NULL DEFAULT '',
  cust_address text NOT NULL DEFAULT '',
  cust_gstin   text NOT NULL DEFAULT '',
  subtotal     bigint NOT NULL CONSTRAINT invoices_subtotal_check CHECK (subtotal >= 0),
  tax_amount   bigint NOT NULL CONSTRAINT invoices_tax_amount_check CHECK (tax_amount >= 0),
  total        bigint NOT NULL,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, user_id),
  CONSTRAINT invoices_user_number_key UNIQUE (user_id, number),
  CONSTRAINT invoices_total_check CHECK (total = subtotal + tax_amount),
  CONSTRAINT invoices_due_after_issue CHECK (due_date >= issue_date),
  CONSTRAINT invoices_paid_consistent CHECK ((status = 'paid') = (paid_on IS NOT NULL)),
  CONSTRAINT invoices_recur_consistent CHECK ((recur_every IS NULL) = (recur_next IS NULL)),
  CONSTRAINT invoices_customer_owner_fk FOREIGN KEY (customer_id, user_id) REFERENCES customers (id, user_id) ON DELETE SET NULL (customer_id)
);
-- Lists and reports always start from one account's invoices:
CREATE INDEX invoices_user_issue_idx   ON invoices (user_id, issue_date DESC, id DESC);
CREATE INDEX invoices_user_status_due  ON invoices (user_id, status, due_date);
CREATE INDEX invoices_user_paid_idx    ON invoices (user_id, paid_on) WHERE status = 'paid';
CREATE INDEX invoices_customer_idx     ON invoices (customer_id) WHERE customer_id IS NOT NULL;
CREATE INDEX invoices_recur_idx        ON invoices (user_id, recur_next) WHERE recur_every IS NOT NULL;

CREATE TABLE invoice_items (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  invoice_id  bigint NOT NULL REFERENCES invoices (id) ON DELETE CASCADE,
  position    smallint NOT NULL CHECK (position >= 0),
  name        text NOT NULL CONSTRAINT invoice_items_name_check CHECK (btrim(name) <> ''),
  description text NOT NULL DEFAULT '',
  qty         numeric(12, 3) NOT NULL CONSTRAINT invoice_items_qty_check CHECK (qty > 0),
  rate        bigint NOT NULL CONSTRAINT invoice_items_rate_check CHECK (rate >= 0),
  amount      bigint NOT NULL CONSTRAINT invoice_items_amount_check CHECK (amount >= 0),
  UNIQUE (invoice_id, position)
);

CREATE TABLE expenses (
  id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id      bigint NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  expense_date date NOT NULL,
  category     text NOT NULL CONSTRAINT expenses_category_check CHECK (category IN ('Software', 'Rent', 'Contractors', 'Travel', 'Printing', 'Other')),
  name         text NOT NULL DEFAULT '',
  amount       bigint NOT NULL CONSTRAINT expenses_amount_check CHECK (amount > 0),   -- before GST
  gst          bigint NOT NULL DEFAULT 0 CONSTRAINT expenses_gst_check CHECK (gst >= 0),
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX expenses_user_date_idx ON expenses (user_id, expense_date DESC, id DESC);

CREATE TABLE audit_log (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id     bigint REFERENCES users (id) ON DELETE SET NULL,
  actor_email text NOT NULL DEFAULT '',
  action      text NOT NULL,
  detail      text NOT NULL DEFAULT '',
  ip          text NOT NULL DEFAULT '',
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX audit_created_idx ON audit_log (created_at DESC, id DESC);
CREATE INDEX audit_user_idx ON audit_log (user_id, created_at DESC);
`;

export default sql;
