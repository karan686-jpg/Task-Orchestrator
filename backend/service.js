const path = require("node:path");
const { spawn } = require("node:child_process");

const processes = new Set();
let stopping = false;

function stop(exitCode) {
  if (stopping) return;
  stopping = true;
  process.exitCode = exitCode;

  for (const child of processes) child.kill("SIGTERM");

  const deadline = setTimeout(() => {
    for (const child of processes) child.kill("SIGKILL");
  }, 10000);
  deadline.unref();
}

process.once("SIGINT", () => stop(0));
process.once("SIGTERM", () => stop(0));

for (const entry of ["server.js", "worker.js"]) {
  const child = spawn(process.execPath, [path.join(__dirname, entry)], {
    stdio: "inherit",
  });
  processes.add(child);
  child.on("error", (error) => console.error(`Unable to run ${entry}:`, error.message));
  child.once("close", (code, signal) => {
    processes.delete(child);
    if (stopping) return;
    console.error(`${entry} stopped unexpectedly (${signal || code}); stopping the service.`);
    stop(1);
  });
}
