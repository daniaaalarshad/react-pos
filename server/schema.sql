CREATE SCHEMA IF NOT EXISTS counter_pos;
CREATE TABLE IF NOT EXISTS counter_pos.customers (
  id serial PRIMARY KEY,
  name text NOT NULL CHECK (
    length(name) BETWEEN 1 AND 80
  ),
  phone text NOT NULL DEFAULT '' CHECK (length(phone) <= 50),
  address text NOT NULL DEFAULT '' CHECK (length(address) <= 300)
);
CREATE TABLE IF NOT EXISTS counter_pos.categories (
  name text PRIMARY KEY CHECK (
    length(name) BETWEEN 1 AND 80
  )
);
CREATE TABLE IF NOT EXISTS counter_pos.customer_entries (
  id uuid PRIMARY KEY,
  customer_id integer NOT NULL REFERENCES counter_pos.customers(id),
  type text NOT NULL CHECK (type IN ('sale', 'payment')),
  amount_paisa integer NOT NULL CHECK (
    amount_paisa BETWEEN 1 AND 1000000000
  ),
  description text NOT NULL DEFAULT '',
  date timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE counter_pos.customer_entries
DROP CONSTRAINT IF EXISTS customer_entries_amount_paisa_check;
ALTER TABLE counter_pos.customer_entries
ADD CONSTRAINT customer_entries_amount_paisa_check
CHECK (amount_paisa BETWEEN 1 AND 1000000000);
ALTER TABLE counter_pos.customer_entries DROP CONSTRAINT IF EXISTS customer_entries_description_check;
CREATE INDEX IF NOT EXISTS customer_entries_customer ON counter_pos.customer_entries(customer_id, date);
CREATE UNIQUE INDEX IF NOT EXISTS category_name_unique ON counter_pos.categories (lower(name));
CREATE TABLE IF NOT EXISTS counter_pos.suppliers (
  id serial PRIMARY KEY,
  name text NOT NULL UNIQUE CHECK (
    length(name) BETWEEN 1 AND 80
  ),
  contact text NOT NULL DEFAULT '',
  phone text NOT NULL DEFAULT ''
);
CREATE UNIQUE INDEX IF NOT EXISTS supplier_name_unique ON counter_pos.suppliers (lower(name));
CREATE TABLE IF NOT EXISTS counter_pos.products (
  id serial PRIMARY KEY,
  name text NOT NULL,
  sku text NOT NULL,
  category text NOT NULL REFERENCES counter_pos.categories(name),
  supplier text REFERENCES counter_pos.suppliers(name) ON UPDATE CASCADE,
  price_cents integer NOT NULL CHECK (
    price_cents BETWEEN 0 AND 99999900
  ),
  stock integer NOT NULL CHECK (
    stock BETWEEN 0 AND 999999
  ),
  unit text NOT NULL,
  emoji text NOT NULL DEFAULT '',
  color text NOT NULL DEFAULT '#e8eddf'
);
CREATE UNIQUE INDEX IF NOT EXISTS product_sku_unique ON counter_pos.products (lower(sku));
CREATE TABLE IF NOT EXISTS counter_pos.sales (
  id uuid PRIMARY KEY,
  date timestamptz NOT NULL DEFAULT now(),
  items jsonb NOT NULL,
  subtotal_cents bigint NOT NULL CHECK (subtotal_cents >= 0),
  tax_cents bigint NOT NULL CHECK (tax_cents >= 0),
  total_cents bigint NOT NULL CHECK (total_cents = subtotal_cents + tax_cents),
  payment text NOT NULL CHECK (payment IN ('Cash', 'Card')),
  request jsonb NOT NULL
);
-- Currency is explicit for both existing records and future inserts.
-- Existing numeric amounts are relabeled, not exchange-rate converted.
-- Legacy *_cents columns store hundredths of PKR (paisa).
ALTER TABLE counter_pos.products
ADD COLUMN IF NOT EXISTS currency text NOT NULL DEFAULT 'PKR' CHECK (currency = 'PKR');
ALTER TABLE counter_pos.sales
ADD COLUMN IF NOT EXISTS currency text NOT NULL DEFAULT 'PKR' CHECK (currency = 'PKR');
COMMENT ON COLUMN counter_pos.products.price_cents IS 'Price in paisa (1 PKR = 100 paisa); legacy column name.';
COMMENT ON COLUMN counter_pos.sales.subtotal_cents IS 'Subtotal in paisa (1 PKR = 100 paisa); legacy column name.';
COMMENT ON COLUMN counter_pos.sales.tax_cents IS 'Historical tax in paisa; new sales have zero tax.';
COMMENT ON COLUMN counter_pos.sales.total_cents IS 'Total in paisa (1 PKR = 100 paisa); legacy column name.';
