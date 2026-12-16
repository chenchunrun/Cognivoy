/* Browser contracts for knowledge base Office document previews. */
const { chromium } = require("@playwright/test");
const ExcelJS = require("exceljs");

const BASE = process.env.BASE_URL || "http://127.0.0.1:3783";
const launchOptions = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH
  ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH }
  : {};
function assert(condition, message) { if (!condition) throw new Error(message); }

(async () => {
  const browser = await chromium.launch(launchOptions);
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => { if (message.type() === "error") errors.push(message.text()); });
  await page.addInitScript(() => {
    localStorage.setItem("language", "en");
    localStorage.setItem("cognivoy.language", "en");
  });
  await page.route("**/api/v1/knowledge/list*", (route) => route.fulfill({
    contentType: "application/json",
    body: JSON.stringify([{ name: "Presentation KB", status: "ready", is_default: true, metadata: { provider: "llamaindex" } }]),
  }));
  await page.route("**/api/v1/knowledge/rag-providers", (route) => route.fulfill({
    contentType: "application/json", body: JSON.stringify({ providers: [{ id: "llamaindex", name: "LlamaIndex", configured: true }] }),
  }));
  await page.route("**/api/v1/knowledge/supported-file-types", (route) => route.fulfill({
    contentType: "application/json", body: JSON.stringify({ extensions: [".pptx", ".xlsx"], accept: ".pptx,.xlsx", max_file_size_bytes: 10485760 }),
  }));
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("Reviews");
  sheet.addRow(["课程", "Score"]);
  sheet.addRow(["Review", 42]);
  const xlsx = await workbook.xlsx.writeBuffer();
  const xlsxType = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
  await page.route("**/api/v1/knowledge/Presentation%20KB/files", (route) => route.fulfill({
    contentType: "application/json", body: JSON.stringify({ files: [
      { name: "architecture.pptx", type: "file", size: 4096, mime_type: "application/vnd.openxmlformats-officedocument.presentationml.presentation" },
      { name: "review.xlsx", type: "file", size: xlsx.length, mime_type: xlsxType },
    ] }),
  }));
  await page.route("**/api/v1/knowledge/Presentation%20KB/files/review.xlsx", (route) => route.fulfill({
    contentType: xlsxType, body: xlsx,
  }));
  await page.route("**/api/v1/knowledge/Presentation%20KB/file-preview-slides/architecture.pptx", (route) => route.fulfill({
    contentType: "application/json",
    body: JSON.stringify({ filename: "architecture.pptx", width: 1600, height: 900, slide_count: 2, slides: [
      { number: 1, shapes: [{ kind: "text", text: "System architecture", x: 0.1, y: 0.1, width: 0.8, height: 0.2 }] },
      { number: 2, shapes: [{ kind: "text", text: "Delivery roadmap", x: 0.2, y: 0.3, width: 0.6, height: 0.2 }] },
    ] }),
  }));
  await page.route("**/api/v1/knowledge/Presentation%20KB/file-preview-text/architecture.pptx", (route) => route.fulfill({
    contentType: "text/plain", body: "--- Slide 1 ---\nSystem architecture\n--- Slide 2 ---\nDelivery roadmap",
  }));
  try {
    await page.goto(`${BASE}/knowledge?kb=Presentation%20KB`, { waitUntil: "domcontentloaded" });
    await page.getByRole("button", { name: "architecture.pptx" }).click();
    const preview = page.getByTestId("pptx-slide-preview");
    await preview.waitFor();
    assert(await preview.getByTestId("pptx-slide").count() === 2, "slide count was not preserved");
    await preview.getByText("System architecture", { exact: true }).waitFor();
    await preview.getByText("Delivery roadmap", { exact: true }).waitFor();
    await preview.getByText("Model-readable slide text").click();
    await preview.getByText("--- Slide 1 ---", { exact: false }).waitFor();
    assert(errors.length === 0, `browser errors: ${errors.join(" | ")}`);
    console.log("PASS PPTX preview: KB file → geometry-preserving slides → model-readable text");
    await page.keyboard.press("Escape");
    await preview.waitFor({ state: "detached" });
    await page.getByRole("button", { name: "review.xlsx" }).click();
    const drawer = page.getByRole("dialog", { name: /review\.xlsx/ });
    await drawer.getByRole("heading", { name: "Reviews" }).waitFor();
    await drawer.getByRole("cell", { name: "课程", exact: true }).waitFor();
    await drawer.getByRole("cell", { name: "42", exact: true }).waitFor();
    assert(errors.length === 0, `browser errors: ${errors.join(" | ")}`);
    console.log("PASS XLSX preview: KB file → worksheet name, Unicode text and numeric cells");
  } finally {
    await page.close(); await browser.close();
  }
})().catch((error) => { console.error(error); process.exitCode = 1; });
