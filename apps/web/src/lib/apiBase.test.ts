import { describe, expect, it } from "vitest";
import { resolveApiBase } from "./apiBase";

describe("resolveApiBase", () => {
  it("uses the same-origin proxy on Vercel deployments", () => {
    expect(
      resolveApiBase({
        configured: "https://signbridge-ai-6l2l.onrender.com/api/v1",
        hostname: "signbridge-ai-silk.vercel.app",
      }),
    ).toBe("/api/v1");
    expect(
      resolveApiBase({ hostname: "signbridge-ai-git-feature.vercel.app" }),
    ).toBe("/api/v1");
  });

  it("uses the configured API base off Vercel", () => {
    expect(
      resolveApiBase({
        configured: "http://127.0.0.1:8000/api/v1/",
        hostname: "localhost",
      }),
    ).toBe("http://127.0.0.1:8000/api/v1");
  });

  it("falls back to the local FastAPI server when unset", () => {
    expect(resolveApiBase({ hostname: "localhost" })).toBe(
      "http://127.0.0.1:8000/api/v1",
    );
  });
});
