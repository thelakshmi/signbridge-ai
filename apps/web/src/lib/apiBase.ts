/**
 * Resolve the backend API base URL.
 *
 * On Vercel deployments (`*.vercel.app`) we use a same-origin `/api/v1` path
 * that `vercel.json` rewrites to the Render API. The browser never talks to
 * Render directly, so CORS cannot break the app even if Render's CORS config
 * is stale — and the Render API can still be redeployed independently.
 *
 * Everywhere else we use the configured `VITE_API_BASE` (local dev default:
 * the FastAPI dev server on 127.0.0.1:8000).
 */
export function resolveApiBase(options: {
  configured?: string;
  hostname?: string;
}): string {
  const configured = options.configured?.trim().replace(/\/$/, "");
  const hostname = options.hostname ?? "";
  if (/\.vercel\.app$/i.test(hostname)) {
    return "/api/v1";
  }
  return configured || "http://127.0.0.1:8000/api/v1";
}
