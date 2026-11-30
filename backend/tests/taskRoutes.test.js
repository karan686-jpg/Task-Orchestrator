const request = require("supertest");
const express = require("express");

jest.mock("../models/Task");
jest.mock("../config/queue", () => ({
  add: jest.fn(),
}));
jest.mock("../config/redis", () => {
  const mockRedis = {
    duplicate: jest.fn(() => mockRedis),
    subscribe: jest.fn((channel, cb) => cb && cb(null)),
    on: jest.fn(),
    get: jest.fn().mockResolvedValue(null),
    set: jest.fn().mockResolvedValue("OK"),
    quit: jest.fn().mockResolvedValue("OK"),
  };
  return mockRedis;
});

const taskRoutes = require("../routes/taskRoutes");
const Task = require("../models/Task");
const taskQueue = require("../config/queue");
const redisClient = require("../config/redis");

const app = express();
app.use(express.json());
app.use("/tasks", taskRoutes);

describe("Task Orchestrator API", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  // 1. Async task ingestion & BullMQ enqueue
  it("POST /tasks creates a task, enqueues with 3-retry exponential backoff, and returns 201", async () => {
    const mockTaskId = "99f1a2b3c4d5e6f7a8b9c0d9";
    Task.prototype.save = jest.fn().mockResolvedValue({ _id: mockTaskId, type: "pdf-report" });
    taskQueue.add.mockResolvedValue({ id: "bullmq-job-1" });

    const res = await request(app)
      .post("/tasks")
      .set("Idempotency-Key", "unique-key-1")
      .send({ type: "pdf-report" });

    expect(res.statusCode).toBe(201);
    expect(res.body.taskId).toBe(mockTaskId);
    expect(res.body.isDuplicate).toBe(false);
    expect(redisClient.set).toHaveBeenCalledWith(
      "idempotency:unique-key-1",
      expect.any(String),
      "EX",
      86400,
      "NX"
    );
    expect(taskQueue.add).toHaveBeenCalledWith(
      "process-task",
      expect.objectContaining({ taskId: mockTaskId, type: "pdf-report" }),
      expect.objectContaining({
        attempts: 3,
        backoff: { type: "exponential", delay: 5000 },
      })
    );
  });

  // 2. Atomic 24-hour Redis idempotency replay
  it("POST /tasks prevents duplicate execution when atomic Idempotency-Key is replayed", async () => {
    redisClient.set.mockResolvedValueOnce(null);
    redisClient.get.mockResolvedValueOnce("cached-task-id-12345");

    const res = await request(app)
      .post("/tasks")
      .set("Idempotency-Key", "test-key-123")
      .send();

    expect(res.statusCode).toBe(200);
    expect(res.body.isDuplicate).toBe(true);
    expect(res.body.taskId).toBe("cached-task-id-12345");
    expect(taskQueue.add).not.toHaveBeenCalled();
  });

  // 3. Task status lookup (found)
  it("GET /tasks/:id returns task details when found", async () => {
    const mockTask = {
      _id: "64f1a2b3c4d5e6f7a8b9c0d1",
      status: "PROCESSING",
      progress: 40,
      result: null,
    };
    Task.findById.mockResolvedValue(mockTask);

    const res = await request(app).get(`/tasks/${mockTask._id}`);

    expect(res.statusCode).toBe(200);
    expect(res.body.taskId).toBe(mockTask._id);
    expect(res.body.status).toBe("PROCESSING");
    expect(res.body.progress).toBe(40);
  });

  // 4. Task status lookup (not found)
  it("GET /tasks/:id returns 404 when task does not exist", async () => {
    Task.findById.mockResolvedValue(null);

    const res = await request(app).get("/tasks/64f1a2b3c4d5e6f7a8b9c0d1");

    expect(res.statusCode).toBe(404);
    expect(res.body.error).toBe("Task not found");
  });

  // 5. MongoDB DLQ query
  it("GET /tasks/failed returns quarantined FAILED tasks from MongoDB DLQ", async () => {
    const mockFailed = [
      {
        _id: "64f1a2b3c4d5e6f7a8b9c0d1",
        progress: 40,
        result: "Fatal Error: Worker crash",
        updatedAt: new Date().toISOString(),
      },
    ];
    Task.find = jest.fn().mockReturnValue({
      sort: jest.fn().mockResolvedValue(mockFailed),
    });

    const res = await request(app).get("/tasks/failed");

    expect(res.statusCode).toBe(200);
    expect(res.body.count).toBe(1);
    expect(res.body.tasks[0].taskId).toBe(mockFailed[0]._id);
    expect(res.body.tasks[0].errorResult).toBe(mockFailed[0].result);
  });

  // 6. DLQ retry success
  it("POST /tasks/:id/retry resets FAILED task to PENDING and re-enqueues it", async () => {
    const mockTask = {
      _id: "64f1a2b3c4d5e6f7a8b9c0d1",
      status: "FAILED",
      type: "pdf-resume",
      progress: 40,
      result: "Timeout error",
      save: jest.fn().mockResolvedValue({
        _id: "64f1a2b3c4d5e6f7a8b9c0d1",
        status: "PENDING",
      }),
    };
    Task.findById.mockResolvedValue(mockTask);
    taskQueue.add.mockResolvedValue({ id: "bullmq-retry-job" });

    const res = await request(app).post(`/tasks/${mockTask._id}/retry`);

    expect(res.statusCode).toBe(200);
    expect(mockTask.status).toBe("PENDING");
    expect(mockTask.progress).toBe(0);
    expect(taskQueue.add).toHaveBeenCalledWith(
      "process-task",
      expect.objectContaining({ taskId: mockTask._id, type: "pdf-resume" }),
      expect.any(Object)
    );
  });

  // 7. DLQ retry guard
  it("POST /tasks/:id/retry rejects tasks that are not in FAILED state", async () => {
    Task.findById.mockResolvedValue({
      _id: "64f1a2b3c4d5e6f7a8b9c0d1",
      status: "PROCESSING",
    });

    const res = await request(app).post("/tasks/64f1a2b3c4d5e6f7a8b9c0d1/retry");

    expect(res.statusCode).toBe(400);
    expect(res.body.error).toBe("Only FAILED tasks can be retried.");
  });
});
