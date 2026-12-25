import express, { NextFunction, Request, Response } from "express";
import fs from "fs";
import path from "path";
import { BrowserContext } from "playwright";
import { IdentityPool, launchStealthContext, persistSession } from "./core/browserManager";
import { PacedThrottle, humanPause } from "./core/rateLimiter";
import { withRetry, isRetryable, CircuitBreaker, StructuralDriftError } from "./core/resilience";
import { mockBoardAdapter } from "./sources/mockboard";
import { linkedInAdapter } from "./sources/linkedin";
import { naukriAdapter } from "./sources/naukri";
import { Identity, JobListing, SourceAdapter, SearchQuery, TelemetrySnapshot } from "./core/types";

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 25;
const PUBLIC_DIR = path.join(__dirname, "..", "public");

/** Everything here has a production default. Tests pass their own. */
export interface AppOptions {
  sources?: Record<string, SourceAdapter>;
  openContext?: (identity: Identity) => Promise<BrowserContext>;
  /** Waits before each fetch (request pacing). */
  pace?: () => Promise<void>;
  retryDelayMs?: number;
  sessionDir?: string;
}

/** Express gives an array for a repeated param (?q=a&q=b) and an object for ?q[x]=1. */
function firstString(value: unknown): string | undefined {
  const first = Array.isArray(value) ? value[0] : value;
  return typeof first === "string" && first !== "" ? first : undefined;
}

