# PostgreSQL setup

Use Node.js 22.18 or newer to run the generated Prisma Client.

## Local PostgreSQL with Docker

The local PostgreSQL 17 container is named `sweety-postgres`. It listens on port `5432` inside the container, published as `localhost:55432`. It uses database `sweety_glucose` and username `sweety`. Keep the container running while using the app.

If you need to create the container, replace `YOUR_LOCAL_PASSWORD` with a local development password:

```powershell
docker run --name sweety-postgres `
  -e POSTGRES_USER=sweety `
  -e POSTGRES_PASSWORD=YOUR_LOCAL_PASSWORD `
  -e POSTGRES_DB=sweety_glucose `
  -p 55432:5432 `
  -d postgres:17
```

From this directory, copy `.env.example` to `.env` and replace `YOUR_LOCAL_PASSWORD` with the same password:

```env
DATABASE_URL="postgresql://sweety:YOUR_LOCAL_PASSWORD@localhost:55432/sweety_glucose?schema=public"
TEST_DATABASE_URL="postgresql://sweety:YOUR_LOCAL_PASSWORD@localhost:55432/sweety_glucose_test?schema=public"
CLIENT_ORIGIN="http://localhost:5173"
JWT_SECRET="replace-with-a-unique-random-secret"
CSRF_SECRET="replace-with-a-different-unique-random-secret"
NODE_ENV="development"
```

URL-encode any special characters in the password. `.env` is ignored by Git; do not commit real credentials.

Generate `JWT_SECRET` and `CSRF_SECRET` independently; do not reuse either value. For each secret, generate 32 random bytes encoded as base64:

```powershell
node -e "console.log(require('node:crypto').randomBytes(32).toString('base64'))"
```

`CLIENT_ORIGIN` must be the exact frontend origin, including scheme and port. Credentialed CORS must allow only this origin, never `*`.

The authentication design uses a one-hour JWT in an `HttpOnly`, `SameSite=Lax`, `Path=/` cookie with a matching one-hour `Max-Age`. Set `Secure` in production. Never return the JWT in a response body or expose it to frontend JavaScript.

After each successful registration or login, issue a fresh CSRF token bound to that JWT's `jti`; do not reuse an anonymous token. Store the signed double-submit token in a separate JavaScript-readable (not `HttpOnly`) cookie. For authenticated state-changing requests, verify its HMAC signature with `CSRF_SECRET`, compare the submitted custom-header token with the cookie token using a constant-time comparison, and require an exact `Origin` match to `CLIENT_ORIGIN`. Registration and login must also require an exact `Origin` match. The CSRF token is not the JWT. Logout clears both the JWT and CSRF cookies; because the JWT is stateless, a copied token remains valid until its one-hour expiry.

## Authentication API

The API exposes `POST /api/auth/register` with `{ "name", "email", "password" }`, `POST /api/auth/login` with `{ "email", "password" }`, and `POST /api/auth/logout`. Register returns `201` and login returns `200`, each with a public `user` object. Duplicate registration returns `409`; invalid login credentials return `401`. JWTs are only sent in the `access_token` HttpOnly cookie, never in the JSON response.

The `csrf_token` cookie is readable by the browser client. Send its value in the `X-CSRF-Token` header for logout and other authenticated state-changing requests. Browser requests must include credentials and use the exact configured `CLIENT_ORIGIN`; logout returns `204` and clears both cookies.

## Glucose readings API

All reading endpoints require the authenticated `access_token` cookie. `GET /api/readings` lists the current user's readings, and `GET /api/readings/:id` retrieves one of their readings. `POST /api/readings` creates a reading from `{ "date": "YYYY-MM-DD", "timeSlot": "MORNING", "value": 100 }`. `PATCH /api/readings/:id` updates any subset of `date`, `timeSlot`, and `value`; `DELETE /api/readings/:id` deletes the reading. Every write also requires the `csrf_token` cookie, a matching `X-CSRF-Token` header, and the exact configured `CLIENT_ORIGIN`.

Valid `timeSlot` values are `MORNING`, `AFTER_BREAKFAST`, `AFTER_LUNCH`, and `AFTER_DINNER`. Dates are date-only values stored at UTC midnight; future-date validation uses the current UTC calendar date. Values must be whole numbers from 40 through 600 mg/dl. A user can have only one reading per slot per date and no more than four readings per date.

## Glucose reports API

`GET /api/reports?date=YYYY-MM-DD` requires authentication and returns daily, month-to-date, and previous-month summaries for the authenticated user. The optional `date` selects the daily report and defaults to the current UTC date. Month-to-date covers the first day of the current UTC month through today; previous month covers the complete previous UTC calendar month. Date filters use UTC date-only boundaries.

Each period returns `highest`, `lowest`, `average` (rounded to one decimal place), and `count`. Empty periods return `null` for the three glucose metrics and `0` for `count`; the daily report also returns an empty `readings` array. The daily report includes each reading's date, time slot, value, and ID.

## Demo seed data

After applying migrations, run `npm run db:seed` from the `server` directory. It creates or updates the synthetic `demo@sweety.example.test` account (password `Sweety-Demo-2026!`) and inserts ten sample readings. Re-running it skips readings that already exist and never deletes readings.

For safety, the script requires `NODE_ENV=development`, a local PostgreSQL host, and a database named exactly `sweety_glucose`; it refuses test or production configurations. These credentials are for local assessment use only.

Integration-test setup must perform all safety checks before constructing a Prisma client or opening any database connection. Require `NODE_ENV=test` and `TEST_DATABASE_URL`; fail if either is missing or malformed. Parse the test URL and require its database name to be exactly `sweety_glucose_test`; reject a URL that matches `DATABASE_URL` or targets `sweety_glucose`. Never fall back to `DATABASE_URL`. Run migrations, cleanup, or other destructive test setup only after these checks pass. Create the test database separately before integration tests are introduced.

Generate the Prisma Client and verify the database connection:

```powershell
npm run prisma:generate
npm run db:check
```

The connection check runs `SELECT 1` and disconnects afterward. The Prisma schema defines `User` and `GlucoseReading`; the initial migration has been applied to the configured development database.
