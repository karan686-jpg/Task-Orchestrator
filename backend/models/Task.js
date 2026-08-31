const mongoose = require("mongoose");

const taskSchema = new mongoose.Schema(
  {
    status: {
      type: String,
      enum: ["PENDING", "PROCESSING", "COMPLETED", "FAILED"], // Only these exact words are allowed!
      default: "PENDING",
    },
    progress: {
      type: Number,
      default: 0,
    },
    result: {
      type: String,
      default: null,
    },
  },
  {
    timestamps: true, // Automatically adds 'createdAt' and 'updatedAt' fields
  },
);

const Task = mongoose.model("Task", taskSchema);

module.exports = Task;
