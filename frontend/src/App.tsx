import { useState, useEffect, useRef } from "react";
import mermaid from "mermaid";
import {
  Search,
  Shield,
  Activity,
  Cpu,
  RefreshCw,
  ExternalLink,
  Zap,
  Moon,
  Sun,
  Download,
  Building2,
  MapPin,
  Briefcase,
  DollarSign,
  Clock,
  Sparkles,
  Terminal as TerminalIcon,
  Play,
  RotateCw,
  SlidersHorizontal,
  Layers,
  GitFork,
  ArrowRight,
  Network,
  Server,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { useTheme } from "@/components/theme-provider";
import { sampleJobs } from "@/demo/sampleJobs";

interface JobListing {
  title: string;
  company: string;
  location: string;
  experience?: string;
  salary?: string;
  description?: string;
  tags?: string[];
  sourceUrl: string;
  source: "LinkedIn" | "Naukri" | "Mock-Target";
  companyLogo?: string;
  postedDate?: string;
  externalId?: string;
  scrapedAt: string;
}

interface TelemetryData {
  circuitBreaker: {
    isOpen: boolean;
    failureCount: number;
    cooldownRemainingMs: number;
  };
  identityPool: {
    total: number;
    available: number;
    identities: {
      id: string;
      requestCount: number;
      isCoolingDown: boolean;
    }[];
  };
  lastScrape: {
    source: string;
    timestamp: string;
    jobCount: number;
    durationMs: number;
    status: string;
  } | null;
  sources: string[];
}

const API_BASE = (import.meta.env.VITE_API_URL || "").replace(/\/$/, "");
/** The hosted demo: sample data only, no API calls (npm run build:demo). */
const DEMO = import.meta.env.VITE_DEMO === "true";

type Source = "all" | "linkedin" | "naukri" | "mock";

const SOURCE_OPTIONS: { id: Source; label: string; color: string }[] = [
  { id: "all", label: "All Real Sources", color: "bg-primary" },
  { id: "linkedin", label: "LinkedIn Guest API", color: "bg-[#0a66c2]" },
  { id: "naukri", label: "Naukri Stealth Engine", color: "bg-[#4a7aff]" },
  { id: "mock", label: "Sandbox Target (:4000)", color: "bg-amber-500" },
];

interface SourceMeta {
  source: string;
  status: string;
  error?: string;
  note?: string;
}

interface JobsResponse {
  jobs: JobListing[];
  meta: { sources: SourceMeta[] };
}

async function requestJobs(params: URLSearchParams): Promise<JobsResponse> {
  if (DEMO) {
    return { jobs: sampleJobs(), meta: { sources: [{ source: "mock", status: "ok" }] } };
  }
  const res = await fetch(`${API_BASE}/api/jobs?${params}`);
  const data = await res.json().catch(() => null);
  if (!res.ok || !data) throw new Error(data?.error ?? `API returned HTTP ${res.status}`);
  return data;
}

/** One readable line per failed source (browser errors carry a long call log). */
const describeProblem = (s: SourceMeta) =>
  `${s.source}: ${(s.error ?? s.note ?? s.status).split("\n")[0]}`;

const errorMessage = (err: unknown) => (err instanceof Error ? err.message : String(err));

function MermaidChart({ chart }: { chart: string }) {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let isMounted = true;
    if (containerRef.current) {
      const id = `mermaid-${Math.random().toString(36).substring(2, 9)}`;
      mermaid.render(id, chart).then(({ svg }) => {
        if (isMounted && containerRef.current) {
          containerRef.current.innerHTML = svg;
        }
      }).catch((err) => {
        console.error("Mermaid render error:", err);
      });
    }
    return () => {
      isMounted = false;
    };
  }, [chart]);

  return (
    <div
      ref={containerRef}
      className="w-full overflow-x-auto flex justify-center p-4 bg-slate-950/80 rounded-xl border border-purple-500/20 shadow-inner min-h-[220px]"
    />
  );
}

