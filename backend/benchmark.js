const autocannon = require("autocannon");
require("dotenv").config();

const PORT = process.env.PORT || 5000;
const url = `http://localhost:${PORT}/tasks`;

console.log(`Running benchmark: POST ${url} (50 connections, 10s)...`);

const instance = autocannon(
  {
    url,
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ type: "pdf-report" }),
    connections: 50,
    duration: 10,
  },
  (err, result) => {
    if (err) {
      console.error("Benchmark error:", err.message);
      process.exit(1);
    }
    console.log({
      totalRequests: result.requests.total,
      reqPerSec: Math.round(result.requests.average),
      avgLatencyMs: Number(result.latency.average.toFixed(2)),
      p99LatencyMs: result.latency.p99,
      errors: result.errors,
    });
  }
);

autocannon.track(instance, { renderProgressBar: true });
