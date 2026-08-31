const { Queue } = require("bullmq");

const taskQueue = new Queue("taskQueue", {
  connection: {
    host: process.env.REDIS_HOST || "127.0.0.1",
    port: process.env.REDIS_PORT ? parseInt(process.env.REDIS_PORT, 10) : 6379,
    password: process.env.REDIS_PASSWORD || undefined,
  },
});

console.log("BullMQ Queue initialized and connected to Redis.");
module.exports = taskQueue;
