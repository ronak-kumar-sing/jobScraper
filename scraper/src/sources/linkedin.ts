import { Page } from "playwright";
import { JobListing, SourceAdapter, SearchQuery } from "../core/types";
import { resolveSelectorStrategy, assertOk, safeText, safeAttr } from "../core/resilience";

/**
 * LINKEDIN PUBLIC GUEST ADAPTER
 *
 * Hits LinkedIn's publicly accessible guest job search endpoint. This
 * endpoint serves HTML fragments for unauthenticated users and does NOT
 * require login — it's the same endpoint that powers the public LinkedIn
 * job search page for logged-out visitors.
 *
 * Strategy:
 * - Fetch the guest API HTML via the page context (so cookies/headers
 *   come from our stealth identity, not a raw HTTP client).
 * - Parse the returned HTML cards with multi-selector fallback.
 * - No login, no auth token, no ToS-violating credential use.
 */
export const linkedInAdapter: SourceAdapter = {
  name: "LinkedIn",
  baseUrl: "https://www.linkedin.com",

  selectorStrategies: [
    {
      label: "guest-api-base-card-2024",
      cardSelector: ".base-card, .base-search-card, .job-search-card",
      fields: {
        title: ".base-search-card__title, h3.base-search-card__title",
        company:
          ".base-search-card__subtitle, h4.base-search-card__subtitle",
        location: ".job-search-card__location",
      },
    },
    {
      label: "guest-api-result-card",
      cardSelector: "[data-entity-urn]",
      fields: {
        title: "h3, .base-search-card__title",
        company: "h4, .base-search-card__subtitle",
        location: ".job-search-card__location, .base-search-card__metadata",
      },
    },
  ],

  async fetchJobs(
    page: Page,
    query: SearchQuery = {}
  ): Promise<JobListing[]> {
    const keyword = encodeURIComponent(query.keyword || "Software Engineer");
    const location = encodeURIComponent(query.location || "India");
    const limit = Math.min(query.limit || 25, 25); // LinkedIn paginates in 25s

    const apiUrl = `https://www.linkedin.com/jobs-guest/jobs/api/seeMoreJobPostings/search?keywords=${keyword}&location=${location}&start=0`;

    console.log(`[LinkedIn] Fetching: ${apiUrl}`);

    // Navigate the stealth page to the guest API URL.
    // This returns an HTML fragment, not a full page.
    const response = await page.goto(apiUrl, { waitUntil: "domcontentloaded", timeout: 15000 });
    assertOk(response, "LinkedIn");

    // An empty body is how this endpoint says "no results"
    if ((await page.locator("body").innerHTML()).trim() === "") return [];

    // Throws StructuralDriftError for a page with content but no job cards
    const matchedStrategy = await resolveSelectorStrategy(page, this.selectorStrategies);

    const cards = await page.locator(matchedStrategy.cardSelector).all();
    console.log(
      `[LinkedIn] Selector strategy "${matchedStrategy.label}" matched ${cards.length} cards`
    );
    const jobs: JobListing[] = [];

    // safeText/safeAttr return "" at once for a missing field, so one absent
    // element neither drops the card nor waits for a timeout.
    for (const card of cards) {
      const { fields } = matchedStrategy;
      const title = await safeText(card, fields.title);
      const company = await safeText(card, fields.company);
      if (!title || !company) continue;

      const location = await safeText(card, fields.location);
      const link = await safeAttr(card, "a.base-card__full-link, a", "href");
      const postedDate = (await safeText(card, "time")) || undefined;
      const companyLogo =
        (await safeAttr(card, "img", "data-delayed-url")) ||
        (await safeAttr(card, "img", "src")) ||
        undefined;

      // The entity URN is LinkedIn's job ID
      const entityUrn = (await card.getAttribute("data-entity-urn")) ?? undefined;
      const externalId = entityUrn?.replace("urn:li:jobPosting:", "");

      jobs.push({
        title,
        company,
        location,
        sourceUrl: link || `https://www.linkedin.com/jobs/view/${externalId || ""}`,
        source: "LinkedIn",
        postedDate,
        externalId,
        companyLogo,
        scrapedAt: new Date().toISOString(),
      });
    }

    // Deduplicate (the guest API sometimes repeats a job), then apply the limit
    const seen = new Set<string>();
    const deduped = jobs
      .filter((j) => {
        const key = j.externalId || `${j.title}|${j.company}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      })
      .slice(0, limit);

    console.log(
      `[LinkedIn] Scraped ${deduped.length} unique jobs (${jobs.length} raw)`
    );
    return deduped;
  },
};
