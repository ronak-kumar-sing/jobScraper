/**
 * Parser behaviour against saved synthetic pages. Every request is intercepted,
 * so these tests never contact LinkedIn, Naukri or anything else.
 */
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { Browser, chromium, Route } from "playwright";
import { JobListing, SearchQuery, SourceAdapter } from "../src/core/types";
import { linkedInAdapter } from "../src/sources/linkedin";
import { mockBoardAdapter } from "../src/sources/mockboard";
import { naukriAdapter } from "../src/sources/naukri";

let browser: Browser;
before(async () => {
  browser = await chromium.launch();
});
after(async () => {
  await browser.close();
});

const html = (body: string, status = 200) => (route: Route) =>
  route.fulfill({ status, contentType: "text/html", body });

async function fetchFrom(
  adapter: SourceAdapter,
  respond: (route: Route) => Promise<void>,
  query: SearchQuery = { keyword: "dev", location: "India", limit: 20 }
): Promise<JobListing[]> {
  const context = await browser.newContext();
  await context.route("**/*", respond);
  try {
    return await adapter.fetchJobs(await context.newPage(), query);
  } finally {
    await context.close();
  }
}

const linkedInCard = (id: number, { location = true, logo = true } = {}) => `
  <li><div class="base-card base-search-card job-search-card" data-entity-urn="urn:li:jobPosting:${id}">
    <a class="base-card__full-link" href="https://example.test/${id}">view</a>
    ${logo ? '<img data-delayed-url="https://example.test/logo.png">' : ""}
    <h3 class="base-search-card__title">Role ${id}</h3>
    <h4 class="base-search-card__subtitle">Company ${id}</h4>
    ${location ? '<span class="job-search-card__location">Pune</span>' : ""}
    <time>1 day ago</time>
  </div></li>`;

const naukriCard = (title: string, company: string, location = "Pune") => `
  <div class="srp-jobtuple-wrapper">
    <a class="title" href="https://example.test/job">${title}</a>
    <a class="comp-name">${company}</a>
    ${location ? `<span class="locWdth">${location}</span>` : ""}
  </div>`;

test("LinkedIn: keeps a card that has no location", async () => {
  const jobs = await fetchFrom(
    linkedInAdapter,
    html(`<ul>${linkedInCard(1)}${linkedInCard(2, { location: false })}</ul>`)
  );
  assert.deepEqual(jobs.map((j) => [j.externalId, j.location]), [["1", "Pune"], ["2", ""]]);
});

test("LinkedIn: does not wait for elements that are not there", async () => {
  const cards = [1, 2, 3, 4, 5].map((id) => linkedInCard(id, { logo: false })).join("");
  const started = Date.now();
  const jobs = await fetchFrom(linkedInAdapter, html(`<ul>${cards}</ul>`));
  assert.equal(jobs.length, 5);
  assert.ok(Date.now() - started < 5000, `took ${Date.now() - started}ms`);
});

test("LinkedIn: an HTTP error is a failure, not zero results", async () => {
  await assert.rejects(fetchFrom(linkedInAdapter, html("<h1>Too many requests</h1>", 429)), /429/);
});

test("LinkedIn: a page without job cards is reported as drift", async () => {
  await assert.rejects(
    fetchFrom(linkedInAdapter, html("<h1>Security verification</h1>")),
    /No known selector strategy matched/
  );
});

test("LinkedIn: an empty response means no results", async () => {
  assert.deepEqual(await fetchFrom(linkedInAdapter, html("")), []);
});

test("Naukri: does not invent a location", async () => {
  const jobs = await fetchFrom(naukriAdapter, html(naukriCard("Dev", "Acme", "")));
  assert.equal(jobs[0].location, "");
});

test("Naukri: applies the limit after removing duplicates", async () => {
  const cards = naukriCard("A", "X") + naukriCard("A", "X") + naukriCard("B", "Y") + naukriCard("C", "Z");
  const jobs = await fetchFrom(naukriAdapter, html(cards), { keyword: "dev", limit: 2 });
  assert.deepEqual(jobs.map((j) => j.title), ["A", "B"]);
});

test("Naukri: a challenge page is a failure, not zero results", async () => {
  await assert.rejects(
    fetchFrom(naukriAdapter, html("<h1>Please verify you are a human</h1>")),
    /No known selector strategy matched/
  );
});

test("Naukri: an unreachable site is a failure, not zero results", async () => {
  await assert.rejects(
    fetchFrom(naukriAdapter, (route) => route.abort("namenotresolved")),
    /ERR_NAME_NOT_RESOLVED/
  );
});

test("Sandbox: parses the drifted layout and honours limit", async () => {
  const listing = (n: number) =>
    `<li class="listing"><p class="role-name">Role ${n}</p><em class="org">Co</em>` +
    `<small class="place">Pune</small><small class="years">1-3 yrs</small></li>`;
  const jobs = await fetchFrom(
    mockBoardAdapter,
    (route) =>
      route.request().url().endsWith("/jobs")
        ? html(listing(1) + listing(2) + listing(3))(route)
        : html('<script>location.href = "/jobs"</script>')(route),
    { limit: 2 }
  );
  assert.deepEqual(jobs.map((j) => j.title), ["Role 1", "Role 2"]);
});
