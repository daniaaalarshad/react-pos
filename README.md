# D-POS

React/Vite POS with React Router, a local Node/Express API, and PostgreSQL hosted on Aiven. The browser calls `/api`; database credentials stay on the server.

## Package structure

- `frontend/`: React/Vite source, its own `package.json`, and `node_modules/`.
- `server/`: Express API, database scripts and tests, its own `package.json`, and `node_modules/`.
- `server/.env`, `server/.env.example`, and `server/certs/`: backend configuration and TLS certificates.

This is a pnpm workspace with one shared lockfile. Run `pnpm install` from the root to install both packages. Each package has its own dependency links in its own `node_modules`; pnpm keeps deduplicated package storage in the root `node_modules/.pnpm` directory.

From the repository root, use the commands below. Inside either package you can run `pnpm dev`; inside `frontend` use `pnpm build`, and inside `server` use `pnpm start`. The frontend build is written to `frontend/dist` and served by the backend in production. Backend configuration lives in `server/.env` and certificates in `server/certs/`; relative certificate paths resolve from `server/` regardless of the working directory. Vite reads only `PORT` from the backend configuration for its development proxy.

## Set up Aiven PostgreSQL

1. Sign in at https://console.aiven.io and create a **PostgreSQL** service. Choose a region near your store and review the plan price. Wait for the service to be running.
2. Open its **Overview** page. Copy the host, port, database, username, and password from connection information. Download the **CA certificate**.
3. Copy `server/.env.example` to `server/.env` and fill in the connection values. Quote the password if it contains `#` or spaces. Never use `VITE_` variables for database credentials.
4. Create a `server/certs` folder and save the downloaded certificate as `server/certs/ca.pem` (the default `PGSSLROOTCERT=./certs/ca.pem` is relative to `server/`), or change `PGSSLROOTCERT` to its path. `.env` and `certs/` are git-ignored. TLS certificate verification is required.
5. Run:

   ```sh
   pnpm install
   pnpm --dir server db:setup
   ```

6. Optional: `pnpm --dir server db:seed <user-id>` loads the sample grocery catalog only if that registered user has an empty POS workspace. Otherwise add your own categories and suppliers first, then products.
7. Start the API and frontend in separate terminals:

   ```sh
   pnpm --dir server dev
   ```

   ```sh
   pnpm --dir frontend dev
   ```

Open the Vite address printed in the second terminal. The API defaults to `http://127.0.0.1:3001`. Restart both servers after changing `PORT`.

Official connection guide: https://aiven.io/docs/products/postgresql/howto/connect-node

## Data and sales

- Products, categories, suppliers, and completed sales now come from PostgreSQL. Connection failures appear in the UI; there is no silent localStorage fallback.
- Existing browser-local demo records are left untouched, but are not automatically imported. Keep them if you want them migrated later.
- Sales use database prices. Stock deduction and the sale record commit in one transaction. Product row locks prevent overselling; retrying the same sale reference cannot deduct stock twice.
- Cash/Card payments remain simulated. Recording a sale does not process a bank payment. Prices use PKR. Products and sales carry a database currency of PKR; legacy `*_cents` columns store paisa (100 per rupee). Existing amounts are relabeled without exchange-rate conversion. New sales have no added tax; historical sales retain their original amounts.
- An unfinished sale stays in memory while navigating, but is lost on refresh. After an uncertain network result, retry without editing the sale. After a refresh, check transaction history before re-entering an uncertain sale.

## Navigation and build

Routes: `/` (main menu: POS and Rolling credit system), `/pos` (POS dashboard), `/register`, `/sales` (all recorded sales), `/overview`, `/products`, `/categories`, `/suppliers` (supplier management in POS), `/gurrai` (placeholder workspace). Unknown routes redirect home. Search and category filters use URL parameters. Browser Back/Forward and direct links work.

```sh
pnpm -r test
pnpm --dir frontend build
pnpm --dir server start
```

