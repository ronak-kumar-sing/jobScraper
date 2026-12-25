# Job ingestion pipeline

A TypeScript service that collects job listings from several sources with
Playwright, normalises them into one shape, and shows them on a React
dashboard. The interesting part is what happens when a source misbehaves:
retries, one circuit breaker per source, selector fallback when markup changes,
and failures that are reported as failures.

It ships with its own sandbox job board (`mock-target/`), so you can run and
test the whole pipeline without touching a real site.

![Dashboard showing six jobs from the sandbox board](docs/screenshot.png)

## Features

- **Source adapters** for a local sandbox board, LinkedIn's logged-out job
  search and Naukri, all returning the same `JobListing` type
- **Selector fallback:** each adapter has several layouts to try. A page that
  matches none is reported as `structural_drift`, not as zero results
- **Failure handling:** retries with backoff for passing faults only, a circuit
  breaker per source, and request pacing
- **Dashboard:** search, filter, export to JSON, live pipeline telemetry,
  light and dark themes, works on phones
- **Sandbox board** that imitates session checks, a JavaScript challenge, rate
  limiting and markup that changes every 20 page loads

## Responsible use

LinkedIn's and Naukri's terms of service restrict automated access. The adapters
for them are a learning exercise: read the terms before running them, and use
the sandbox for demos and tests. The browser setup also disguises automation,
which those sites can treat as a violation in itself. See
[`real-platform-notes.md`](scraper/src/sources/real-platform-notes.md) for where
the project draws its lines.

## Run it locally

You need Node.js 22.

```bash
git clone https://github.com/ronak-kumar-sing/jobScraper.git
cd jobScraper

# Terminal 1: the sandbox board, http://localhost:4000
cd mock-target
npm ci
npm start

# Terminal 2: the API and dashboard, http://localhost:5000
cd scraper
npm ci
npx playwright install chromium
npm run build:ui     # builds frontend/ into scraper/public
npm run dev
```

Open <http://localhost:5000>, choose **Sandbox Target** and press
**Scrape Now**. Or check from a terminal:

```bash
curl "http://localhost:5000/api/jobs?source=mock"
```

`meta.sources[0].status` should be `ok`, with six jobs.

To work on the dashboard with hot reload, run `npm ci && npm run dev` in
`frontend/`. It proxies `/api` to port 5000.

### Docker

```bash
docker build -t job-scraper .
docker run -p 5000:5000 job-scraper
```

The image contains the API and dashboard. The sandbox board is not included.

## Configuration

Everything has a default. Set these as ordinary environment variables.

| Variable | Used by | Default | Example |
|---|---|---|---|
| `PORT` | scraper / mock-target | `5000` / `4000` | `8080` |
| `MOCK_TARGET_URL` | scraper | `http://localhost:4000` | `https://sandbox.example.com` |
| `RATE_LIMIT_MAX` | mock-target | `15` requests per 10 s | `30` |
| `VITE_API_URL` | frontend build | same origin | `https://api.example.com` |

## Tests

```bash
cd mock-target && npm ci && cd ..
cd frontend && npm ci && npm run lint && npm run build && npm run build:demo && cd ..
cd scraper && npm ci && npx playwright install chromium
npm run typecheck && npm test
```

The tests use saved synthetic pages, a faked API and the local sandbox. They
never contact LinkedIn or Naukri, so they do **not** prove those two adapters
still match the live sites.

## API

### `GET /api/jobs`

| Param | Default | Description |
|---|---|---|
| `source` | `all` | `all` (LinkedIn and Naukri), `linkedin`, `naukri`, `mock` |
| `q` | `Software Engineer` | Search keyword |
| `loc` | `India` | Location |
| `limit` | `20` | Results per source, 1 to 25 |

The sandbox returns its fixed list and ignores `q` and `loc`.

Each entry in `meta.sources` has a `status`: `ok`, `failed`, `structural_drift`
or `circuit_open`. One failed source does not fail the request.

### `GET /api/telemetry`

Circuit breaker state per source, identity pool state and the last run.

### `GET /health`

## Sample-data demo

`npm run build:demo` in `frontend/` builds a static dashboard that shows the
sandbox's fictional jobs and makes no API calls. `vercel.json` deploys that
build, so the public demo cannot scrape anything.

## Layout

```
scraper/src/app.ts        API, ingestion loop
scraper/src/sources/      one adapter per source
scraper/src/core/         browser setup, pacing, retries, circuit breaker
scraper/test/             API, parser, sandbox and browser tests
mock-target/server.js     sandbox job board
frontend/src/App.tsx      dashboard
```

More: [architecture](SYSTEM_ARCHITECTURE.md), [decisions](DECISIONS.md),
[deployment](DEPLOYMENT.md), [file-by-file guide](step.md).

## Known limitations

- LinkedIn and Naukri adapters are unverified against the current sites. Their
  selectors will need maintenance
- A real search with no results can show as `structural_drift` on Naukri
- No authentication or per-client rate limit, and every search starts a
  browser. Do not expose the API publicly as it is
- No proxy pool and no CAPTCHA solving, on purpose ([DECISIONS.md](DECISIONS.md))
