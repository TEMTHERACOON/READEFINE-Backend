# READIFY Backend

Express (JavaScript, ES modules) API for READEFINE. Supabase handles authentication,
accounts, chapters, and learner progress; Gemini powers the answer checker.

## Setup

```bash
npm install
npm run dev    # https://readefine-backend.vercel.app///api/health
```

Requires Node 20+. Configure these variables in the backend environment:

- `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SECRET_KEY`: keep the service key backend-only.
- `CORS_ORIGIN`: comma-separated allowed frontend origins.
- `GEMINI_API_KEY` and optionally `GEMINI_MODEL`.

Enable email verification in Supabase Auth if required, and add the frontend production origin
to Supabase's allowed redirect URLs. Run `sql/progress.sql` in the Supabase SQL Editor after
backing up existing data.

## Deploying (e.g. Render)

The `.env` file is gitignored and is **not** deployed. Set the environment variables in your
hosting provider's dashboard instead (Render: **Environment** → **Add Environment Variable**):
`PORT` (Render sets this automatically), `CORS_ORIGIN`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`,
`SUPABASE_SECRET_KEY`, `GEMINI_API_KEY`, and optionally `GEMINI_MODEL`.
The `start` script runs `node src/server.js` without `--env-file`, so it relies on those
injected variables.

Deploy `READIFINE-Frontend` to Vercel with its `/api` rewrite to this backend. Supabase access
tokens are sent in the `Authorization` header. Locally, serve the frontend with a web server
(for example, VS Code Live Server on port `5500`) rather than opening HTML as `file://`.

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
| GET/POST | `/api/progress` | Read or save learner progress (Supabase session required) |
| POST | `/api/exam/check` | Check an answer with Gemini |
