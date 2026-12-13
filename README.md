# Sweety — Blood Glucose Tracker

Sweety is a small web application for recording blood glucose readings and reviewing daily and monthly summaries. It uses a React/Vite client, a Node.js/Express API, PostgreSQL, and Prisma.

## Features

- Register and sign in; passwords are stored as bcrypt hashes.
- Authenticated users can add, view, edit, and delete their own readings.
- Readings support Morning (fasting), After breakfast, After lunch, and After dinner.
- Values are validated as whole numbers from 40 to 600 mg/dl. Dates cannot be in the future, and a user can record each slot only once per day, up to four readings per day.
- The dashboard shows recent readings, a latest reading, an overall average, and a simple trend chart.
- Reports show highest, lowest, average (rounded to one decimal place), and count for a selected day, the current month-to-date, and the previous calendar month. The daily report lists its readings and slots.

## Prerequisites

- Node.js 22.18 or newer and npm.
- Docker Desktop with PostgreSQL 17, or an existing PostgreSQL database.

## Database and environment setup

The local development container uses database `sweety_glucose`, username `sweety`, and host port `55432`. If it does not already exist, create it from PowerShell:

```powershell
docker run --name sweety-postgres `
  -e POSTGRES_USER=sweety `
  -e POSTGRES_PASSWORD=YOUR_LOCAL_PASSWORD `
  -e POSTGRES_DB=sweety_glucose `
  -p 55432:5432 `
  -d postgres:17
```

If the container already exists but is stopped, run `docker start sweety-postgres`.

From the repository root, create the server environment file:

```powershell
Copy-Item server\.env.example server\.env
```

Edit `server\.env` and set `DATABASE_URL` to use the same local database password. Set `CLIENT_ORIGIN` to exactly `http://localhost:5173`. Generate independent 32-byte Base64 secrets for `JWT_SECRET` and `CSRF_SECRET` by running this command twice:

```powershell
node -e "console.log(require('node:crypto').randomBytes(32).toString('base64'))"
```

Replace the example secret values with the two generated values. Keep `.env` files private; they are ignored by Git. `TEST_DATABASE_URL` must point to a separate database named `sweety_glucose_test` if database integration tests are added.

## Install and initialize the server

Run from the repository root:

```powershell
Set-Location server
npm install
npm run prisma:generate
npx prisma migrate deploy
npm run db:check
npm run db:seed
```

The repeatable seed creates a synthetic account (`demo@sweety.example.test`, password `Sweety-Demo-2026!`) and sample readings. It only runs against the local `sweety_glucose` database in development mode, and it does not delete or overwrite existing readings.

Start the API in this terminal:

```powershell
npm start
```

The API listens on port `5000`. Keep it running while using the client.

## Install and run the client

Open a second PowerShell terminal from the repository root:

```powershell
Set-Location client
npm install
npm run dev
```

Open `http://localhost:5173`. The Vite development server proxies `/api` requests to `http://localhost:5000`; use the exact `CLIENT_ORIGIN` above for the API's origin and cookie protections.

## Tests and production build

Run the server tests:

```powershell
Set-Location server
node --test
```

Run the client tests and build:

```powershell
Set-Location client
npm test
npm run build
```

The current tests exercise service and route behavior with test doubles; they do not form a full automated PostgreSQL integration suite.

## API overview

- `POST /api/auth/register` and `POST /api/auth/login` create authenticated sessions using cookies. `POST /api/auth/logout` clears them.
- `GET /api/readings` lists the signed-in user's readings. `GET /api/readings/:id`, `POST /api/readings`, `PATCH /api/readings/:id`, and `DELETE /api/readings/:id` provide reading CRUD.
- `GET /api/reports?date=YYYY-MM-DD` returns the daily, month-to-date, and previous-month summaries for the signed-in user. The date is optional and defaults to the current UTC date.
- Authenticated writes require the CSRF cookie/header pair and an exact allowed Origin.

## Screenshots

Screenshots use synthetic demo data:

- [Registration](./screenshots/01-registration.png)
- [Dashboard](./screenshots/02-dashboard.png)
- [Add reading](./screenshots/03-add-reading.png)
- [Reports](./screenshots/04-reports.png)

## Notes

- Reading dates are date-only values interpreted at UTC midnight. Report day/month boundaries and the default report date also use UTC.
- Month-to-date covers the first day of the current UTC month through the current UTC date. The previous-month report covers the entire preceding UTC calendar month.
- Empty report periods show no readings, with null glucose metrics and a count of zero; the interface displays these metrics as dashes.
- The application is for personal tracking and does not provide medical diagnosis or treatment advice.
- Automated PostgreSQL integration tests are not currently included.
