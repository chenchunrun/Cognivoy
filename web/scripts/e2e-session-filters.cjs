/* E2E contract: chat-history controls must send search, capability, and
 * relative-time filters to the REST API before rendering matching results. */
const { chromium } = require("@playwright/test");

const BASE = process.env.BASE_URL || "http://127.0.0.1:3783";
const launchOptions = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH
  ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH }
  : {};

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

(async () => {
  const browser = await chromium.launch(launchOptions);
  try {
    const context = await browser.newContext();
    const page = await context.newPage();
    const sessionRequests = [];
    const browserErrors = [];

    page.on("pageerror", (error) => browserErrors.push(error.message));
    page.on("console", (message) => {
      if (message.type() === "error") browserErrors.push(message.text());
    });

    let releaseOlder;
    const olderGate = new Promise((resolve) => { releaseOlder = resolve; });
    await page.route("**/api/v1/sessions?**", async (route) => {
      const url = new URL(route.request().url());
      sessionRequests.push(url);
      const query = url.searchParams.get("q");
      if (query === "older") await olderGate;
      if (query === "archive") {
        const offset = Number(url.searchParams.get("offset"));
        const limit = Number(url.searchParams.get("limit"));
        const count = Math.min(limit, 205 - offset);
        const sessions = Array.from({ length: count }, (_, i) => ({
          session_id: `archive-${offset + i}`, title: `Archive lesson ${offset + i + 1}`,
          updated_at: 1, message_count: 1,
        }));
        return route.fulfill({ json: { sessions } });
      }
      const filtered =
        url.searchParams.get("q") === "algebra" &&
        url.searchParams.get("capability") === "deep_solve" &&
        Boolean(url.searchParams.get("updated_from"));
      return route.fulfill({
        contentType: "application/json",
        body: JSON.stringify({
          sessions: [
            {
              id: filtered ? "filtered" : "initial",
              session_id: filtered ? "filtered" : "initial",
              title: filtered ? "Filtered algebra lesson" : query || "Initial lesson",
              created_at: 1,
              updated_at: Math.floor(Date.now() / 1000),
              message_count: 2,
              last_message: "A session result",
              preferences: { capability: filtered ? "deep_solve" : "chat" },
            },
          ],
        }),
      });
    });
    await page.route("**/api/v1/dashboard/recent**", (route) =>
      route.fulfill({ contentType: "application/json", body: JSON.stringify({ items: [] }) }),
    );

    await page.goto(`${BASE}/space/chat-history`, { waitUntil: "domcontentloaded" });
    const main = page.getByRole("main");
    await main.getByText("Initial lesson", { exact: true }).waitFor();

    await page.getByLabel("Search chat history").fill("algebra");
    await page.getByLabel("Filter by capability").selectOption("deep_solve");
    const beforeTimeSelection = Math.floor(Date.now() / 1000);
    await page.getByLabel("Filter by time").selectOption("7");
    await main.getByText("Filtered algebra lesson", { exact: true }).waitFor();

    const filteredRequest = [...sessionRequests].reverse().find((url) =>
      url.searchParams.get("q") === "algebra" &&
      url.searchParams.get("capability") === "deep_solve" &&
      url.searchParams.has("updated_from"),
    );
    assert(filteredRequest, "combined session filter request was not sent");
    const limit = Number(filteredRequest.searchParams.get("limit"));
    assert(limit > 1 && limit <= 200, "invalid page size");
    assert(filteredRequest.searchParams.get("offset") === "0", "filter request lost offset");
    const updatedFrom = Number(filteredRequest.searchParams.get("updated_from"));
    const sevenDays = 7 * 24 * 60 * 60;
    assert(
      updatedFrom >= beforeTimeSelection - sevenDays - 2 &&
        updatedFrom <= Math.floor(Date.now() / 1000) - sevenDays + 2,
      `unexpected relative time boundary: ${updatedFrom}`,
    );
    const search = page.getByLabel("Search chat history");
    const olderRequest = page.waitForRequest((req) => new URL(req.url()).searchParams.get("q") === "older");
    await search.fill("older");
    await olderRequest;
    await search.fill("newest");
    await main.getByText("newest", { exact: true }).waitFor();
    const olderResponse = page.waitForResponse((res) => new URL(res.url()).searchParams.get("q") === "older");
    releaseOlder();
    await (await olderResponse).finished();
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    assert(await main.getByText("newest", { exact: true }).isVisible(), "stale response replaced the latest search");

    await search.fill("archive");
    const more = main.getByRole("button", { name: "Load more" });
    for (let end = limit - 1; end < 205; end += limit - 1) {
      await main.getByText(`Archive lesson ${end}`, { exact: true }).waitFor();
      await more.click();
    }
    await main.getByText("Archive lesson 205", { exact: true }).waitFor();
    assert(await main.locator('a[href*="/home/archive-"]').count() === 205, "missing or duplicate sessions across pages");
    assert(await more.count() === 0, "extra page offered at end of history");
    const archiveRequests = sessionRequests.filter((url) => url.searchParams.get("q") === "archive");
    assert(archiveRequests.every((url) => url.searchParams.get("capability") === "deep_solve" &&
      url.searchParams.get("updated_from") === archiveRequests[0].searchParams.get("updated_from")), "filters changed between pages");
    assert(browserErrors.length === 0, `browser errors: ${browserErrors.slice(0, 3).join("; ")}`);

    console.log("PASS session filters: search + capability + relative time → REST query");
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error("FAIL session filters:", error);
  process.exit(1);
});
