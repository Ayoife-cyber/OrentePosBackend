# Restaurant & Lounge POS — Backend API

Express.js + MongoDB (Mongoose) REST API powering the single-business Restaurant & Lounge POS Management System.

## Features
- **First-admin setup** (`POST /api/auth/setup`) with atomic race-condition guard and optional `SETUP_KEY`
- **JWT HTTP-only cookie auth** (`pos_token`) with CSRF header protection (`x-requested-with: pos-app`), rate limiting, and `ADMIN` / `CASHIER` RBAC
- **Menu Management** — Categories & Products (no inventory/stock tracking); historical sales snapshot product name & unit price
- **Authoritative Server-Side Billing** — Recalculates subtotal, discounts, configurable service charge, and VAT (inclusive or exclusive) strictly from DB prices & BusinessSettings
- **Payments & Split Payments** — Cash (with change calculation), Bank Transfer, Card, partial payments, pending orders, and concurrency-safe updates
- **Auditable Refunds & Audit Logs** — Admin-only full/partial refunds with mandatory reason; completed sales cannot be destroyed
- **Real-Time Reports & CSV Export** — Daily, weekly, monthly, custom range, and dashboard metrics calculated directly from MongoDB sales
- **Business & Thermal Receipt Settings** — Nigerian Naira (`₦`) default, 58mm/80mm preferences, branding, and printer preferences

## Local Setup

1. Install dependencies:
   ```bash
   npm install
   ```

2. Create `.env` from `.env.example`:
   ```bash
   cp .env.example .env
   ```
   Generate a secure `JWT_SECRET` (at least 32 characters):
   ```bash
   node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
   ```
   Set `MONGODB_URI` to either your local MongoDB instance (`mongodb://127.0.0.1:27017/restaurant_pos`) or your MongoDB Atlas connection string.

3. Start the API:
   ```bash
   npm run dev
   ```
   Verify health at `http://localhost:5000/api/health`.

## MongoDB Atlas Setup
1. Create a free/paid cluster at [MongoDB Atlas](https://www.mongodb.com/atlas).
2. Create a database user with read/write access to your database (e.g. `restaurant_pos`).
3. Under **Network Access**, allow your Render outbound IPs (or `0.0.0.0/0` if required by Render's dynamic IPs) and enforce strong DB credentials + TLS.
4. Copy the SRV connection string into `MONGODB_URI`.
5. Enable automated cloud backups / snapshots in Atlas for financial data durability.

## Deployment on Render
1. Create a new **Web Service** pointing to this backend repository.
2. **Build Command:** `npm install`
3. **Start Command:** `npm start`
4. **Environment Variables:**
   - `NODE_ENV=production`
   - `MONGODB_URI=<your-mongodb-atlas-uri>`
   - `JWT_SECRET=<64+ random hex chars>`
   - `JWT_EXPIRES_HOURS=8`
   - `CLIENT_URL=https://your-frontend.vercel.app` (no trailing slash)
   - `SETUP_KEY=<strong secret key for first-admin initialization>`
5. Once deployed, visit your frontend's `/setup` page to create the first administrator account.

## API Overview
- `GET /api/health`
- `GET /api/auth/setup-status`, `POST /api/auth/setup`, `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`
- `GET/POST/PUT/DELETE /api/categories`, `POST /api/categories/seed-defaults`
- `GET/POST/PUT/DELETE /api/products`
- `GET/POST /api/sales`, `GET /api/sales/:id`, `GET /api/sales/:id/receipt`, `POST /api/sales/:id/payments`, `POST /api/sales/:id/refunds`
- `GET /api/reports/dashboard|daily|weekly|monthly|custom|export`
- `GET/POST/PUT/DELETE /api/staff`, `GET /api/staff/:id/activity`
- `GET/PUT /api/settings`
- `GET /api/audit-logs`
