"use client";

import { useCallback, useEffect, useState } from "react";

export interface ApiErrorShape {
  code: string;
  message: string;
}

export class ApiError extends Error {
  code: string;
  status: number;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}

export interface ApiResult<T> {
  ok: boolean;
  data: T | null;
  error: ApiErrorShape | null;
}

/** Thin JSON fetch wrapper. Throws ApiError with the server's message on failure. */
export async function api<T = unknown>(
  path: string,
  init?: { method?: string; body?: unknown; signal?: AbortSignal }
): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      method: init?.method || "GET",
      credentials: "same-origin",
      cache: "no-store",
      signal: init?.signal,
      headers:
        init?.body !== undefined
          ? { "Content-Type": "application/json", Accept: "application/json" }
          : { Accept: "application/json" },
      body: init?.body !== undefined ? JSON.stringify(init.body) : undefined,
    });
  } catch (e) {
    if ((e as Error)?.name === "AbortError") throw e;
    throw new ApiError(0, "NETWORK", "We couldn't reach the server. Check your connection and try again.");
  }
  const text = await res.text();
  let parsed: any = null;
  if (text) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = null;
    }
  }
  if (!res.ok) {
    const err = parsed?.error;
    throw new ApiError(
      res.status,
      typeof err?.code === "string" ? err.code : "HTTP_" + res.status,
      typeof err?.message === "string" ? err.message : "Something went wrong. Please try again."
    );
  }
  return parsed as T;
}

/** Like api(), but returns a result object instead of throwing. */
export async function apiSafe<T = unknown>(
  path: string,
  init?: { method?: string; body?: unknown; signal?: AbortSignal }
): Promise<ApiResult<T>> {
  try {
    const data = await api<T>(path, init);
    return { ok: true, data, error: null };
  } catch (e) {
    if ((e as Error)?.name === "AbortError") return { ok: false, data: null, error: null };
    const err = e as ApiError;
    return {
      ok: false,
      data: null,
      error: {
        code: err.code || "UNKNOWN",
        message: err.message || "Something went wrong. Please try again.",
      },
    };
  }
}

export function errorMessage(e: unknown): string {
  if (e instanceof ApiError) return e.message;
  if (e instanceof Error) return e.message;
  return "Something went wrong. Please try again.";
}

export function errorCode(e: unknown): string {
  if (e instanceof ApiError) return e.code;
  return "UNKNOWN";
}

export interface SessionUser {
  id: string;
  name: string;
  email: string;
}

/** Loads the current session user. `loading` is true until the first answer arrives. */
export function useMe() {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  const reload = useCallback(async () => {
    const res = await apiSafe<{ user: SessionUser | null }>("/api/auth/me");
    if (res.ok) {
      setUser(res.data?.user ?? null);
      setFailed(false);
    } else {
      setFailed(true);
    }
    setLoading(false);
    return res.data?.user ?? null;
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  return { user, loading, failed, reload };
}

/** Runs a one-shot async loader and exposes {data, error, loading, reload, setData}. */
export function useLoader<T>(path: string | null) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<ApiErrorShape | null>(null);
  const [loading, setLoading] = useState<boolean>(Boolean(path));

  const load = useCallback(async () => {
    if (!path) {
      setLoading(false);
      return;
    }
    setLoading(true);
    const res = await apiSafe<T>(path);
    setData(res.data);
    setError(res.error);
    setLoading(false);
  }, [path]);

  useEffect(() => {
    setData(null);
    setError(null);
    void load();
  }, [load]);

  return { data, error, loading, reload: load, setData };
}
