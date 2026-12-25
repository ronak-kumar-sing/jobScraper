import { createApp } from "./app";

const PORT = process.env.PORT || 5000;

createApp().listen(PORT, () => {
  console.log(`\nJob ingestion pipeline running on port ${PORT}`);
  console.log(`  Dashboard:  http://localhost:${PORT}`);
  console.log(`  API:        http://localhost:${PORT}/api/jobs`);
  console.log(`  Telemetry:  http://localhost:${PORT}/api/telemetry`);
  console.log(`  Health:     http://localhost:${PORT}/health\n`);
});
