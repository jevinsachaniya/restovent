const API_BASE =
  process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000/api";

export interface AuthUser {
  userId: string;
  email: string;
  fullName: string;
  scope: "PLATFORM_ADMIN" | "RESTAURANT_STAFF";
  roles: string[];
  permissions: string[];
  restaurantId: string | null;
  branchId: string | null;
}

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

function getCurrentPortal(): "manager" | "kitchen" | "super-admin" | null {
  if (typeof window === "undefined") return null;
  const p = window.location.pathname;
  if (p.startsWith("/manager")) return "manager";
  if (p.startsWith("/kitchen")) return "kitchen";
  if (p.startsWith("/super-admin")) return "super-admin";
  return null;
}

const refreshPromises = new Map<string, Promise<boolean>>();

async function tryRefreshSession(): Promise<boolean> {
  const portal = getCurrentPortal();
  const key = portal ?? "default";
  if (!refreshPromises.has(key)) {
    const headers: Record<string, string> = {
      "X-CSRF-Protection": "1",
    };
    if (portal) {
      headers["X-Portal-Context"] = portal;
    }
    const promise = fetch(`${API_BASE}/auth/refresh`, {
      method: "POST",
      credentials: "include",
      headers,
    })
      .then((res) => res.ok)
      .catch(() => false)
      .finally(() => {
        refreshPromises.delete(key);
      });
    refreshPromises.set(key, promise);
  }
  return refreshPromises.get(key)!;
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit = {},
  retryOnAuth = true,
): Promise<T> {
  const method = (options.method ?? "GET").toUpperCase();
  const headers = new Headers(options.headers);
  const portal = getCurrentPortal();

  if (!headers.has("Content-Type") && options.body) {
    headers.set("Content-Type", "application/json");
  }

  if (portal && !headers.has("X-Portal-Context")) {
    headers.set("X-Portal-Context", portal);
  }

  if (["POST", "PUT", "PATCH", "DELETE"].includes(method)) {
    headers.set("X-CSRF-Protection", "1");
  }

  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      ...options,
      method,
      headers,
      credentials: "include",
    });
  } catch {
    throw new ApiError(
      0,
      "Cannot connect to server. Please make sure the API server is running and try again.",
    );
  }

  if (
    response.status === 401 &&
    retryOnAuth &&
    path !== "/auth/refresh" &&
    path !== "/auth/login"
  ) {
    const refreshed = await tryRefreshSession();
    if (refreshed) {
      return apiFetch<T>(path, options, false);
    }
  }

  if (!response.ok) {
    let message = "Request failed";
    try {
      const data = (await response.json()) as { message?: string | string[] };
      if (Array.isArray(data.message)) {
        message = data.message.join(", ");
      } else if (typeof data.message === "string") {
        message = data.message;
      }
    } catch {
      // Ignore non-JSON error bodies
    }
    throw new ApiError(response.status, message);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return (await response.json()) as T;
}
