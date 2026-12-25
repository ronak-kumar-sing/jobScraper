/**
 * Fictional jobs for the hosted demo. Same entries as mock-target/server.js.
 */
const jobs = [
  ["Backend Engineer (Node.js)", "Nimbus Systems", "Bengaluru", "2-4 yrs"],
  ["Frontend Developer (React)", "Vertex Labs", "Pune", "1-3 yrs"],
  ["Full Stack Engineer", "Orbital Tech", "Remote (India)", "3-5 yrs"],
  ["DevOps Engineer", "Cascade Cloud", "Hyderabad", "2-5 yrs"],
  ["Data Engineer", "Lumen Analytics", "Gurgaon", "1-4 yrs"],
  ["SDE II - Platform", "Nimbus Systems", "Bengaluru", "3-6 yrs"],
]

export function sampleJobs() {
  const scrapedAt = new Date().toISOString()
  return jobs.map(([title, company, location, experience]) => ({
    title,
    company,
    location,
    experience,
    sourceUrl: "https://github.com/ronak-kumar-sing/jobScraper/blob/main/mock-target/server.js",
    source: "Mock-Target" as const,
    scrapedAt,
  }))
}
