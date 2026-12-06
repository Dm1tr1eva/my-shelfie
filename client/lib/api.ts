export class ApiError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

export type SignInGate = () => Promise<boolean>;

let signInGate: SignInGate | null = null;

export function setSignInGate(gate: SignInGate | null) {
  signInGate = gate;
}

const AUTH_PATH = /^\/api\/auth\//;

export async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(path, {
    ...init,
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      ...init.headers,
    },
  });

  if (response.status === 204) {
    return undefined as T;
  }

  const text = await response.text();
  const body = text ? JSON.parse(text) : null;

  if (!response.ok) {
    const error = new ApiError(response.status, body?.error ?? "Request failed");
    const gate = response.status === 401 && !AUTH_PATH.test(path) ? signInGate : null;
    if (gate && (await gate())) return apiFetch<T>(path, init);
    throw error;
  }

  return body as T;
}
