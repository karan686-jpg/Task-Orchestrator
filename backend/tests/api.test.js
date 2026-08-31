const request = require("supertest");
const express = require("express");

// We create a mini-instance of Express just for testing the route logic
const app = express();
app.get("/ping", (req, res) => res.send("Pong!"));

describe("API Health Check", () => {
  it("should return Pong! when hitting the /ping endpoint", async () => {
    const response = await request(app).get("/ping");

    // Assertions: What do we expect the server to do?
    expect(response.statusCode).toBe(200);
    expect(response.text).toBe("Pong!");
  });
});