`pnpm --dir server start` serves the built frontend and API on `http://127.0.0.1:3001`, including the SPA route fallback. Vite proxies `/api` in development. `vite preview` alone does not serve the backend.

The API listens on `0.0.0.0` and allows the configured local and Render hosts/origins. Set NODE_ENV=production for Secure session cookies. Business admin authentication and email password reset are implemented; password reset requires the configuration below. Email verification and additional staff accounts are not implemented.

## Verification

Unit tests cover validation, server pricing, retries, stock rejection, and rollback using a database double. A real Aiven service is needed to verify TLS, migrations, and PostgreSQL concurrency.

After setup, create a category, supplier, and product; record a sale; reload to confirm persistence; check stock and Overview. Run `pnpm --dir server db:setup` again to confirm it preserves data. This repository does not create a cloud service.

## Business admin accounts

Open `/signup` to register a business name, admin name, email, and password (12–128 characters). Use `/login` to sign in; the POS register remains at `/register`. Each account owns a business workspace. All business tables share one database and use `user_id`; the server obtains that ID from the verified session, never from browser-supplied ownership fields. Composite foreign keys prevent products and Gurrai entries from referencing another user's records. Names and SKUs are unique within a user, not across businesses.

Passwords use salted scrypt hashes. Sessions use random opaque HttpOnly, SameSite=Strict cookies; only token hashes are stored, with a 12-hour expiry. Logout revokes the session. Authentication attempts are limited per IP in each API process. Multi-instance hosting should use a shared rate limiter and properly configured trusted proxies.

## Password reset setup

The login page includes **Forgot password?**. Email links open `/reset-password`, expire after 30 minutes, and work once. A successful reset revokes existing sessions. Tokens are stored only as SHA-256 hashes; the raw token stays in the email link's URL fragment, not server access logs. Requests return the same confirmation for registered and unknown addresses, with a one-minute per-account email cooldown.

Before deploying, run `npm run db:setup --prefix server` against the same database Render uses. This adds the password-reset table without replacing existing data.

Configure these server environment variables on Render:

- `APP_URL=https://react-pos-l5f7.onrender.com` (locally use the browser-facing frontend URL).
- `BREVO_API_KEY`: create a Brevo API key under **SMTP & API > API Keys**. Use an API key, not an SMTP key.
- `RESET_EMAIL_FROM`: add and verify an email address you control in Brevo **Settings > Senders, Domains, IPs > Senders**, then use `D-POS <your-verified-email@example.com>` (a plain email address also works). Ensure transactional sending is activated on your Brevo account.

See [Brevo’s transactional email API](https://developers.brevo.com/reference/send-transac-email). The server uses HTTPS rather than SMTP and checks that the provider accepted the message. Save and redeploy after setting these values. The Render subdomain hosts the app; it is not a sender domain you control. No email credentials belong in frontend variables or Git. Without configuration, the reset form reports that password reset is unavailable. Provider delivery failures are logged without exposing the recipient or token; check provider delivery logs if a message does not arrive.

Verify delivery using an account you control, follow its link, choose a new password, and confirm that the old password and old sessions no longer work. Automated tests use a database double and do not send real email.

Run `pnpm --dir server db:setup` before starting the API. The versioned migration preserves old data under a disabled, unassigned user. Registration always starts empty and cannot claim existing records. To assign the previous workspace to its owner, register that owner's account, leave it empty, and run this operator-only command from the repository root:

```sh
node server/assign-existing.js owner@example.com
```

The assignment is atomic and refuses a nonempty destination. Future staff support will need an explicit membership model because `user_id` currently identifies the owning admin.

Run `pnpm --dir server test` and `pnpm --dir frontend test` for unit tests. Set `INTEGRATION_TESTS=1` and run `node --test server/auth.integration.test.js` to exercise real PostgreSQL registration, login/logout, expiry, duplicate records, and cross-user access. This test creates two temporary accounts and removes their data afterward.
