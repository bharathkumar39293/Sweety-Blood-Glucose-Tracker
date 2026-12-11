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
```

URL-encode any special characters in the password. `.env` is ignored by Git; do not commit real credentials.

Generate the Prisma Client and verify the database connection:

```powershell
npm run prisma:generate
npm run db:check
```

The connection check runs `SELECT 1` and disconnects afterward. The Prisma schema intentionally has no models yet; no tables or migrations are created by these commands.
