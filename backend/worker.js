const path = require("path");
require("dotenv").config({ path: path.join(__dirname, ".env") });

const { Worker } = require("bullmq");
const mongoose = require("mongoose");
const connectDB = require("./config/db");
const Task = require("./models/Task");
const connection = require("./config/redis");

const { generateTaskReportPDF } = require("./services/pdfGenerator");

// Dedicated Redis connection for publishing events
const publisher = connection.duplicate();

async function broadcastUpdate(eventPayload) {
  try {
    await publisher.publish("task_updates", JSON.stringify(eventPayload));
  } catch (err) {
    console.warn("⚠️ Failed to broadcast event via Redis Pub/Sub:", err.message);
  }
}

async function startWorker() {
  console.log("⏳ Connecting Worker to MongoDB Atlas...");
  await connectDB();

  console.log("🧑‍🍳 Chef (Worker Node) is connected to database and waiting for tickets...");

  const worker = new Worker(
    "taskQueue",
    async (job) => {
      console.log(`\n🔔 Processing Job ID: ${job.id}`);
      const { taskId, workloadType } = job.data;

      // Mark task as PROCESSING in MongoDB
      await Task.findByIdAndUpdate(taskId, {
        status: "PROCESSING",
        progress: 0,
      });

      await broadcastUpdate({
        taskId,
        status: "PROCESSING",
        progress: 0,
      });

      console.log(`Task ${taskId} is now PROCESSING...`);

      // 5-Stage Workload Execution Pipeline
      for (let step = 1; step <= 5; step++) {
        await new Promise((resolve) => setTimeout(resolve, 1500));

        const progress = step * 20;
        await job.updateProgress(progress);

        await Task.findByIdAndUpdate(taskId, {
          progress,
        });

        // Broadcast real-time SSE progress to frontend
        await broadcastUpdate({
          taskId,
          status: "PROCESSING",
          progress,
        });

        console.log(`Task ${taskId} progress: ${progress}%`);
      }

      // Generate Real Publication-Grade PDF Report
      console.log(`📄 Compiling real PDF document for Task ${taskId}...`);
      const pdfPath = await generateTaskReportPDF({
        taskId,
        workloadType: workloadType || "High-Res PDF Document",
        jobId: job.id,
      });
      console.log(`✨ PDF generated successfully at: ${pdfPath}`);

      // Mark task as COMPLETED upon finishing all stages
      const resultMessage = `Task executed successfully. Generated document: Task_Report_${taskId}.pdf`;
      await Task.findByIdAndUpdate(taskId, {
        status: "COMPLETED",
        progress: 100,
        result: resultMessage,
      });

      // Broadcast completion event
      await broadcastUpdate({
        taskId,
        status: "COMPLETED",
        progress: 100,
        result: resultMessage,
      });

      console.log(`✅ Task ${taskId} is now COMPLETED.`);
    },
    {
      connection,
      concurrency: 2, // Process up to 2 tasks concurrently per worker
    }
  );

  // Job failed callback
  worker.on("failed", async (job, err) => {
    console.log(
      `⚠️ Job ${job.id} failed attempt ${job.attemptsMade} with error: ${err.message}`
    );

    if (job.attemptsMade >= job.opts.attempts) {
      console.log(`❌ Job ${job.id} has exhausted all retries. Moving to DLQ.`);
      try {
        await Task.findByIdAndUpdate(job.data.taskId, {
          status: "FAILED",
          result: `Fatal Error: ${err.message}`,
        });

        await broadcastUpdate({
          taskId: job.data.taskId,
          status: "FAILED",
          progress: job.progress || 0,
          result: `Fatal Error: ${err.message}`,
        });
      } catch (dbError) {
        console.error("Failed to update database:", dbError);
      }
    }
  });

  // Worker error handling
  worker.on("error", (err) => {
    console.error("❌ Worker Connection Error:", err);
  });

  // --- GRACEFUL SHUTDOWN (SIGINT / SIGTERM) ---
  const gracefulShutdown = async (signal) => {
    console.log(`\n🛑 ${signal} received. Commencing graceful shutdown of Worker Node...`);
    try {
      // 1. Stop taking new jobs and wait for active jobs to finish
      await worker.close();
      console.log("🔒 BullMQ Worker closed cleanly.");

      // 2. Close Redis connections
      await publisher.quit();
      await connection.quit();
      console.log("🔌 Redis connections drained and closed.");

      // 3. Disconnect MongoDB
      await mongoose.disconnect();
      console.log("💾 MongoDB Atlas disconnected.");

      console.log("✅ Worker process terminated safely without data loss.");
      process.exit(0);
    } catch (shutdownErr) {
      console.error("❌ Error during graceful worker shutdown:", shutdownErr);
      process.exit(1);
    }
  };

  process.on("SIGINT", () => gracefulShutdown("SIGINT"));
  process.on("SIGTERM", () => gracefulShutdown("SIGTERM"));
}

startWorker().catch((err) => {
  console.error("Fatal Worker Initialization Error:", err);
  process.exit(1);
});
