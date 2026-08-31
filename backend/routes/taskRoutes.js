const express = require("express");
const router = express.Router();
const Task = require("../models/Task");
const taskQueue = require("../config/queue"); // 1. Import your new queue

// @route   POST /tasks
// @desc    Submit a new task
router.post("/", async (req, res) => {
  try {
    const newTask = new Task();
    const savedTask = await newTask.save();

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
