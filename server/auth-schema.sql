CREATE TABLE counter_pos.users (
 id uuid PRIMARY KEY,
 business_name text NOT NULL,
 name text NOT NULL,
 email text UNIQUE,
 password_hash text,
 created_at timestamptz NOT NULL DEFAULT now()
);
-- Preserve pre-login records under an account that cannot sign in.
INSERT INTO counter_pos.users(id,business_name,name)
VALUES ('00000000-0000-4000-8000-000000000000','Existing unassigned business','Unassigned');
CREATE TABLE counter_pos.sessions (
 token_hash text PRIMARY KEY,
 user_id uuid NOT NULL REFERENCES counter_pos.users(id) ON DELETE CASCADE,
 expires_at timestamptz NOT NULL
);
CREATE INDEX sessions_expiry ON counter_pos.sessions(expires_at);
DO $$
DECLARE table_name text;
BEGIN
 FOREACH table_name IN ARRAY ARRAY['customers','customer_entries','categories','suppliers','products','sales'] LOOP
  EXECUTE format('ALTER TABLE counter_pos.%I ADD COLUMN user_id uuid REFERENCES counter_pos.users(id)',table_name);
  EXECUTE format('UPDATE counter_pos.%I SET user_id = %L',table_name,'00000000-0000-4000-8000-000000000000');
  EXECUTE format('ALTER TABLE counter_pos.%I ALTER COLUMN user_id SET NOT NULL',table_name);
  EXECUTE format('CREATE INDEX ON counter_pos.%I(user_id)',table_name);
 END LOOP;
END $$;
ALTER TABLE counter_pos.products DROP CONSTRAINT products_category_fkey;
ALTER TABLE counter_pos.products DROP CONSTRAINT products_supplier_fkey;
ALTER TABLE counter_pos.categories DROP CONSTRAINT categories_pkey;
ALTER TABLE counter_pos.categories ADD PRIMARY KEY(user_id,name);
DROP INDEX counter_pos.category_name_unique;
CREATE UNIQUE INDEX category_name_unique ON counter_pos.categories(user_id,lower(name));
ALTER TABLE counter_pos.suppliers DROP CONSTRAINT suppliers_name_key;
ALTER TABLE counter_pos.suppliers ADD UNIQUE(user_id,name);
DROP INDEX counter_pos.supplier_name_unique;
CREATE UNIQUE INDEX supplier_name_unique ON counter_pos.suppliers(user_id,lower(name));
DROP INDEX counter_pos.product_sku_unique;
CREATE UNIQUE INDEX product_sku_unique ON counter_pos.products(user_id,lower(sku));
ALTER TABLE counter_pos.products ADD FOREIGN KEY(user_id,category) REFERENCES counter_pos.categories(user_id,name);
ALTER TABLE counter_pos.products ADD FOREIGN KEY(user_id,supplier) REFERENCES counter_pos.suppliers(user_id,name) ON UPDATE CASCADE;
ALTER TABLE counter_pos.customers ADD UNIQUE(user_id,id);
ALTER TABLE counter_pos.customer_entries DROP CONSTRAINT customer_entries_customer_id_fkey;
ALTER TABLE counter_pos.customer_entries ADD FOREIGN KEY(user_id,customer_id) REFERENCES counter_pos.customers(user_id,id);
ALTER TABLE counter_pos.customer_entries DROP CONSTRAINT customer_entries_pkey;
ALTER TABLE counter_pos.customer_entries ADD PRIMARY KEY(user_id,id);
ALTER TABLE counter_pos.sales DROP CONSTRAINT sales_pkey;
ALTER TABLE counter_pos.sales ADD PRIMARY KEY(user_id,id);
CREATE INDEX sales_user_date ON counter_pos.sales(user_id,date);
CREATE INDEX entries_user_customer_date ON counter_pos.customer_entries(user_id,customer_id,date);
