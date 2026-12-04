const path = require("path");
require("dotenv").config({ path: path.join(__dirname, ".env") });
const express = require("express");
const cors = require("cors");
const mongoose = require("mongoose");
const connectDB = require("./config/db");
const redisClient = require("./config/redis");
const taskRoutes = require("./routes/taskRoutes");

const app = express();

connectDB();

app.use(cors());
app.use(express.json());
app.get("/healthz", (_req, res) => {
  const ready = mongoose.connection.readyState === 1 && redisClient.status === "ready";
  res.status(ready ? 200 : 503).json({ status: ready ? "ready" : "unavailable" });
});
app.use("/tasks", taskRoutes);

const PORT = process.env.PORT || 5000;
const server = app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});

const gracefulShutdown = async (signal) => {
  console.log(`${signal} received. Shutting down API server...`);
  server.close(async () => {
    await redisClient.quit();
    await mongoose.disconnect();
    process.exit(0);
  });
};

process.on("SIGINT", () => gracefulShutdown("SIGINT"));
process.on("SIGTERM", () => gracefulShutdown("SIGTERM"));

module.exports = app;
