const path = require("path");
require("dotenv").config({ path: path.join(__dirname, ".env") });

const { Worker } = require("bullmq");
const mongoose = require("mongoose");
const connectDB = require("./config/db");
const connection = require("./config/redis");
const Task = require("./models/Task");
const { generateTaskReportPDF } = require("./services/pdfGenerator");

const publisher = connection.duplicate();

async function publishUpdate(payload) {
  try {
    await publisher.publish("task_updates", JSON.stringify(payload));
  } catch (err) {
    console.warn("Redis Pub/Sub publish failed:", err.message);
  }
}

async function startWorker() {
  await connectDB();
  console.log("BullMQ Worker listening on taskQueue...");

  const worker = new Worker(
    "taskQueue",
    async (job) => {
      const { taskId, type } = job.data;

      await Task.findByIdAndUpdate(taskId, { status: "PROCESSING", progress: 0 });
      await publishUpdate({ taskId, status: "PROCESSING", progress: 0 });

      for (let step = 1; step <= 5; step++) {
        await new Promise((resolve) => setTimeout(resolve, 1000));
        const progress = step * 20;

        if (type === "fail-demo" && progress === 40) {
          throw new Error("Simulated worker failure for DLQ triage");
        }

        await job.updateProgress(progress);
        await Task.findByIdAndUpdate(taskId, { progress });
        await publishUpdate({ taskId, status: "PROCESSING", progress });
      }

      await generateTaskReportPDF({ taskId, workloadType: type, jobId: job.id });

      const result = `PDF generated: Task_Report_${taskId}.pdf`;
      await Task.findByIdAndUpdate(taskId, { status: "COMPLETED", progress: 100, result });
      await publishUpdate({ taskId, status: "COMPLETED", progress: 100, result });
    },
    { connection, concurrency: 2 }
  );

  // Automated MongoDB DLQ triage after exhausting all 3 retries
  worker.on("failed", async (job, err) => {
    if (!job) return;
    console.warn(`Job ${job.id} failed (attempt ${job.attemptsMade}): ${err.message}`);

    if (job.attemptsMade >= (job.opts?.attempts || 3)) {
      const result = `Fatal Error: ${err.message}`;
      await Task.findByIdAndUpdate(job.data.taskId, { status: "FAILED", result });
      await publishUpdate({
        taskId: job.data.taskId,
        status: "FAILED",
        progress: job.progress || 0,
        result,
      });
    }
  });

  worker.on("error", (err) => console.error("Worker error:", err.message));

  const gracefulShutdown = async (signal) => {
    console.log(`${signal} received. Shutting down worker gracefully...`);
    try {
      await worker.close();
      await publisher.quit();
      await connection.quit();
      await mongoose.disconnect();
      process.exit(0);
    } catch (err) {
      console.error("Worker shutdown error:", err);
      process.exit(1);
    }
  };

  process.on("SIGINT", () => gracefulShutdown("SIGINT"));
  process.on("SIGTERM", () => gracefulShutdown("SIGTERM"));
}

startWorker().catch((err) => {
  console.error("Worker startup failed:", err);
  process.exit(1);
});
