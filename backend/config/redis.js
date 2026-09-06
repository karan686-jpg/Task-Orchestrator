const Redis = require("ioredis");

const redisOptions = {
  maxRetriesPerRequest: null,
  tls: {
    rejectUnauthorized: false,
  },
};

// Cloud Redis (REDIS_URL) thakle shudhu TLS on hobe:
const connection = process.env.REDIS_URL
  ? new Redis(process.env.REDIS_URL, {
      maxRetriesPerRequest: null,
      tls: { rejectUnauthorized: false }, // Cloud-er jonno
    })
  : new Redis({
      host: process.env.REDIS_HOST || "127.0.0.1",
      port: process.env.REDIS_PORT
        ? parseInt(process.env.REDIS_PORT, 10)
        : 6379,
      password: process.env.REDIS_PASSWORD || undefined,
      maxRetriesPerRequest: null, // Local-er jonno TLS chara
    });

connection.on("connect", () => {
  console.log("⚡ Connected to Redis via ioredis!");
});

connection.on("error", (err) => {
  console.error("❌ Redis Connection Error:", err);
});

module.exports = connection;
