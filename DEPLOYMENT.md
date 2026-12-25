# Deployment Guide — Render Hosting

This guide explains how to deploy the entire **Job Ingestion Engine & Interactive Dashboard** on **Render** using Docker.

---

## 🏗️ Architecture Overview

```
┌────────────────────────────────────────────────────────┐
│               Render Cloud Service (:5000)             │
│                                                        │
│  ┌──────────────────────────────────────────────────┐  │
│  │           React 19 Interactive Dashboard         │  │
│  │          (Served static from /public)            │  │
│  └──────────────────────────┬───────────────────────┘  │
│                             │ REST API                 │
│  ┌──────────────────────────▼───────────────────────┐  │
│  │               Express API Server                 │  │
│  │          /api/jobs      /api/telemetry           │  │
│  └──────────────────────────┬───────────────────────┘  │
│                             │                          │
│  ┌──────────────────────────▼───────────────────────┐  │
│  │     Playwright Stealth Engine & Chromium         │  │
│  │     • 5-Identity Pool Rotation                   │  │
│  │     • Circuit Breaker Resilience                 │  │
│  │     • Selector Fallback (Drift Protection)       │  │
│  └──────────────────────────────────────────────────┘  │
└────────────────────────────────────────────────────────┘
```

---

## Hosted demo (Vercel, static)

`vercel.json` builds `frontend/` with `npm run build:demo`: sample data, no
backend, nothing scraped. A connected Vercel project deploys it on each push.

## Full app (Docker, for private use)

The API has no authentication, starts a browser for every search, and can
contact LinkedIn and Naukri. Do not expose it publicly without adding access
control, and read those sites' terms first.

1. In the [Render dashboard](https://dashboard.render.com/) choose **New +** →
   **Blueprint** and connect the repository. Render reads `render.yaml`, which
   builds the root `Dockerfile`.
2. Or build the same image anywhere: `docker build -t job-scraper .`

The sandbox board (`mock-target/`) is a separate service. Point the app at it
with `MOCK_TARGET_URL`.
