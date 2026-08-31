require("dotenv").config();
const { Worker } = require("bullmq");
const connectDB = require("./config/db");
const Task = require("./models/Task");

// Connect to MongoDB first
connectDB();

console.log("🧑‍🍳 Chef (Worker Node) is clocking in and waiting for tickets...");

// Create worker with job processor
const worker = new Worker(
  "taskQueue",
  async (job) => {
    console.log(`\n🔔 Processing Job ID: ${job.id}`);
    const { taskId } = job.data;

    // Simulate a random failure 50% of the time!
    if (Math.random() > 0.5) {
      throw new Error("Random network failure simulated!");
    }

        // Step 1: Update status to PROCESSING
    await Task.findByIdAndUpdate(taskId, { status: "PROCESSING" });
    console.log(`Task ${taskId} is now PROCESSING...`);

    // Step 2: Simulate a 5-step process (total 10 seconds)
    for (let step = 1; step <= 5; step++) {
      // 2 second wait korbe
      await new Promise((resolve) => setTimeout(resolve, 2000));
      const currentProgress = step * 20; // 20%, 40%, 60%, 80%, 100%

      // BullMQ ebong MongoDB dutotei progress update hochhe
      await job.updateProgress(currentProgress);
      await Task.findByIdAndUpdate(taskId, { progress: currentProgress });

      console.log(`Task ${taskId} is ${currentProgress}% complete.`);
    }

    // Step 3: Mark as completed
    await Task.findByIdAndUpdate(taskId, {
      status: "COMPLETED",
      result: "Work finished successfully.",
    });
    console.log(`✅ Task ${taskId} is now COMPLETED.`);
  },
  {
    connection: {
      host: process.env.REDIS_HOST || "127.0.0.1",
      port: process.env.REDIS_PORT ? parseInt(process.env.REDIS_PORT, 10) : 6379,
      password: process.env.REDIS_PASSWORD || undefined,
    },
  },
);

// Listen for a job failing
worker.on("failed", async (job, err) => {
  console.log(`⚠️ Job ${job.id} failed attempt ${job.attemptsMade} with error: ${err.message}`);

  // Check if this was the final attempt allowed by our route configuration
  if (job.attemptsMade >= job.opts.attempts) {
    console.log(`❌ Job ${job.id} has exhausted all retries. Moving to Dead Letter status.`);

    try {
      // Update the MongoDB document to reflect the permanent failure
      await Task.findByIdAndUpdate(job.data.taskId, {
        status: "FAILED",
        result: `Fatal Error: ${err.message}`,
      });
    } catch (dbError) {
      console.error("Failed to update database with FAILED status:", dbError);
    }
  }
});

// Listen for global/fatal worker errors
worker.on("error", (err) => {
  console.error("❌ Worker encountered a fatal error:", err);
});

