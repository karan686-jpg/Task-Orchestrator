const express = require("express");
const router = express.Router();
const Task = require("../models/Task");
const taskQueue = require("../config/queue");
const redisClient = require("../config/redis");

// --- SSE (SERVER-SENT EVENTS) & REDIS PUB/SUB ---
const subscriber = redisClient.duplicate();
let sseClients = [];

// Subscribe to task updates broadcasted by background workers
subscriber.subscribe("task_updates", (err) => {
  if (err) {
    console.error("❌ Redis Pub/Sub Subscription Error:", err);
  } else {
    console.log("📡 Subscribed to 'task_updates' Redis Pub/Sub channel for live SSE.");
  }
});

subscriber.on("message", (channel, message) => {
  if (channel === "task_updates") {
    // Broadcast live event to all active SSE browser connections
    sseClients.forEach((client) => {
      try {
        client.res.write(`data: ${message}\n\n`);
      } catch (writeErr) {
        console.warn("Failed to write to SSE client, disconnecting:", writeErr.message);
      }
    });
  }
});

// @route   GET /tasks/events/stream
// @desc    Live Server-Sent Events stream for task progress & status updates
router.get("/events/stream", (req, res) => {
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no"); // Prevent Nginx/proxy buffering
  res.flushHeaders?.();

  const clientId = `${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
  sseClients.push({ id: clientId, res });

  // Initial handshake event
  res.write(`data: ${JSON.stringify({ type: "CONNECTED", clientId })}\n\n`);

  // Heartbeat ping every 25 seconds to keep connection alive through load balancers
  const keepAlive = setInterval(() => {
    res.write(": heartbeat\n\n");
  }, 25000);

  req.on("close", () => {
    clearInterval(keepAlive);
    sseClients = sseClients.filter((client) => client.id !== clientId);
  });
});

// @route   GET /tasks/metrics
// @desc    Retrieve real-time queue metrics and cluster statistics
router.get("/metrics", async (req, res) => {
  try {
    const counts = await taskQueue.getJobCounts(
      "waiting",
      "active",
      "completed",
      "failed",
      "delayed"
    );
    res.json({
      timestamp: new Date().toISOString(),
      queue: counts,
      activeSseConnections: sseClients.length,
    });
  } catch (error) {
    console.error("Error fetching queue metrics:", error);
    res.status(500).json({ error: "Could not fetch metrics" });
  }
});

// @route   POST /tasks
// @desc    Submit a new task (with Idempotency Key support)
router.post("/", async (req, res) => {
  try {
    const { type, payload } = req.body || {};
    const idempotencyKey =
      req.headers["idempotency-key"] || req.body?.idempotencyKey;

    // --- IDEMPOTENCY CHECK ---
    if (idempotencyKey) {
      try {
        const cachedTaskId = await redisClient.get(`idempotency:${idempotencyKey}`);
        if (cachedTaskId) {
          return res.status(200).json({
            message: "Task already submitted (idempotent replay)",
            taskId: cachedTaskId,
            isDuplicate: true,
          });
        }
      } catch (redisErr) {
        console.warn("Redis idempotency lookup failed, proceeding:", redisErr.message);
      }
    }

    const newTask = new Task({
      type: type || "generic",
      payload: payload || null,
    });
    const savedTask = await newTask.save();

    // Cache idempotency key for 24 hours
    if (idempotencyKey) {
      try {
        await redisClient.set(
          `idempotency:${idempotencyKey}`,
          savedTask._id.toString(),
          "EX",
          86400
        );
      } catch (redisErr) {
        console.warn("Could not cache idempotency key:", redisErr.message);
      }
    }

    await taskQueue.add(
      "process-task",
      {
        taskId: savedTask._id,
        type: newTask.type,
        payload: newTask.payload,
      },
      {
        attempts: 3,
        backoff: {
          type: "exponential",
          delay: 5000,
        },
        removeOnComplete: {
          age: 3600, // keep for 1 hour
          count: 100, // keep only the last 100 completed jobs
        },
        removeOnFail: {
          age: 86400, // keep failed jobs for 24 hours for debugging
        },
      },
    );

    res.status(201).json({
      message: "Task submitted and added to queue successfully",
      taskId: savedTask._id,
      isDuplicate: false,
    });
  } catch (error) {
    console.error("Error creating task:", error);
    res.status(500).json({ error: "Server error while creating task" });
  }
});
// @route   GET /tasks/failed
// @desc    Retrieve all tasks that exhausted their retries (Dead Letter Queue)
router.get("/failed", async (req, res) => {
  try {
    // Query MongoDB for all tasks matching the FAILED enum
    const failedTasks = await Task.find({ status: "FAILED" }).sort({
      updatedAt: -1,
    });

    res.json({
      count: failedTasks.length,
      tasks: failedTasks.map((task) => ({
        taskId: task._id,
        progress: task.progress,
        errorResult: task.result,
        failedAt: task.updatedAt,
      })),
    });
  } catch (error) {
    console.error("Error fetching failed tasks:", error);
    res.status(500).json({ error: "Server error while fetching failed tasks" });
  }
});

router.get("/:id", async (req, res) => {
  try {
    const taskId = req.params.id; // Extract the ID from the URL
    const task = await Task.findById(taskId);

    if (!task) {
      return res.status(404).json({ error: "Task not found" });
    }

    // Return the current status, progress, and result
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

// @route   GET /tasks/:id/download
// @desc    Download the generated PDF for completed resume tasks
router.get("/:id/download", async (req, res) => {
  try {
    const task = await Task.findById(req.params.id);
    if (!task) {
      return res.status(404).json({ error: "Task not found" });
    }
    if (task.status !== "COMPLETED") {
      return res.status(400).json({ error: "Task is not completed yet" });
    }

    const path = require("path");
    const fs = require("fs");
    const filePath = path.join(__dirname, "..", "generated_reports", `Task_Report_${task._id}.pdf`);

    if (fs.existsSync(filePath)) {
      res.setHeader("Content-Type", "application/pdf");
      res.setHeader("Content-Disposition", `attachment; filename="Task_Report_${task._id}.pdf"`);
      return res.sendFile(filePath);
    }

    if (task.result && task.result.startsWith("data:application/pdf;base64,")) {
      const base64Data = task.result.replace(/^data:application\/pdf;base64,/, "");
      const buffer = Buffer.from(base64Data, "base64");
      res.setHeader("Content-Type", "application/pdf");
      res.setHeader("Content-Disposition", 'attachment; filename="Task_Report.pdf"');
      return res.send(buffer);
    }

    return res.json({ result: task.result });
  } catch (error) {
    console.error("Error downloading task result:", error);
    res.status(500).json({ error: "Server error while downloading file" });
  }
});

// @route   POST /tasks/:id/retry
// @desc    Manually retry a failed task
router.post("/:id/retry", async (req, res) => {
  try {
    const taskId = req.params.id;
    const task = await Task.findById(taskId);

    if (!task) {
      return res.status(404).json({ error: "Task not found" });
    }

    if (task.status !== "FAILED") {
      return res
        .status(400)
        .json({ error: "Only FAILED tasks can be retried." });
    }

    // Reset the task in MongoDB back to PENDING and clear old results
    task.status = "PENDING";
    task.result = null;
    task.progress = 0;
    const savedTask = await task.save();

    // Re-add to the Redis queue using the exact same backoff logic
    await taskQueue.add(
      "process-task",
      { taskId: savedTask._id },
      {
        attempts: 3,
        backoff: {
          type: "exponential",
          delay: 5000,
        },
        removeOnComplete: {
          age: 3600,
          count: 100,
        },
        removeOnFail: {
          age: 86400,
        },
      },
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
