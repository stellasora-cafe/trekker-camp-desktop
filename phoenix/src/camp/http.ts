// SPDX-License-Identifier: Apache-2.0

import { assertActive, CampError } from "./errors";

const localHosts = new Set(["localhost", "127.0.0.1", "[::1]"]);

export function campOrigin(value: string): string {
  const url = URL.parse(value);
  if (!url || (url.protocol !== "https:" && !(url.protocol === "http:" && localHosts.has(url.hostname))) ||
      url.username || url.password || url.pathname !== "/" || url.search || url.hash) {
    throw new CampError("INVALID_ORIGIN");
  }
  return url.origin;
}

export function protocolHeaders(version: string, token?: string): Record<string, string> {
  const headers: Record<string, string> = {
    "X-Camp-Client": "desktop-v1",
    "X-Camp-Desktop-Version": version,
    "X-Camp-Host-Api": "2",
  };
  if (token) headers.Authorization = "Bearer " + token;
  return headers;
}

type ErrorBody = { error?: { code?: string; info?: { resetMs?: number } } };

function apiError(response: Response, body: ErrorBody | null): CampError {
  const { status } = response;
  if (status === 426) return new CampError("CLIENT_UPDATE_REQUIRED", status);
  if (status === 401) return new CampError("SESSION_REVOKED", status);
  if (status === 429) {
    const seconds = Number(response.headers.get("Retry-After")) || Number(body?.error?.info?.resetMs) / 1000;
    return new CampError("RATE_LIMIT_EXCEEDED", status, Number.isFinite(seconds) ? Math.max(1, Math.ceil(seconds)) : undefined);
  }
  if (status === 413) return new CampError("MAX_FILE_SIZE_EXCEEDED", status);
  const code = body?.error?.code;
  if (code && /^[A-Z0-9_]+$/.test(code)) return new CampError(code, status);
  return new CampError(status === 403 ? "ACCESS_DENIED" : "HTTP_ERROR", status);
}

export async function request<T>(
  send: typeof fetch,
  origin: string,
  endpoint: string,
  headers: Record<string, string>,
  data: object | undefined,
  signal: AbortSignal,
): Promise<T> {
  assertActive(signal);
  const manifest = endpoint === "manifest";
  const url = origin + (manifest ? "/_desktop/frontend/manifest.json" : "/api/client/" + endpoint);
  const multipart = data instanceof FormData;
  const timeout = new AbortController();
  const timer = setTimeout(() => timeout.abort(), multipart ? 120_000 : 15_000);
  try {
    const response = await send(url, {
      method: manifest ? "GET" : "POST",
      headers: manifest || multipart ? headers : { ...headers, "Content-Type": "application/json" },
      body: manifest ? undefined : multipart ? data : JSON.stringify(data ?? {}),
      signal: AbortSignal.any([signal, timeout.signal]),
      redirect: "manual",
      credentials: "omit",
      cache: "no-store",
    });
    assertActive(signal);
    if (response.status >= 300 && response.status < 400) {
      const location = URL.parse(response.headers.get("Location") ?? "", origin);
      if (location?.origin === origin && location.pathname === "/__camp-maintenance/v1.html") {
        throw new CampError("MAINTENANCE", response.status);
      }
      throw new CampError("REDIRECT", response.status);
    }
    if (response.redirected || (response.url && new URL(response.url).origin !== origin)) {
      throw new CampError("REDIRECT", response.status);
    }
    if (response.status === 204) return undefined as T;
    const body: unknown = await response.json().catch(() => null);
    assertActive(signal);
    if (timeout.signal.aborted) throw new CampError("TIMEOUT");
    if (!response.ok) throw apiError(response, body as ErrorBody | null);
    if (typeof body !== "object" || body == null) throw new CampError("BAD_RESPONSE", response.status);
    return body as T;
  } catch (error) {
    assertActive(signal);
    if (error instanceof CampError) throw error;
    throw new CampError(timeout.signal.aborted ? "TIMEOUT" : "NETWORK");
  } finally {
    clearTimeout(timer);
  }
}
