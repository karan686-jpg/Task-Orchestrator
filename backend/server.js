const path = require("path");
require("dotenv").config({ path: path.join(__dirname, ".env") });
const express = require("express");
const connectDB = require("./config/db");
const taskRoutes = require("./routes/taskRoutes");
const helmet = require("helmet");
const cors = require("cors");

// Bull-Board Imports
const { createBullBoard } = require("@bull-board/api");
const { BullMQAdapter } = require("@bull-board/api/bullMQAdapter");
const { ExpressAdapter } = require("@bull-board/express");
const taskQueue = require("./config/queue");

const app = express();

// Connect to the database
connectDB();

// --- SECURITY MIDDLEWARE ---
// Helmet sets essential HTTP security headers
app.use(helmet());

// CORS restricts unauthorized cross-origin requests
const allowedOrigins = [
  "http://localhost:5173",
  "http://localhost:3000",
  "http://localhost:5000",
  process.env.FRONTEND_URL,
].filter(Boolean);

app.use(
  cors({
    origin: (origin, callback) => {
      // Allow requests with no origin (like mobile apps, curl, Postman) or whitelisted origins
      if (!origin || allowedOrigins.includes(origin)) {
        return callback(null, true);
      }
      return callback(new Error("CORS policy violation: Origin not allowed"));
    },
    methods: ["GET", "POST", "OPTIONS"],
    credentials: true,
  })
);

// --- STANDARD MIDDLEWARE ---
// This allows Express to read JSON data sent in the request body
app.use(express.json());

// --- STRUCTURED REQUEST LATENCY LOGGER ---
app.use((req, res, next) => {
  const start = Date.now();
  res.on("finish", () => {
    // Ignore SSE stream and ping spam from filling logs
    if (req.path !== "/events/stream" && req.path !== "/ping") {
      const duration = Date.now() - start;
      const logLevel = res.statusCode >= 500 ? "error" : res.statusCode >= 400 ? "warn" : "info";
      console.log(
        JSON.stringify({
          timestamp: new Date().toISOString(),
          level: logLevel,
          method: req.method,
          path: req.originalUrl,
          statusCode: res.statusCode,
          latencyMs: duration,
          ip: req.ip,
        })
      );
    }
  });
  next();
});

const rateLimit = require("express-rate-limit");

// Define the rate limit rules (automatically bypassed during stress/benchmark tests and SSE stream)
const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 100, // Limit each IP to 100 requests per window
  skip: (req) =>
    process.env.BENCHMARK === "true" || req.path.includes("/events/stream"),
  message: { error: "Too many requests created from this IP, please try again after 15 minutes" },
  standardHeaders: true, 
  legacyHeaders: false, 
});

// Apply the rate limiting middleware ONLY to our task routes
app.use("/tasks", apiLimiter);

// --- BULL-BOARD SETUP ---
const basicAuth = require("express-basic-auth");

// Define the authentication rules
const dashboardAuth = basicAuth({
  users: { admin: "supersecretpassword123" }, // Replace with a strong password!
  challenge: true, // Forces the browser to show a native login pop-up
  unauthorizedResponse: "Unauthorized access to the Task Orchestrator dashboard.",
});

const serverAdapter = new ExpressAdapter();
serverAdapter.setBasePath("/admin/queues");

createBullBoard({
  queues: [new BullMQAdapter(taskQueue)],
  serverAdapter: serverAdapter,
});

// Apply the auth middleware ONLY to the dashboard route
app.use("/admin/queues", dashboardAuth, serverAdapter.getRouter());

// --- ROUTES ---
app.get("/ping", (req, res) => res.send("Pong!"));

// Tell Express to use our taskRoutes for any URL that starts with /tasks
app.use("/tasks", taskRoutes);

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
  console.log(`Bull-Board UI available at http://localhost:${PORT}/admin/queues`);
});