export function App() {
  // ── State ──
  const [keyword, setKeyword] = useState("Software Engineer");
  const [location, setLocation] = useState("India");
  const [source, setSource] = useState<Source>(DEMO ? "mock" : "all");
  const [resultSource, setResultSource] = useState<Source>(source);
  const [problems, setProblems] = useState<string[]>([]);
  const [hasSearched, setHasSearched] = useState(false);
  const [jobs, setJobs] = useState<JobListing[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [loadingStep, setLoadingStep] = useState("");
  const [scrapeDuration, setScrapeDuration] = useState<number | null>(null);
  const [telemetry, setTelemetry] = useState<TelemetryData | null>(null);
  const { theme, setTheme } = useTheme();
  const isDark =
    theme === "dark" ||
    (theme === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  const [activeTab, setActiveTab] = useState("discovery");
  const [selectedTag, setSelectedTag] = useState<string | null>(null);
  const [searchFilter, setSearchFilter] = useState("");
  const [easterEggActive, setEasterEggActive] = useState(false);
  const [driftSimLogs, setDriftSimLogs] = useState<string[]>([]);
  const [isDriftTesting, setIsDriftTesting] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    mermaid.initialize({
      startOnLoad: false,
      theme: "dark",
      securityLevel: "loose",
      themeVariables: {
        darkMode: true,
        background: "#0d0f17",
        primaryColor: "#8b5cf6",
        primaryTextColor: "#f3f4f6",
        primaryBorderColor: "#a855f7",
        lineColor: "#38bdf8",
        secondaryColor: "#0ea5e9",
        tertiaryColor: "#f59e0b",
      },
    });
  }, []);

  // ── Fetch Telemetry ──
  const fetchTelemetry = async () => {
    if (DEMO) return;
    try {
      const res = await fetch(`${API_BASE}/api/telemetry`);
      if (res.ok) {
        const data = await res.json();
        setTelemetry(data);
      }
    } catch {
      // Backend might be offline or starting
    }
  };

  useEffect(() => {
    const first = setTimeout(fetchTelemetry, 0);
    const interval = setInterval(fetchTelemetry, 6000);
    return () => {
      clearTimeout(first);
      clearInterval(interval);
    };
  }, []);

  // ── Konami Code Easter Egg ──
  useEffect(() => {
    const konami = [
      "ArrowUp", "ArrowUp", "ArrowDown", "ArrowDown",
      "ArrowLeft", "ArrowRight", "ArrowLeft", "ArrowRight",
      "KeyB", "KeyA",
    ];
    let index = 0;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.code === konami[index]) {
        index++;
        if (index === konami.length) {
          index = 0;
          setEasterEggActive(true);
        }
      } else {
        index = 0;
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  // ── Matrix Rain Animation ──
  useEffect(() => {
    if (!easterEggActive || !canvasRef.current) return;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;

    const chars = "JOBPULSE0101STEALTH_EVASION_NAUKRI_LINKEDIN_ROTATION";
    const fontSize = 14;
    const columns = Math.floor(canvas.width / fontSize);
    const drops = Array(columns).fill(1);

    let animationId: number;
    const draw = () => {
      ctx.fillStyle = "rgba(10, 14, 23, 0.08)";
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      ctx.fillStyle = "#818cf8";
      ctx.font = `${fontSize}px JetBrains Mono, monospace`;

      for (let i = 0; i < drops.length; i++) {
        const text = chars[Math.floor(Math.random() * chars.length)];
        ctx.fillText(text, i * fontSize, drops[i] * fontSize);

        if (drops[i] * fontSize > canvas.height && Math.random() > 0.975) {
          drops[i] = 0;
        }
        drops[i]++;
      }
      animationId = requestAnimationFrame(draw);
    };

    draw();
    return () => cancelAnimationFrame(animationId);
  }, [easterEggActive]);

  // ── Handle Scrape Trigger ──
  const handleScrape = async () => {
    if (isLoading) return;
    setIsLoading(true);
    setProblems([]);
    setSelectedTag(null);
    setSearchFilter("");
    const startTime = Date.now();
    setLoadingStep("Rotating stealth identity & spoofing navigator...");

    const stepTimer1 = setTimeout(() => {
      setLoadingStep("Applying randomized jitter & human browsing pauses...");
    }, 1200);

    const stepTimer2 = setTimeout(() => {
      setLoadingStep("Querying unauthenticated endpoints & parsing DOM tuples...");
    }, 2400);

    try {
      const params = new URLSearchParams({
        source,
        q: keyword,
        loc: location,
        limit: "25",
      });

      const data = await requestJobs(params);
      setJobs(data.jobs);
      setResultSource(source);
      setProblems(data.meta.sources.filter((s) => s.status !== "ok").map(describeProblem));
      setScrapeDuration(Date.now() - startTime);
      fetchTelemetry();
    } catch (err) {
      console.error("Scrape failed:", err);
      setJobs([]);
      setProblems([`Search failed: ${errorMessage(err)}`]);
    } finally {
      clearTimeout(stepTimer1);
      clearTimeout(stepTimer2);
      setIsLoading(false);
      setLoadingStep("");
      setHasSearched(true);
    }
  };

  // ── Test Sandbox Drift ──
  const runDriftTest = async () => {
    setIsDriftTesting(true);
    const log = (line: string) =>
      setDriftSimLogs((prev) => [`[${new Date().toLocaleTimeString()}] ${line}`, ...prev]);
    log("Sending 3 requests to the sandbox target...");

    let succeeded = 0;
    try {
      for (let i = 1; i <= 3; i++) {
        const data = await requestJobs(new URLSearchParams({ source: "mock" }));
        const [result] = data.meta.sources;
        if (result.status === "ok") {
          succeeded++;
          log(`Request #${i}: ok, parsed ${data.jobs.length} jobs.`);
        } else {
          log(`Request #${i}: ${result.status}. ${describeProblem(result)}`);
        }
      }
      log(
        succeeded === 3
          ? "✅ All 3 requests returned jobs."
          : `❌ ${3 - succeeded} of 3 requests failed. Is the sandbox running on :4000?`
      );
    } catch (err) {
      log(`❌ Error during test: ${errorMessage(err)}`);
    } finally {
      setIsDriftTesting(false);
      fetchTelemetry();
    }
  };

  // ── Filtered Jobs ──
  const filteredJobs = jobs.filter((j) => {
    const matchesTag = !selectedTag || (j.tags && j.tags.includes(selectedTag));
    const matchesSearch =
      !searchFilter ||
      j.title.toLowerCase().includes(searchFilter.toLowerCase()) ||
      j.company.toLowerCase().includes(searchFilter.toLowerCase()) ||
      j.location.toLowerCase().includes(searchFilter.toLowerCase());
    return matchesTag && matchesSearch;
  });

  // Collect all unique tags
  const allTags = Array.from(new Set(jobs.flatMap((j) => j.tags || []))).slice(0, 12);

  // Export to JSON
  const exportJSON = () => {
    const blob = new Blob([JSON.stringify(filteredJobs, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `jobpulse_export_${keyword.replace(/\s+/g, "_")}.json`;
    a.click();
  };

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col font-sans relative overflow-x-hidden selection:bg-primary/20 selection:text-primary">
      {/* ── Background Glow Elements ── */}
      <div className="fixed inset-0 pointer-events-none z-0 overflow-hidden">
        <div className="absolute -top-40 -right-40 w-96 h-96 bg-primary/10 rounded-full blur-3xl" />
        <div className="absolute top-1/3 -left-40 w-96 h-96 bg-indigo-500/10 rounded-full blur-3xl" />
        <div className="absolute bottom-10 right-1/4 w-80 h-80 bg-blue-500/10 rounded-full blur-3xl" />
        <div
          className="absolute inset-0 opacity-[0.03] dark:opacity-[0.05]"
          style={{
            backgroundImage: "radial-gradient(circle at 1px 1px, currentColor 1px, transparent 0)",
            backgroundSize: "32px 32px",
          }}
        />
      </div>

      {/* ── Header ── */}
      <header className="sticky top-0 z-40 w-full border-b border-border/60 bg-background/80 backdrop-blur-xl transition-colors">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-primary to-indigo-500 flex items-center justify-center shadow-lg shadow-primary/25 text-white font-bold">
              <Zap className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-bold text-lg tracking-tight bg-gradient-to-r from-foreground to-foreground/80 bg-clip-text">
                  JobPulse
                </span>
                <Badge variant="outline" className="text-[10px] font-mono border-primary/30 text-primary py-0 px-1.5 h-4">
                  v2.4 STEALTH
                </Badge>
              </div>
              <p className="text-xs text-muted-foreground hidden sm:block">
                High-Stealth Multi-Source Ingestion Pipeline
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-4">
            <div className={`${DEMO ? "hidden" : "hidden md:flex"} items-center gap-2 text-xs font-mono text-muted-foreground bg-secondary/50 px-3 py-1.5 rounded-full border border-border/40`}>
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
              </span>
              <span>
                {telemetry?.identityPool.available ?? 5}/5 Identities Ready
              </span>
              <span className="text-border">|</span>
              <span className={telemetry?.circuitBreaker.isOpen ? "text-destructive font-bold" : "text-emerald-500"}>
                CB: {telemetry?.circuitBreaker.isOpen ? "OPEN" : "HEALTHY"}
              </span>
            </div>

            <Button
              variant="outline"
              size="sm"
              onClick={() => setEasterEggActive((v) => !v)}
              className="font-mono text-xs hidden lg:flex items-center gap-1.5"
            >
              <TerminalIcon className="w-3.5 h-3.5 text-primary" />
              <span>HUD</span>
            </Button>

            <Button
              variant="ghost"
              size="icon"
              onClick={() => setTheme(isDark ? "light" : "dark")}
              className="rounded-full w-9 h-9"
              aria-label="Toggle theme"
            >
              {isDark ? (
                <Sun className="w-4 h-4 text-amber-400" />
              ) : (
                <Moon className="w-4 h-4 text-slate-700" />
              )}
            </Button>
          </div>
        </div>
      </header>

      {/* ── Main Content Container ── */}
      <main className="flex-1 z-10 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-8">
        {DEMO && (
          <p className="text-center text-xs font-mono rounded-lg border border-amber-500/40 bg-amber-500/10 p-3">
            Demo with sample data from the bundled sandbox board. Nothing is scraped here; run the
            project locally to use the pipeline.
          </p>
        )}

        {/* ── Hero Section ── */}
        <section className="text-center max-w-3xl mx-auto space-y-4 py-4 sm:py-8">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-primary/10 border border-primary/20 text-xs font-mono text-primary animate-fade-in">
            <Sparkles className="w-3.5 h-3.5" />
            <span>Zero Account Burn · Unauthenticated Public Ingestion</span>
          </div>

          <h1 className="text-3xl sm:text-5xl font-extrabold tracking-tight leading-tight">
            Real-Time Job Ingestion &amp;{" "}
            <span className="bg-gradient-to-r from-primary via-indigo-400 to-purple-400 bg-clip-text text-transparent">
              Anti-Detection Engine
            </span>
          </h1>

          <p className="text-sm sm:text-base text-muted-foreground leading-relaxed">
            Pulls live job data directly from <strong>LinkedIn</strong>, <strong>Naukri</strong>, and our <strong>Sandbox Target</strong>.
            Equipped with rotating stealth browser fingerprints, jittered pacing, and automatic selector fallback against markup drift.
          </p>

          {/* Quick Keywords */}
          <div className="flex items-center justify-center flex-wrap gap-1.5 pt-2">
            <span className="text-xs text-muted-foreground font-mono mr-1">Quick Scrapes:</span>
            {["React", "Node.js", "AI Engineer", "Frontend Lead", "DevOps", "Full Stack"].map((kw) => (
              <button
                key={kw}
                onClick={() => {
                  setKeyword(kw);
                }}
                className="text-xs px-2.5 py-1 rounded-md bg-secondary hover:bg-secondary/80 border border-border/60 transition-colors font-medium cursor-pointer"
              >
                {kw}
              </button>
            ))}
          </div>
        </section>

        {/* ── Main Navigation Tabs ── */}
        <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full space-y-6">
          <div className="flex justify-center">
            <TabsList className="bg-secondary/60 backdrop-blur-md p-1 border border-border/50 rounded-xl w-full sm:w-fit flex-wrap group-data-horizontal/tabs:h-auto">
              <TabsTrigger value="discovery" className="h-auto rounded-lg py-2 px-4 text-xs sm:text-sm font-medium flex items-center gap-2">
                <Search className="w-4 h-4" />
                <span>Discovery Console</span>
              </TabsTrigger>
              {!DEMO && (
                <TabsTrigger value="telemetry" className="h-auto rounded-lg py-2 px-4 text-xs sm:text-sm font-medium flex items-center gap-2">
                  <Activity className="w-4 h-4" />
                  <span>Pipeline Telemetry</span>
                </TabsTrigger>
              )}
              <TabsTrigger value="detection" className="h-auto rounded-lg py-2 px-4 text-xs sm:text-sm font-medium flex items-center gap-2">
                <Shield className="w-4 h-4" />
                <span>Detection Surface</span>
              </TabsTrigger>
              {!DEMO && (
                <TabsTrigger value="drift" className="h-auto rounded-lg py-2 px-4 text-xs sm:text-sm font-medium flex items-center gap-2">
                  <RotateCw className="w-4 h-4" />
                  <span>Drift Simulator</span>
                </TabsTrigger>
              )}
              <TabsTrigger value="architecture" className="h-auto rounded-lg py-2 px-4 text-xs sm:text-sm font-medium flex items-center gap-2">
                <Layers className="w-4 h-4 text-purple-400" />
                <span>System Architecture</span>
              </TabsTrigger>
            </TabsList>
          </div>

          {/* ═══════════ TAB 1: DISCOVERY CONSOLE ═══════════ */}
          <TabsContent value="discovery" className="space-y-6">
            {/* Search & Control Card */}
            <Card className="border-border/60 shadow-xl bg-card/70 backdrop-blur-xl">
              <CardContent className="p-4 sm:p-6 space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-12 gap-3 sm:gap-4 items-end">
                  <div className="md:col-span-5 space-y-1.5">
                    <label htmlFor="keyword" className="text-xs font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                      <Briefcase className="w-3.5 h-3.5 text-primary" /> Keyword / Role
                    </label>
                    <Input
                      id="keyword"
                      value={keyword}
                      onChange={(e) => setKeyword(e.target.value)}
                      onKeyDown={(e) => e.key === "Enter" && handleScrape()}
                      placeholder="e.g. React Developer, Data Scientist..."
                      className="bg-background/80 h-11"
                    />
                  </div>

                  <div className="md:col-span-4 space-y-1.5">
                    <label htmlFor="location" className="text-xs font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5 text-primary" /> Target Location
                    </label>
                    <Input
                      id="location"
                      value={location}
                      onChange={(e) => setLocation(e.target.value)}
                      onKeyDown={(e) => e.key === "Enter" && handleScrape()}
                      placeholder="e.g. India, Bengaluru, Remote..."
                      className="bg-background/80 h-11"
                    />
                  </div>

                  <div className="md:col-span-3">
                    <Button
                      onClick={handleScrape}
                      disabled={isLoading}
                      className="w-full h-11 bg-gradient-to-r from-primary to-indigo-600 hover:from-primary/90 hover:to-indigo-600/90 text-white font-semibold shadow-lg shadow-primary/20 cursor-pointer"
                    >
                      {isLoading ? (
                        <RefreshCw className="w-4 h-4 animate-spin mr-2" />
                      ) : (
                        <Play className="w-4 h-4 mr-2 fill-current" />
                      )}
                      {isLoading ? "Ingesting..." : "Scrape Now"}
                    </Button>
                  </div>
                </div>

                {/* Source Selection Pills */}
                <div className="flex items-center justify-between flex-wrap gap-2 pt-2 border-t border-border/40">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-xs text-muted-foreground font-mono mr-1">Source:</span>
                    {SOURCE_OPTIONS.map((s) => (
                      <button
                        key={s.id}
                        onClick={() => setSource(s.id)}
                        disabled={DEMO && s.id !== "mock"}
                        className={`text-xs px-3 py-1.5 rounded-full border transition-all flex items-center gap-2 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                          source === s.id
                            ? "bg-primary/15 border-primary text-foreground font-semibold shadow-sm"
                            : "bg-secondary/40 border-border/60 text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        <span className={`w-2 h-2 rounded-full ${s.color}`} />
                        {s.label}
                      </button>
                    ))}
                  </div>

                  {jobs.length > 0 && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={exportJSON}
                      className="h-8 text-xs font-mono flex items-center gap-1.5"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Export JSON ({filteredJobs.length})</span>
                    </Button>
                  )}
                </div>
              </CardContent>
            </Card>

            {/* Loading Radar Animation */}
            {isLoading && (
              <Card className="border-primary/40 bg-card/60 backdrop-blur-xl overflow-hidden animate-pulse">
                <CardContent className="p-6 flex flex-col sm:flex-row items-center justify-center gap-4 text-center sm:text-left">
                  <div className="relative w-12 h-12 flex items-center justify-center">
                    <div className="absolute inset-0 rounded-full border-2 border-primary animate-ping opacity-25" />
                    <div className="w-10 h-10 rounded-full bg-primary/20 border border-primary flex items-center justify-center text-primary">
                      <RefreshCw className="w-5 h-5 animate-spin" />
                    </div>
                  </div>
                  <div>
                    <h3 className="font-semibold text-foreground text-sm sm:text-base">
                      Live Ingestion Pipeline Active
                    </h3>
                    <p className="text-xs font-mono text-primary mt-0.5">
                      {loadingStep || "Dispatching stealth worker..."}
                    </p>
                  </div>
                </CardContent>
              </Card>
            )}

            {problems.length > 0 && (
              <Card role="alert" className="border-destructive/40 bg-destructive/10">
                <CardContent className="p-4 space-y-1 text-xs font-mono break-words">
                  <p className="font-semibold text-sm text-destructive">Some sources did not return jobs</p>
                  {problems.map((problem) => (
                    <p key={problem}>{problem}</p>
                  ))}
                </CardContent>
              </Card>
            )}

            {/* Results Filter & Count Bar */}
            {jobs.length > 0 && (
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 bg-secondary/30 p-3.5 rounded-xl border border-border/40 font-mono text-xs text-muted-foreground">
                <div className="flex items-center gap-2">
                  <span className="text-foreground font-bold">{filteredJobs.length}</span> of{" "}
                  <span>{jobs.length}</span> jobs fetched across{" "}
                  <span className="text-primary font-semibold">{resultSource.toUpperCase()}</span> in{" "}
                  <span className="text-foreground font-semibold">
                    {scrapeDuration ? `${(scrapeDuration / 1000).toFixed(2)}s` : "0s"}
                  </span>
                </div>

                <div className="flex items-center gap-2 w-full sm:w-auto">
                  <div className="relative flex-1 sm:w-48">
                    <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-muted-foreground" />
                    <Input
                      value={searchFilter}
                      onChange={(e) => setSearchFilter(e.target.value)}
                      placeholder="Filter results..."
                      aria-label="Filter results"
                      className="h-8 pl-8 text-xs font-sans bg-background/60"
                    />
                  </div>

                  {selectedTag && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setSelectedTag(null)}
                      className="h-8 text-xs px-2"
                    >
                      Clear tag ({selectedTag})
                    </Button>
                  )}
                </div>
              </div>
            )}

            {/* Skill Tags Filter Bar */}
            {allTags.length > 0 && (
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-xs text-muted-foreground font-mono flex items-center gap-1 mr-1">
                  <SlidersHorizontal className="w-3 h-3" /> Filter Tag:
                </span>
                {allTags.map((tag) => (
                  <button
                    key={tag}
                    onClick={() => setSelectedTag(selectedTag === tag ? null : tag)}
                    className={`text-[11px] px-2.5 py-1 rounded-md border font-mono transition-colors cursor-pointer ${
                      selectedTag === tag
                        ? "bg-primary text-white border-primary"
                        : "bg-secondary/50 border-border/50 text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {tag}
                  </button>
                ))}
              </div>
            )}

            {/* Job Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredJobs.map((job, idx) => (
                <Card
                  key={idx}
                  className="border-border/60 hover:border-primary/50 transition-all duration-300 hover:shadow-lg hover:-translate-y-1 bg-card/70 backdrop-blur-sm flex flex-col justify-between group overflow-hidden"
                >
                  <CardHeader className="p-4 pb-2 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <Badge
                        variant="outline"
                        className={`font-mono text-[10px] uppercase py-0 px-2 h-5 border ${
                          job.source === "LinkedIn"
                            ? "border-[#0a66c2]/40 text-[#0a66c2] bg-[#0a66c2]/10"
                            : job.source === "Naukri"
                            ? "border-[#4a7aff]/40 text-[#4a7aff] bg-[#4a7aff]/10"
                            : "border-amber-500/40 text-amber-500 bg-amber-500/10"
                        }`}
                      >
                        {job.source}
                      </Badge>

                      {job.postedDate && (
                        <span className="text-[11px] font-mono text-muted-foreground flex items-center gap-1">
                          <Clock className="w-3 h-3" /> {job.postedDate}
                        </span>
                      )}
                    </div>

                    <div>
                      <h4 className="font-bold text-base text-foreground group-hover:text-primary transition-colors line-clamp-2 leading-snug">
                        {job.title}
                      </h4>
                      <p className="text-xs font-semibold text-primary/90 flex items-center gap-1.5 mt-1">
                        <Building2 className="w-3.5 h-3.5" />
                        <span>{job.company}</span>
                      </p>
                    </div>
                  </CardHeader>

                  <CardContent className="p-4 pt-0 space-y-3">
                    <div className="flex flex-wrap gap-2 text-xs text-muted-foreground pt-1">
                      {job.location && (
                        <span className="flex items-center gap-1 bg-secondary/50 px-2 py-0.5 rounded-md border border-border/30">
                          <MapPin className="w-3 h-3 text-muted-foreground" />
                          <span className="truncate max-w-[150px]">{job.location}</span>
                        </span>
                      )}
                      {job.experience && (
                        <span className="flex items-center gap-1 bg-secondary/50 px-2 py-0.5 rounded-md border border-border/30">
                          <Briefcase className="w-3 h-3 text-muted-foreground" />
                          <span>{job.experience}</span>
                        </span>
                      )}
                      {job.salary && (
                        <span className="flex items-center gap-1 bg-emerald-500/10 text-emerald-500 border border-emerald-500/20 px-2 py-0.5 rounded-md font-mono font-medium">
                          <DollarSign className="w-3 h-3" />
                          <span>{job.salary}</span>
                        </span>
                      )}
                    </div>

                    {job.description && (
                      <p className="text-xs text-muted-foreground line-clamp-2 leading-relaxed">
                        {job.description}
                      </p>
                    )}

                    {job.tags && job.tags.length > 0 && (
                      <div className="flex flex-wrap gap-1 pt-1">
                        {job.tags.slice(0, 4).map((t, tidx) => (
                          <span
                            key={tidx}
                            className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-primary/10 text-primary border border-primary/20"
                          >
                            {t}
                          </span>
                        ))}
                      </div>
                    )}

                    <div className="pt-3 border-t border-border/40 flex items-center justify-between text-xs">
                      <span className="text-[10px] font-mono text-muted-foreground">
                        {new Date(job.scrapedAt).toLocaleTimeString()}
                      </span>

                      <a
                        href={job.sourceUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-primary hover:text-primary/80 font-semibold transition-colors"
                      >
                        <span>Apply</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>

            {/* Empty State */}
            {!isLoading && jobs.length === 0 && (
              <Card className="border-dashed border-border/80 bg-card/30 p-12 text-center space-y-4">
                <div className="w-16 h-16 rounded-2xl bg-secondary/80 flex items-center justify-center mx-auto text-muted-foreground">
                  <Search className="w-8 h-8 opacity-40" />
                </div>
                <div className="space-y-1">
                  <h3 className="font-bold text-lg">
                    {hasSearched ? "No jobs to show" : "No Job Data Fetched Yet"}
                  </h3>
                  <p className="text-sm text-muted-foreground max-w-md mx-auto">
                    Click <strong>"Scrape Now"</strong> above to{" "}
                    {DEMO ? "load the sample jobs." : "search LinkedIn, Naukri, or the sandbox."}
                  </p>
                </div>
                <Button onClick={handleScrape} variant="outline" className="font-mono text-xs">
                  Launch Ingestion Run
                </Button>
              </Card>
            )}
          </TabsContent>

          {/* ═══════════ TAB 2: TELEMETRY ═══════════ */}
          <TabsContent value="telemetry" className="space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {/* Circuit Breaker */}
              <Card className="border-border/60 bg-card/70 backdrop-blur-xl">
                <CardHeader className="p-4 pb-2">
                  <CardTitle className="text-sm font-semibold flex items-center gap-2">
                    <Shield className="w-4 h-4 text-primary" /> Circuit Breaker
                  </CardTitle>
                  <CardDescription className="text-xs">
                    Auto-cooldown upon consecutive failures
                  </CardDescription>
                </CardHeader>
                <CardContent className="p-4 pt-2 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-mono text-muted-foreground">State:</span>
                    <Badge
                      variant={telemetry?.circuitBreaker.isOpen ? "destructive" : "outline"}
                      className="font-mono text-xs"
                    >
                      {telemetry?.circuitBreaker.isOpen ? "OPEN (COOLING DOWN)" : "CLOSED (HEALTHY)"}
                    </Badge>
                  </div>
                  <div className="flex items-center justify-between text-xs font-mono">
                    <span className="text-muted-foreground">Failure Threshold:</span>
                    <span className="font-bold">3 strikes</span>
                  </div>
                  <div className="flex items-center justify-between text-xs font-mono">
                    <span className="text-muted-foreground">Current Failures:</span>
                    <span className="font-bold">{telemetry?.circuitBreaker.failureCount ?? 0}</span>
                  </div>
                  <div className="flex items-center justify-between text-xs font-mono">
                    <span className="text-muted-foreground">Cooldown Window:</span>
                    <span>30,000 ms</span>
                  </div>
                </CardContent>
              </Card>

              {/* Identity Pool */}
              <Card className="border-border/60 bg-card/70 backdrop-blur-xl">
                <CardHeader className="p-4 pb-2">
                  <CardTitle className="text-sm font-semibold flex items-center gap-2">
                    <Cpu className="w-4 h-4 text-primary" /> Identity Pool
                  </CardTitle>
                  <CardDescription className="text-xs">
                    5 Rotating Stealth Fingerprints
                  </CardDescription>
                </CardHeader>
                <CardContent className="p-4 pt-2 space-y-2">
                  {telemetry?.identityPool.identities.map((id) => (
                    <div
                      key={id.id}
                      className="flex items-center justify-between text-xs font-mono bg-secondary/40 p-2 rounded-md border border-border/30"
                    >
                      <span className="font-semibold text-foreground">{id.id}</span>
                      <div className="flex items-center gap-2">
                        <span className="text-muted-foreground">{id.requestCount} reqs</span>
                        <span
                          className={`w-2 h-2 rounded-full ${
                            id.isCoolingDown ? "bg-destructive animate-ping" : "bg-emerald-500"
                          }`}
                        />
                      </div>
                    </div>
                  )) || <p className="text-xs text-muted-foreground">Loading identity pool...</p>}
                </CardContent>
              </Card>

              {/* Last Scrape Telemetry */}
              <Card className="border-border/60 bg-card/70 backdrop-blur-xl">
                <CardHeader className="p-4 pb-2">
                  <CardTitle className="text-sm font-semibold flex items-center gap-2">
                    <Activity className="w-4 h-4 text-primary" /> Ingestion Telemetry
                  </CardTitle>
                  <CardDescription className="text-xs">
                    Performance of most recent run
                  </CardDescription>
                </CardHeader>
                <CardContent className="p-4 pt-2 space-y-3 text-xs font-mono">
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">Source:</span>
                    <span className="font-bold text-foreground">
                      {telemetry?.lastScrape?.source.toUpperCase() ?? "IDLE"}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">Jobs Parsed:</span>
                    <span className="font-bold text-foreground">
                      {telemetry?.lastScrape?.jobCount ?? 0}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">Duration:</span>
                    <span className="font-bold text-primary">
                      {telemetry?.lastScrape?.durationMs ? `${telemetry.lastScrape.durationMs}ms` : "—"}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">Status:</span>
                    <span className="text-emerald-500 font-bold">
                      {telemetry?.lastScrape?.status ?? "READY"}
                    </span>
                  </div>
                </CardContent>
              </Card>
            </div>
          </TabsContent>

          {/* ═══════════ TAB 3: DETECTION SURFACE ═══════════ */}
          <TabsContent value="detection" className="space-y-6">
            <Card className="border-border/60 bg-card/70 backdrop-blur-xl">
              <CardHeader className="p-6">
                <CardTitle className="text-base font-bold flex items-center gap-2">
                  <Shield className="w-5 h-5 text-primary" /> Detection Surface Breakdown
                </CardTitle>
                <CardDescription className="text-xs">
                  Which bot-detection signals the pipeline addresses, and how.
                </CardDescription>
              </CardHeader>
              <CardContent className="p-6 pt-0">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs font-mono">
                    <thead>
                      <tr className="border-b border-border text-muted-foreground">
                        <th className="pb-3 font-semibold">Detection Signal</th>
                        <th className="pb-3 font-semibold">How Real Platforms Check It</th>
                        <th className="pb-3 font-semibold">Our Defense Strategy</th>
                        <th className="pb-3 font-semibold text-right">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/40">
                      <tr>
                        <td className="py-3 font-bold text-foreground">navigator.webdriver</td>
                        <td className="py-3 text-muted-foreground font-sans">Set to true in default automated Chrome</td>
                        <td className="py-3 text-primary font-sans">Init script overrides property to false + realistic plugins array</td>
                        <td className="py-3 text-right"><Badge variant="outline" className="text-emerald-500 border-emerald-500/30">Cloaked</Badge></td>
                      </tr>
                      <tr>
                        <td className="py-3 font-bold text-foreground">Request Timing Regularity</td>
                        <td className="py-3 text-muted-foreground font-sans">Exact interval triggers velocity rate limits</td>
                        <td className="py-3 text-primary font-sans">PacedThrottle with 1.5–4.0s randomized human jitter & pauses</td>
                        <td className="py-3 text-right"><Badge variant="outline" className="text-emerald-500 border-emerald-500/30">Jittered</Badge></td>
                      </tr>
                      <tr>
                        <td className="py-3 font-bold text-foreground">Header Order & Completeness</td>
                        <td className="py-3 text-muted-foreground font-sans">Missing sec-ch-ua, sec-fetch-* reveals curl/axios</td>
                        <td className="py-3 text-primary font-sans">Full browser network context injects valid Chromium client hints</td>
                        <td className="py-3 text-right"><Badge variant="outline" className="text-emerald-500 border-emerald-500/30">Spoofed</Badge></td>
                      </tr>
                      <tr>
                        <td className="py-3 font-bold text-foreground">Session Consistency</td>
                        <td className="py-3 text-muted-foreground font-sans">Fresh cookies on every hit look like bot spawns</td>
                        <td className="py-3 text-primary font-sans">Persistent storageState per identity reuses cookies/sessions across runs</td>
                        <td className="py-3 text-right"><Badge variant="outline" className="text-emerald-500 border-emerald-500/30">Persisted</Badge></td>
                      </tr>
                      <tr>
                        <td className="py-3 font-bold text-foreground">Markup Drift (DOM Layout)</td>
                        <td className="py-3 text-muted-foreground font-sans">Class name hashing causes static scrapers to silently return 0</td>
                        <td className="py-3 text-primary font-sans">Multi-tier resolveSelectorStrategy falls through known patterns loudly</td>
                        <td className="py-3 text-right"><Badge variant="outline" className="text-emerald-500 border-emerald-500/30">Resilient</Badge></td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          {/* ═══════════ TAB 4: DRIFT SIMULATOR ═══════════ */}
          <TabsContent value="drift" className="space-y-6">
            <Card className="border-border/60 bg-card/70 backdrop-blur-xl">
              <CardHeader className="p-6">
                <CardTitle className="text-base font-bold flex items-center gap-2">
                  <RotateCw className="w-5 h-5 text-primary" /> Sandbox Markup Drift Simulator
                </CardTitle>
                <CardDescription className="text-xs">
                  The mock sandbox (:4000) intentionally flips its HTML structure between `layout-v1-divs` and `layout-v2-list` every 20 requests.
                </CardDescription>
              </CardHeader>
              <CardContent className="p-6 pt-0 space-y-4">
                <div className="flex items-center gap-3">
                  <Button
                    onClick={runDriftTest}
                    disabled={isDriftTesting}
                    className="font-mono text-xs bg-amber-500 hover:bg-amber-600 text-black font-bold"
                  >
                    {isDriftTesting ? (
                      <RefreshCw className="w-3.5 h-3.5 animate-spin mr-1.5" />
                    ) : (
                      <Play className="w-3.5 h-3.5 mr-1.5 fill-current" />
                    )}
                    Fire 3 Test Requests
                  </Button>
                  <span className="text-xs text-muted-foreground font-mono">
                    Tests automatic fallback without breaking pipeline output
                  </span>
                </div>

                <div className="bg-black/80 rounded-xl p-4 font-mono text-xs text-emerald-400 space-y-1.5 min-h-[160px] max-h-[260px] overflow-y-auto border border-border/40">
                  {driftSimLogs.length === 0 ? (
                    <p className="text-muted-foreground">Click button above to stream live drift logs...</p>
                  ) : (
                    driftSimLogs.map((log, lidx) => <p key={lidx}>{log}</p>)
                  )}
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          {/* ═══════════ TAB 5: SYSTEM ARCHITECTURE & FLOW ═══════════ */}
          <TabsContent value="architecture" className="space-y-6">
            <Card className="border-purple-500/30 bg-purple-950/10 backdrop-blur-xl shadow-2xl">
              <CardHeader className="p-6">
                <div className="flex items-center gap-3">
                  <div className="p-2.5 rounded-xl bg-purple-500/20 text-purple-400 border border-purple-500/30">
                    <Layers className="w-6 h-6" />
                  </div>
                  <div>
                    <CardTitle className="text-xl">Visual System Architecture & Technical Flow</CardTitle>
                    <CardDescription>
                      End-to-end multi-source ingestion pipeline: Stealth Browser Automation, 5-Identity Rotation, Paced Throttle, Selector Fallbacks & Circuit Breaker.
                    </CardDescription>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="p-6 pt-0 space-y-8">
                {/* 1. End-to-End Visual Nodes Map */}
                <div className="space-y-4">
                  <h3 className="text-sm font-semibold uppercase tracking-wider text-purple-300 flex items-center gap-2">
                    <Network className="w-4 h-4" /> Pipeline Node Topology
                  </h3>
                  <div className="grid grid-cols-1 md:grid-cols-5 gap-3">
                    {/* Node 1 */}
                    <div className="p-4 rounded-xl border border-border/60 bg-card/80 space-y-2 relative group hover:border-primary/50 transition-colors">
                      <div className="flex items-center justify-between text-xs text-muted-foreground font-mono">
                        <span>NODE 01</span>
                        <Badge variant="outline" className="text-[10px] bg-primary/10 text-primary border-primary/20">Client</Badge>
                      </div>
                      <div className="font-semibold text-sm flex items-center gap-1.5 text-foreground">
                        <Sparkles className="w-4 h-4 text-amber-400" /> React 19 UI
                      </div>
                      <p className="text-xs text-muted-foreground">Vite, Tailwind v4, shadcn console UI sending query parameters.</p>
                    </div>

                    {/* Node 2 */}
                    <div className="p-4 rounded-xl border border-border/60 bg-card/80 space-y-2 relative group hover:border-cyan-500/50 transition-colors">
                      <div className="flex items-center justify-between text-xs text-muted-foreground font-mono">
                        <span>NODE 02</span>
                        <Badge variant="outline" className="text-[10px] bg-cyan-500/10 text-cyan-400 border-cyan-500/20">REST API</Badge>
                      </div>
                      <div className="font-semibold text-sm flex items-center gap-1.5 text-foreground">
                        <Server className="w-4 h-4 text-cyan-400" /> Express Router
                      </div>
                      <p className="text-xs text-muted-foreground">Handles `/api/jobs` and `/api/telemetry` requests with CORS validation.</p>
                    </div>

                    {/* Node 3 */}
                    <div className="p-4 rounded-xl border border-purple-500/30 bg-purple-950/20 space-y-2 relative group hover:border-purple-500/60 transition-colors">
                      <div className="flex items-center justify-between text-xs text-muted-foreground font-mono">
                        <span>NODE 03</span>
                        <Badge variant="outline" className="text-[10px] bg-purple-500/10 text-purple-400 border-purple-500/20">Core Stealth</Badge>
                      </div>
                      <div className="font-semibold text-sm flex items-center gap-1.5 text-foreground">
                        <Shield className="w-4 h-4 text-purple-400" /> Stealth Engine
                      </div>
                      <p className="text-xs text-muted-foreground">Rotates 5 browser identities (User-Agent, viewports, persisted session cookies).</p>
                    </div>

                    {/* Node 4 */}
                    <div className="p-4 rounded-xl border border-emerald-500/30 bg-emerald-950/20 space-y-2 relative group hover:border-emerald-500/60 transition-colors">
                      <div className="flex items-center justify-between text-xs text-muted-foreground font-mono">
                        <span>NODE 04</span>
                        <Badge variant="outline" className="text-[10px] bg-emerald-500/10 text-emerald-400 border-emerald-500/20">Adapters</Badge>
                      </div>
                      <div className="font-semibold text-sm flex items-center gap-1.5 text-foreground">
                        <GitFork className="w-4 h-4 text-emerald-400" /> Sources Registry
                      </div>
                      <p className="text-xs text-muted-foreground">Parallel execution: LinkedIn Guest API + Naukri Playwright Browser + Sandbox Target.</p>
                    </div>

                    {/* Node 5 */}
                    <div className="p-4 rounded-xl border border-amber-500/30 bg-amber-950/20 space-y-2 relative group hover:border-amber-500/60 transition-colors">
                      <div className="flex items-center justify-between text-xs text-muted-foreground font-mono">
                        <span>NODE 05</span>
                        <Badge variant="outline" className="text-[10px] bg-amber-500/10 text-amber-400 border-amber-500/20">Resilience</Badge>
                      </div>
                      <div className="font-semibold text-sm flex items-center gap-1.5 text-foreground">
                        <Activity className="w-4 h-4 text-amber-400" /> Circuit & Fallback
                      </div>
                      <p className="text-xs text-muted-foreground">Multi-selector strategy fallback on HTML drift + 30s circuit breaker cooldown on blocks.</p>
                    </div>
                  </div>
                </div>

                {/* 2. Mermaid Interactive Flowchart Diagram */}
                <div className="space-y-4 pt-2">
                  <h3 className="text-sm font-semibold uppercase tracking-wider text-purple-300 flex items-center gap-2">
                    <GitFork className="w-4 h-4 text-purple-400" /> Interactive Flowchart Diagram
                  </h3>
                  <MermaidChart chart={`
graph TD
    A["Client UI (React 19 Console)"] -->|1. GET /api/jobs| B["Express Router (:5000)"]
    B -->|2. Check Health| C{"Circuit Breaker"}
    C -->|Open / Cooling| D["Return Degraded Status"]
    C -->|Closed / Healthy| E["Identity Pool Manager"]
    E -->|3. Get 1 of 5 Fingerprints| F["PacedThrottle Jitter"]
    F -->|4. Sleep 1.5s - 4.0s| G["Stealth Playwright Context"]
    G -->|5. Parallel Execution| H{"Sources Registry"}
    H -->|LinkedIn| I["LinkedIn Guest Adapter"]
    H -->|Naukri| J["Naukri Stealth Browser"]
    H -->|Mock Sandbox| K["Sandbox Target Engine"]
    I --> L["Selector Fallback Parser"]
    J --> L
    K --> L
    L -->|6. Dedup & Validate| M["Standardized JSON Stream"]
    M -->|7. Display Live Jobs & Telemetry| A
                  `} />
                </div>

                {/* 3. Mermaid Sequence Diagram Trace */}
                <div className="space-y-4 pt-2">
                  <h3 className="text-sm font-semibold uppercase tracking-wider text-purple-300 flex items-center gap-2">
                    <Activity className="w-4 h-4 text-purple-400" /> Ingestion & Resilience Sequence Flow
                  </h3>
                  <MermaidChart chart={`
sequenceDiagram
    autonumber
    actor Dashboard as React Dashboard
    participant API as Express API Router
    participant CB as Circuit Breaker
    participant Pool as Identity Pool
    participant Throttle as PacedThrottle
    participant Browser as Stealth Playwright
    participant Target as Naukri / LinkedIn Target
    participant Parser as Selector Fallback Parser

    Dashboard->>API: GET /api/jobs?source=all&q=React
    API->>CB: isOpen()?
    alt Circuit Breaker Open (Cooling Down)
        CB-->>API: Tripped (30s Cooldown Active)
        API-->>Dashboard: Return Circuit Warning Notice
    else Circuit Breaker Closed (Healthy)
        CB-->>API: OK (Healthy)
        API->>Pool: acquireNextIdentity()
        Pool-->>API: Return UA, Viewport, Cookies
        API->>Throttle: wait() (1.5s-4.0s Jitter)
        Throttle-->>API: Delay Completed
        API->>Browser: launchStealthContext(identity)
        Browser->>Target: GET searchUrl (Stealth Headers)
        Target-->>Browser: HTML / Rendered DOM
        Browser->>Parser: resolveSelectorStrategy()
        alt Primary Selector (.srp-jobtuple) Matches
            Parser-->>API: Return Parsed Job Cards
        else Layout Drifted -> Fallback Selector (.cust-job-tuple)
            Parser-->>API: Return Fallback Job Cards
        end
        API->>CB: recordSuccess()
        API-->>Dashboard: Return Live Jobs + Telemetry Payload
    end
                  `} />
                </div>

                {/* 4. Visual Sequence Flow Trace */}
                <div className="space-y-4 pt-2">
                  <h3 className="text-sm font-semibold uppercase tracking-wider text-purple-300 flex items-center gap-2">
                    <Layers className="w-4 h-4" /> Step-by-Step Execution Trace
                  </h3>
                  
                  <div className="space-y-3">
                    <div className="flex items-start gap-3 p-3.5 rounded-xl border border-border/50 bg-background/50 text-xs font-mono">
                      <div className="w-6 h-6 rounded-full bg-primary/20 text-primary flex items-center justify-center font-bold shrink-0">1</div>
                      <div className="space-y-1">
                        <div className="text-foreground font-semibold flex items-center gap-2">
                          User Request Dispatch <ArrowRight className="w-3 h-3 text-muted-foreground" /> <code className="text-primary">GET /api/jobs?source=all&q=React&loc=India</code>
                        </div>
                        <p className="text-muted-foreground text-[11px]">The dashboard fires a unified REST query across selected platforms.</p>
                      </div>
                    </div>

                    <div className="flex items-start gap-3 p-3.5 rounded-xl border border-border/50 bg-background/50 text-xs font-mono">
                      <div className="w-6 h-6 rounded-full bg-amber-500/20 text-amber-400 flex items-center justify-center font-bold shrink-0">2</div>
                      <div className="space-y-1">
                        <div className="text-foreground font-semibold flex items-center gap-2">
                          Circuit Breaker Pre-Check <ArrowRight className="w-3 h-3 text-muted-foreground" /> <code className="text-amber-400">CircuitBreaker.isOpen()</code>
                        </div>
                        <p className="text-muted-foreground text-[11px]">Verifies the source isn't currently under a 30s cooldown from prior bot blocks. If tripped, graceful degradation notice is returned.</p>
                      </div>
                    </div>

                    <div className="flex items-start gap-3 p-3.5 rounded-xl border border-border/50 bg-background/50 text-xs font-mono">
                      <div className="w-6 h-6 rounded-full bg-purple-500/20 text-purple-400 flex items-center justify-center font-bold shrink-0">3</div>
                      <div className="space-y-1">
                        <div className="text-foreground font-semibold flex items-center gap-2">
                          Identity & Pacing Initialization <ArrowRight className="w-3 h-3 text-muted-foreground" /> <code className="text-purple-400">IdentityPool.next() + PacedThrottle.wait()</code>
                        </div>
                        <p className="text-muted-foreground text-[11px]">Acquires the next available browser fingerprint and introduces 1.5s–4s jittered delay to defeat bot timing checks.</p>
                      </div>
                    </div>

                    <div className="flex items-start gap-3 p-3.5 rounded-xl border border-border/50 bg-background/50 text-xs font-mono">
                      <div className="w-6 h-6 rounded-full bg-cyan-500/20 text-cyan-400 flex items-center justify-center font-bold shrink-0">4</div>
                      <div className="space-y-1">
                        <div className="text-foreground font-semibold flex items-center gap-2">
                          Stealth Playwright Execution <ArrowRight className="w-3 h-3 text-muted-foreground" /> <code className="text-cyan-400">launchStealthContext(identity)</code>
                        </div>
                        <p className="text-muted-foreground text-[11px]">Boots browser context with `navigator.webdriver` cloaked, realistic language headers, and session cookie restoration.</p>
                      </div>
                    </div>

                    <div className="flex items-start gap-3 p-3.5 rounded-xl border border-border/50 bg-background/50 text-xs font-mono">
                      <div className="w-6 h-6 rounded-full bg-emerald-500/20 text-emerald-400 flex items-center justify-center font-bold shrink-0">5</div>
                      <div className="space-y-1">
                        <div className="text-foreground font-semibold flex items-center gap-2">
                          Selector Fallback Resolution <ArrowRight className="w-3 h-3 text-muted-foreground" /> <code className="text-emerald-400">resolveSelectorStrategy(strategies)</code>
                        </div>
                        <p className="text-muted-foreground text-[11px]">Evaluates primary CSS selectors. If website layout evolved (markup drift), it falls back to backup selector arrays automatically.</p>
                      </div>
                    </div>

                    <div className="flex items-start gap-3 p-3.5 rounded-xl border border-border/50 bg-background/50 text-xs font-mono">
                      <div className="w-6 h-6 rounded-full bg-blue-500/20 text-blue-400 flex items-center justify-center font-bold shrink-0">6</div>
                      <div className="space-y-1">
                        <div className="text-foreground font-semibold flex items-center gap-2">
                          Standardized Result Stream <ArrowRight className="w-3 h-3 text-muted-foreground" /> <code className="text-blue-400">res.json({`{ jobs, telemetry }`})</code>
                        </div>
                        <p className="text-muted-foreground text-[11px]">Deduplicates job postings across sources, updates live telemetry logs, and renders cards on the UI.</p>
                      </div>
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </main>

      {/* ── Footer ── */}
      <footer className="border-t border-border/60 bg-background/50 backdrop-blur-md py-6 text-xs text-muted-foreground z-10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <span className="font-bold text-foreground">JobPulse</span>
            <span>— Acdyon Engineering Frontend Challenge</span>
          </div>

          <div className="flex items-center gap-4 font-mono">
            <a href={`${API_BASE || ""}/api/jobs`} target="_blank" className="hover:text-primary transition-colors">
              /api/jobs
            </a>
            <a href={`${API_BASE || ""}/api/telemetry`} target="_blank" className="hover:text-primary transition-colors">
              /api/telemetry
            </a>
            <a href={`${API_BASE || ""}/health`} target="_blank" className="hover:text-primary transition-colors">
              /health
            </a>
          </div>
        </div>
      </footer>

      {/* ── Easter Egg HUD Matrix Canvas ── */}
      {easterEggActive && (
        <div className="fixed inset-0 z-50 pointer-events-auto flex flex-col justify-between p-6">
          <canvas ref={canvasRef} className="absolute inset-0 z-0" />
          <div className="relative z-10 flex justify-between items-start">
            <Badge className="bg-indigo-600 text-white font-mono text-sm px-3 py-1">
              🎮 STEALTH DEBUG HUD ACTIVATED (KONAMI CODE DETECTED)
            </Badge>
            <Button
              variant="destructive"
              size="sm"
              onClick={() => setEasterEggActive(false)}
              className="font-mono text-xs"
            >
              Close HUD [ESC]
            </Button>
          </div>

          <div className="relative z-10 max-w-xl bg-black/90 p-4 rounded-xl border border-primary/50 text-emerald-400 font-mono text-xs space-y-2 backdrop-blur-md">
            <p className="font-bold text-white">✨ BONUS ROUND: Acdyon Easter Egg Found!</p>
            <p>• Identity Pool: 5 active stealth fingerprints</p>
            <p>• Pacing: PacedThrottle active (1500–4000ms jitter window)</p>
            <p>• Resilience: resolveSelectorStrategy armed for DOM mutations</p>
            <p>• Real Sources: LinkedIn Guest API, Naukri Chromium Engine, Sandbox</p>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
