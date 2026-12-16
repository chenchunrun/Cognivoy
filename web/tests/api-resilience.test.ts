import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import path from "node:path";
import { apiFetch, setRuntimeAuthEnabled } from "../lib/api";
import { getSession } from "../lib/session-api";

test("session requests respect the runtime 401 redirect policy", async () => {
  const previousFetch = globalThis.fetch;
  const previousWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
  const redirects: string[] = [];
  const location = {
    pathname: "/home/lesson",
    replace: (path: string) => redirects.push(path),
    set href(path: string) { throw new Error(`Unexpected history entry: ${path}`); },
  };
  try {
    Object.defineProperty(globalThis, "window", { configurable: true, value: { location } });
    globalThis.fetch = async () => new Response(null, { status: 401 });
    setRuntimeAuthEnabled(false);
    await assert.rejects(getSession("lesson"), /Request failed: 401/);
    setRuntimeAuthEnabled(true);
    const login = await apiFetch("/api/v1/auth/login", { skipAuthRedirect: true });
    assert.equal(login.status, 401);
    assert.deepEqual(redirects, []);
    // A navigation deliberately leaves the original request pending.
    void getSession("lesson");
    await new Promise<void>((resolve) => setImmediate(resolve));
    assert.deepEqual(redirects, ["/login?next=%2Fhome%2Flesson"]);
  } finally {
    setRuntimeAuthEnabled(false);
    globalThis.fetch = previousFetch;
    if (previousWindow) Object.defineProperty(globalThis, "window", previousWindow);
    else Reflect.deleteProperty(globalThis, "window");
  }
});

test("API gateway non-JSON 5xx becomes a safe error without replaying POST", async () => {
  const previousFetch = globalThis.fetch;
  try {
    for (const status of [500, 502, 503, 504]) {
      let calls = 0;
      globalThis.fetch = (async () => {
        calls += 1;
        return new Response("<html>private backend URL and stack trace</html>", {
          status,
          headers: { "Content-Type": "text/html" },
        });
      }) as typeof fetch;
      const response = await apiFetch("/api/v1/plugins/tools/web_search/execute", {
        method: "POST",
        body: "{}",
      });
      const body = await response.json();
      assert.equal(response.status, status);
      assert.equal(response.headers.get("Content-Type"), "application/json");
      assert.equal(body.error, "backend_unavailable");
      assert.match(body.detail, /temporarily unavailable or timed out/);
      assert.doesNotMatch(JSON.stringify(body), /private|stack trace/);
      assert.equal(calls, 1);
    }
  } finally {
    globalThis.fetch = previousFetch;
  }
});

test("API errors retain backend JSON detail, trace ID and response identity", async () => {
  const previousFetch = globalThis.fetch;
  try {
    for (const contentType of ["application/json; charset=utf-8", "application/problem+json"]) {
      const original = new Response(JSON.stringify({ detail: "Safe error", trace_id: "123" }), {
        status: 500,
        headers: { "Content-Type": contentType },
      });
      globalThis.fetch = (async () => original) as typeof fetch;
      const response = await apiFetch("/api/test");
      assert.equal(response, original);
      assert.deepEqual(await response.json(), { detail: "Safe error", trace_id: "123" });
    }
  } finally {
    globalThis.fetch = previousFetch;
  }
});

test("API streaming success and cancellation retain native fetch semantics", async () => {
  const previousFetch = globalThis.fetch;
  try {
    const original = new Response("data: alive\n\n", {
      headers: { "Content-Type": "text/event-stream" },
    });
    globalThis.fetch = (async () => original) as typeof fetch;
    assert.equal(await apiFetch("/api/stream"), original);
    const abort = new DOMException("cancelled", "AbortError");
    globalThis.fetch = (async () => { throw abort; }) as typeof fetch;
    await assert.rejects(apiFetch("/api/stream"), (error) => error === abort);
  } finally {
    globalThis.fetch = previousFetch;
  }
});

test("Next rewrite ceiling covers maximum backend network and worker timeout", () => {
  const loadConfig = createRequire(path.join(process.cwd(), "next.config.js"));
  const config = loadConfig("./next.config.js");
  assert.equal(config.experimental.proxyTimeout, 660_000);
  assert.ok(config.experimental.proxyTimeout > (600 + 5) * 1000);
});
