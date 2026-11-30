const express = require("express");
const router = express.Router();
const path = require("path");
const fs = require("fs");
const mongoose = require("mongoose");
const Task = require("../models/Task");
const taskQueue = require("../config/queue");
const redisClient = require("../config/redis");
const { REPORTS_DIR } = require("../services/pdfGenerator");

const JOB_OPTIONS = {
  attempts: 3,
  backoff: { type: "exponential", delay: 5000 },
  removeOnComplete: { age: 3600, count: 100 },
  removeOnFail: { age: 86400 },
};

// --- SSE & Redis Pub/Sub ---
const subscriber = redisClient.duplicate();
let sseClients = [];

subscriber.subscribe("task_updates", (err) => {
  if (err) console.error("Redis Pub/Sub error:", err.message);
});

subscriber.on("message", (channel, message) => {
  if (channel !== "task_updates") return;
  sseClients = sseClients.filter((client) => {
    try {
      client.res.write(`data: ${message}\n\n`);
      return true;
    } catch {
      return false;
    }
  });
});

// GET /tasks/events/stream — Live SSE updates pushed via Redis Pub/Sub
router.get("/events/stream", (req, res) => {
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders?.();

  const clientId = Date.now().toString();
  sseClients.push({ id: clientId, res });
  res.write(`data: ${JSON.stringify({ type: "CONNECTED" })}\n\n`);

  const keepAlive = setInterval(() => res.write(": heartbeat\n\n"), 25000);
  req.on("close", () => {
    clearInterval(keepAlive);
    sseClients = sseClients.filter((c) => c.id !== clientId);
  });
});

// POST /tasks — Async ingestion with atomic 24-hour Redis idempotency (SET NX EX)
router.post("/", async (req, res) => {
  let redisKey = null;
  let lockAcquired = false;
  let taskSaved = false;
  const preGeneratedId = new mongoose.Types.ObjectId();

  try {
    const { type, payload } = req.body || {};
    const idempotencyKey = req.headers["idempotency-key"] || req.body?.idempotencyKey;

    if (idempotencyKey) {
      redisKey = `idempotency:${idempotencyKey}`;
      const acquired = await redisClient.set(
        redisKey,
        preGeneratedId.toString(),
        "EX",
        86400,
        "NX"
      );

      if (!acquired) {
        const cachedTaskId = await redisClient.get(redisKey);
        return res.status(200).json({
          message: "Task already submitted (idempotent replay)",
          taskId: cachedTaskId,
          isDuplicate: true,
        });
      }
      lockAcquired = true;
    }

    const newTask = new Task({
      _id: preGeneratedId,
      type: type || "generic",
      payload: payload || null,
    });
    const savedTask = await newTask.save();
    taskSaved = true;
    const taskId = savedTask?._id || preGeneratedId;

    await taskQueue.add(
      "process-task",
      {
        taskId,
        type: savedTask?.type || type || "generic",
        payload: payload || null,
      },
      JOB_OPTIONS
    );

    res.status(201).json({
      message: "Task submitted and added to queue successfully",
      taskId,
      isDuplicate: false,
    });
  } catch (error) {
    if (taskSaved) {
      await Task.findByIdAndDelete(preGeneratedId).catch(() => {});
    }
    if (lockAcquired && redisKey) {
      await redisClient.del(redisKey).catch(() => {});
    }
    console.error("Error creating task:", error);
    res.status(500).json({ error: "Server error while creating task" });
  }
});

// GET /tasks/failed — MongoDB Dead Letter Queue (DLQ) triage query
router.get("/failed", async (req, res) => {
  try {
    const failedTasks = await Task.find({ status: "FAILED" }).sort({ updatedAt: -1 });
    res.json({
      count: failedTasks.length,
      tasks: failedTasks.map((t) => ({
        taskId: t._id,
        progress: t.progress,
        errorResult: t.result,
        failedAt: t.updatedAt,
      })),
    });
  } catch (error) {
    console.error("Error fetching failed tasks:", error);
    res.status(500).json({ error: "Server error while fetching failed tasks" });
  }
});

// GET /tasks/:id — Fetch task status by ID
router.get("/:id", async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ error: "Invalid Task ID format" });
    }
    const task = await Task.findById(req.params.id);
    if (!task) {
      return res.status(404).json({ error: "Task not found" });
    }
    res.json({
      taskId: task._id,
      status: task.status,
      progress: task.progress,
      result: task.result,
    });
  } catch (error) {
    console.error("Error fetching task:", error);
    res.status(500).json({ error: "Server error while fetching task" });
  }
});

// GET /tasks/:id/download — Download generated PDF for completed task
router.get("/:id/download", async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ error: "Invalid Task ID format" });
    }
    const task = await Task.findById(req.params.id);
    if (!task) {
      return res.status(404).json({ error: "Task not found" });
    }
    if (task.status !== "COMPLETED") {
      return res.status(400).json({ error: "Task is not completed yet" });
    }

    const filePath = path.join(REPORTS_DIR, `Task_Report_${task._id}.pdf`);
    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ error: "Generated PDF file not found" });
    }

    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `attachment; filename="Task_Report_${task._id}.pdf"`);
    return res.sendFile(filePath);
  } catch (error) {
    console.error("Error downloading report:", error);
    res.status(500).json({ error: "Server error while downloading file" });
  }
});

// POST /tasks/:id/retry — Re-enqueue a FAILED DLQ task
router.post("/:id/retry", async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ error: "Invalid Task ID format" });
    }
    const task = await Task.findById(req.params.id);
    if (!task) {
      return res.status(404).json({ error: "Task not found" });
    }
    if (task.status !== "FAILED") {
      return res.status(400).json({ error: "Only FAILED tasks can be retried." });
    }

    task.status = "PENDING";
    task.result = null;
    task.progress = 0;
    if (task.type === "fail-demo") {
      task.type = "pdf-report";
    }
    const savedTask = await task.save();

    await taskQueue.add(
      "process-task",
      {
        taskId: savedTask._id,
        type: task.type,
        payload: task.payload,
      },
      JOB_OPTIONS
    );

    res.json({
      message: "Task successfully re-queued for processing",
      taskId: savedTask._id,
    });
  } catch (error) {
    console.error("Error retrying task:", error);
    res.status(500).json({ error: "Server error while retrying task" });
  }
});

module.exports = router;
