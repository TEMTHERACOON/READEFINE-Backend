# READIFY Backend

Express (JavaScript, ES modules) API for READEFINE. Neon provides PostgreSQL storage
and authentication data; Gemini powers the answer checker.

## Setup

```bash
npm install
npm run dev    # http://localhost:3000/api/health
```

Requires Node 20+. Optional overrides: `PORT` (default `3000`) and `CORS_ORIGIN`
(comma-separated frontend origins; defaults include `http://localhost:5500` and
`http://localhost:5173`). Configure `DATABASE_URL`, `NEON_AUTH_BASE_URL`, and `GEMINI_API_KEY` in `.env` using
`.env.sample` as a template. Enable Managed Better Auth on the same Neon branch used by
`DATABASE_URL`, set `NEON_AUTH_BASE_URL` from **Settings → Better Auth → Project Info**,
and add your frontend origin to Neon Auth's trusted domains. Apply
`sql/progress.sql` after enabling Auth in Neon. Keep database credentials in the backend only.
Existing local-auth accounts must register with Neon Managed Better Auth; existing progress
can be associated by email when both the old user and new Neon Auth account exist.

## Deploying (e.g. Render)

The `.env` file is gitignored and is **not** deployed. Set the environment variables in your
hosting provider's dashboard instead (Render: **Environment** → **Add Environment Variable**):
`PORT` (Render sets this automatically), `CORS_ORIGIN`, `DATABASE_URL`, `NEON_AUTH_BASE_URL`,
`GEMINI_API_KEY`, and optionally `GEMINI_MODEL`. The `start` script runs
`node src/server.js` without `--env-file`, so it relies on those injected variables.

Deploy `READIFINE-Frontend` to Vercel with its `vercel.json` API rewrite. This proxies
`/api` through the frontend origin so Managed Better Auth's session cookie is available
to the Express API.

## Structure

```
src/
  server.js                 # starts the HTTP server
  app.js                    # express app: middleware, routes, error handling
  config/
    env.js                  # app configuration (port, CORS origin)
  routes/                   # URL -> controller mapping, one file per feature
    index.js                # mounts all feature routes under /api
  controllers/              # handle req/res, call services
  services/                 # business logic (and database queries later)
  middlewares/
    error.middleware.js     # 404 + JSON error responses
  utils/
    ApiError.js             # throw ApiError.notFound(...) etc. for HTTP errors
```

### Adding a feature (e.g. chapters)

1. `services/chapter.service.js`: business logic
2. `controllers/chapter.controller.js`: reads `req`, calls the service, sends the response
3. `routes/chapter.routes.js`: maps URLs to controllers
4. Mount it in `routes/index.js`: `router.use('/chapters', chapterRoutes)`

## Endpoints

| Method | Path | Description |
|---|---|---|
| GET | `/api/health` | Health check |
| POST | `/api/auth/signup` | Create an account |
| POST | `/api/auth/login` | Sign in |
| GET | `/api/chapters` | List published chapters |
| GET/POST | `/api/progress` | Read or save learner progress (Bearer token required) |
| POST | `/api/exam/check` | Check an answer with Gemini |
