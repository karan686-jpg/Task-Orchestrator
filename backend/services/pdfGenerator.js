const PDFDocument = require("pdfkit");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const REPORTS_DIR = path.join(__dirname, "..", "generated_reports");
fs.mkdirSync(REPORTS_DIR, { recursive: true });

function generateTaskReportPDF({ taskId, workloadType = "pdf-report", jobId = "N/A" }) {
  return new Promise((resolve, reject) => {
    const filePath = path.join(REPORTS_DIR, `Task_Report_${taskId}.pdf`);
    const doc = new PDFDocument({ size: "A4", margin: 50 });
    const stream = fs.createWriteStream(filePath);

    doc.pipe(stream);

    const checksum = crypto
      .createHash("sha256")
      .update(`${taskId}:${jobId}:${Date.now()}`)
      .digest("hex");

    doc.fontSize(20).text("Task Orchestrator — Execution Report");
    doc.moveDown();
    doc.fontSize(12);
    doc.text(`Task ID: ${taskId}`);
    doc.text(`BullMQ Job ID: ${jobId}`);
    doc.text(`Workload Type: ${workloadType}`);
    doc.text(`Completed At: ${new Date().toUTCString()}`);
    doc.moveDown();
    doc.text(`SHA-256 Verification Seal: ${checksum}`);

    doc.end();

    doc.on("error", reject);
    stream.on("finish", () => resolve(filePath));
    stream.on("error", reject);
  });
}

module.exports = { generateTaskReportPDF, REPORTS_DIR };
