const request = require("supertest");
const express = require("express");

// 1. Tell Jest to replace our real Task model and Queue with fake ones
jest.mock("../models/Task");
jest.mock("../config/queue", () => ({
  add: jest.fn(),
}));

const taskRoutes = require("../routes/taskRoutes");
const Task = require("../models/Task");
const taskQueue = require("../config/queue");

// 2. Set up a mini Express app just for testing these routes
const app = express();
app.use(express.json());
app.use("/tasks", taskRoutes);

describe("Task Routes Unit Tests", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  // --- DAY 16: GET /tasks/:id ---
  describe("GET /tasks/:id", () => {
    it("should return 404 if the task is not found", async () => {
      // Make our fake database return 'null'
      Task.findById.mockResolvedValue(null);

      const response = await request(app).get(
        "/tasks/64f1a2b3c4d5e6f7a8b9c0d1",
      );

      expect(response.statusCode).toBe(404);
      expect(response.body.error).toBe("Task not found");
    });

    it("should return the task details if found", async () => {
      // Make our fake database return a fake task document
      const mockTask = {
        _id: "64f1a2b3c4d5e6f7a8b9c0d1",
        status: "PROCESSING",
        progress: 40,
        result: null,
      };
      Task.findById.mockResolvedValue(mockTask);

      const response = await request(app).get(`/tasks/${mockTask._id}`);

      expect(response.statusCode).toBe(200);
      expect(response.body.taskId).toBe(mockTask._id);
      expect(response.body.status).toBe("PROCESSING");
      expect(response.body.progress).toBe(40);
    });

    it("should return 500 if the database throws an error", async () => {
      // Force our fake database to simulate a crash or lost connection
      Task.findById.mockRejectedValue(new Error("Database connection lost"));

      const response = await request(app).get("/tasks/64f1a2b3c4d5e6f7a8b9c0d1");

      expect(response.statusCode).toBe(500);
      expect(response.body.error).toBe("Server error while fetching task");
    });
  });

  // --- DAY 17: POST /tasks ---
  describe("POST /tasks", () => {
    it("should create a new task, add it to the queue, and return 201", async () => {
      const mockTaskId = "99f1a2b3c4d5e6f7a8b9c0d9";

      // 1. Fake the MongoDB save() function
      Task.prototype.save = jest.fn().mockResolvedValue({ _id: mockTaskId });

      // 2. Fake the BullMQ add() function to resolve successfully
      taskQueue.add.mockResolvedValue({ id: "bullmq-job-1" });

      // 3. Fire the request!
      const response = await request(app).post("/tasks").send();

      // 4. Check our assertions
      expect(response.statusCode).toBe(201);
      expect(response.body.message).toBe(
        "Task submitted and added to queue successfully",
      );
      expect(response.body.taskId).toBe(mockTaskId);

      // 5. Verify the queue was called with the correct exact arguments
      expect(taskQueue.add).toHaveBeenCalledWith(
        "process-task",
        { taskId: mockTaskId },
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
    });
  });
});