export function createApp(options: AppOptions = {}) {
  const sources: Record<string, SourceAdapter> = options.sources ?? {
    linkedin: linkedInAdapter,
    naukri: naukriAdapter,
    mock: mockBoardAdapter,
  };
  const openContext = options.openContext ?? launchStealthContext;
  const throttle = new PacedThrottle(1500, 4000); // 1.5-4s between actions, jittered
  const pace =
    options.pace ??
    (async () => {
      await throttle.wait();
      await humanPause();
    });
  const retryDelayMs = options.retryDelayMs ?? 1000;
  const identityPool = new IdentityPool(5, [], options.sessionDir);

  // One breaker per source, so a failing source does not pause the healthy ones.
  const breakers = new Map(
    Object.keys(sources).map((name) => [name, new CircuitBreaker(3, 30_000)])
  );

  let lastScrape: TelemetrySnapshot["lastScrape"] = null;

  async function runIngestion(
    sourceName: string,
    query: SearchQuery
  ): Promise<{ jobs: JobListing[]; meta: Record<string, unknown> }> {
    const adapter = sources[sourceName];
    const breaker = breakers.get(sourceName)!;

    if (breaker.isOpen()) {
      return {
        jobs: [],
        meta: {
          status: "circuit_open",
          source: sourceName,
          note: "Backing off after repeated failures.",
        },
      };
    }

    const identity = identityPool.next();
    const startTime = Date.now();
    const record = (status: string, jobCount: number) => {
      const durationMs = Date.now() - startTime;
      lastScrape = {
        source: sourceName,
        timestamp: new Date().toISOString(),
        jobCount,
        durationMs,
        status,
      };
      return durationMs;
    };

    try {
      const jobs = await withRetry(
        async () => {
          const context = await openContext(identity);
          try {
            const page = await context.newPage();
            await pace();
            const results = await adapter.fetchJobs(page, query);
            await persistSession(context, identity);
            return results;
          } finally {
            // Always close, or every failed attempt leaves a browser running.
            await context.browser()?.close();
          }
        },
        {
          retries: 2,
          baseDelayMs: retryDelayMs,
          shouldRetry: isRetryable,
          onRetry: (attempt, err) =>
            console.warn(`[attempt ${attempt + 1} failed] [${sourceName}] ${(err as Error).message}`),
        }
      );

      breaker.recordSuccess();
      const durationMs = record("ok", jobs.length);
      return {
        jobs,
        meta: {
          status: "ok",
          source: sourceName,
          identity: identity.id,
          count: jobs.length,
          durationMs,
        },
      };
    } catch (err) {
      breaker.recordFailure();
      const error = (err as Error).message;

      if (err instanceof StructuralDriftError) {
        record("structural_drift", 0);
        console.error(`[${sourceName}] STRUCTURAL DRIFT DETECTED:`, error);
        return { jobs: [], meta: { status: "structural_drift", source: sourceName, error } };
      }

      record("failed", 0);
      identityPool.cooldown(identity, 15_000);
      return { jobs: [], meta: { status: "failed", source: sourceName, error } };
    }
  }

  const app = express();

  // Allow a dashboard hosted on another origin to call the API
  app.use((req, res, next) => {
    res.header("Access-Control-Allow-Origin", "*");
    res.header("Access-Control-Allow-Methods", "GET, OPTIONS");
    res.header("Access-Control-Allow-Headers", "Origin, X-Requested-With, Content-Type, Accept");
    if (req.method === "OPTIONS") {
      return res.sendStatus(200);
    }
    next();
  });

  app.use(express.static(PUBLIC_DIR));

  /**
   * GET /api/jobs
   *
   * Query params:
   *   source  = "all" | "linkedin" | "naukri" | "mock"  (default: "all")
   *   q       = search keyword                          (default: "Software Engineer")
   *   loc     = location filter                         (default: "India")
   *   limit   = max results per source, 1 to 25         (default: 20)
   */
  app.get("/api/jobs", async (req, res, next) => {
    try {
      const sourceParam = (firstString(req.query.source) ?? "all").toLowerCase();
      const rawLimit = firstString(req.query.limit);
      const limit = rawLimit === undefined ? DEFAULT_LIMIT : Number(rawLimit);

      if (!Number.isInteger(limit) || limit < 1) {
        return res.status(400).json({ error: "limit must be a whole number of 1 or more" });
      }

      const query: SearchQuery = {
        keyword: firstString(req.query.q) ?? "Software Engineer",
        location: firstString(req.query.loc) ?? "India",
        limit: Math.min(limit, MAX_LIMIT),
      };

      let names: string[];
      if (sourceParam === "all") {
        // LinkedIn and Naukri only. The sandbox runs when asked for by name.
        names = ["linkedin", "naukri"].filter((name) => breakers.has(name));
      } else if (breakers.has(sourceParam)) {
        names = [sourceParam];
      } else {
        return res.status(400).json({
          error: `Unknown source "${sourceParam}". Use: all, ${Object.keys(sources).join(", ")}`,
        });
      }

      const results = await Promise.all(names.map((name) => runIngestion(name, query)));
      const jobs = results.flatMap((r) => r.jobs);

      res.json({
        jobs,
        meta: { totalCount: jobs.length, sources: results.map((r) => r.meta), query },
      });
    } catch (err) {
      next(err);
    }
  });

  /** GET /api/telemetry — live pipeline health for the dashboard */
  app.get("/api/telemetry", (_req, res) => {
    const perSource = Object.fromEntries(
      [...breakers].map(([name, breaker]) => [name, breaker.getStats()])
    );
    const all = Object.values(perSource);
    const snapshot: TelemetrySnapshot = {
      // Summary across sources; circuitBreakers has the detail.
      circuitBreaker: {
        isOpen: all.some((s) => s.isOpen),
        failureCount: Math.max(0, ...all.map((s) => s.failureCount)),
        cooldownRemainingMs: Math.max(0, ...all.map((s) => s.cooldownRemainingMs)),
      },
      circuitBreakers: perSource,
      identityPool: identityPool.getStats(),
      lastScrape,
      sources: Object.keys(sources),
    };
    res.json(snapshot);
  });

  app.get("/health", (_req, res) => res.json({ ok: true, uptime: process.uptime() }));

  app.use("/api", (_req, res) => res.status(404).json({ error: "Not found" }));

  // SPA fallback — serve index.html for any unmatched route
  app.get("*", (_req, res) => {
    const index = path.join(PUBLIC_DIR, "index.html");
    if (!fs.existsSync(index)) {
      return res
        .status(404)
        .type("text")
        .send("Dashboard not built. Run `npm run build:ui` in the scraper folder.");
    }
    res.sendFile(index);
  });

  app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
    console.error(err);
    res.status(500).json({ error: "Internal server error" });
  });

  return app;
}
