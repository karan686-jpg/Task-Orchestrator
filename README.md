# Distributed Task Orchestrator

Asynchronous task ingestion and isolated background worker pipeline built with **Express, BullMQ, Redis, MongoDB, React, SSE, Docker Compose, GitHub Actions, and Jest**.

## Architecture

1. **Async Task Ingestion (`POST /tasks`)**:
   - Acquires a 24-hour **atomic idempotency key** in Redis using `SET idempotency:<key> <taskId> EX 86400 NX`. Duplicate requests return `200 OK` with the existing `taskId` and never enqueue duplicate jobs.
   - Persists the task as `PENDING` in MongoDB, enqueues into BullMQ (`taskQueue`) with `3` retry attempts and `5000ms` exponential backoff, and responds immediately with `201 Created`.
2. **Isolated BullMQ Workers (`backend/worker.js`)**:
   - Decouples CPU-intensive PDF generation (`pdfkit` + SHA-256 checksum) into separate worker processes (`concurrency: 2`).
   - Exhausted jobs after 3 retries are automatically quarantined in MongoDB (`status: "FAILED"`) for **Dead Letter Queue (DLQ)** triage and manual retry via `POST /tasks/:id/retry`.
   - Handles `SIGINT` / `SIGTERM` POSIX signals to drain active jobs and close Redis/MongoDB connections gracefully.
3. **Real-Time SSE Dashboard (`frontend/src/App.jsx`)**:
   - Subscribes to `GET /tasks/events/stream` backed by **Redis Pub/Sub** (`task_updates`), pushing live task progress to React without HTTP polling.

## Quick Start

### Option A: Docker Compose
```bash
docker compose up --build
```

### Option B: Local Development
```bash
# 1. Start Express API (Port 5000)
cd backend && npm install && npm start

# 2. Start Isolated Worker
cd backend && npm run worker

# 3. Start React Dashboard (Port 5173)
cd frontend && npm install && npm run dev
```

## Testing & Benchmark

```bash
# Run automated Jest test suite (7/7 tests)
cd backend && npm test

# Run 50-concurrent-client Autocannon benchmark (10s)
cd backend && npm run benchmark
```

## API Endpoints

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `POST` | `/tasks` | Submit task with atomic 24h `Idempotency-Key` |
| `GET` | `/tasks/events/stream` | SSE stream powered by Redis Pub/Sub |
| `GET` | `/tasks/failed` | Fetch failed tasks in MongoDB DLQ |
| `GET` | `/tasks/:id` | Fetch single task status |
| `GET` | `/tasks/:id/download` | Download generated PDF report |
| `POST` | `/tasks/:id/retry` | Re-enqueue a `FAILED` DLQ task |
