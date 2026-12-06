const KEY = "my-shelfie:signed-in";

export type RememberedReader = { id: string; name: string; email: string };

export function rememberSignedIn(reader: RememberedReader) {
  try {
    localStorage.setItem(
      KEY,
      JSON.stringify({ id: reader.id, name: reader.name, email: reader.email }),
    );
  } catch {}
}

export function forgetSignedIn() {
  try {
    localStorage.removeItem(KEY);
  } catch {}
}

function read() {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

export function wasSignedIn() {
  return read() !== null;
}

function isReader(value: unknown): value is RememberedReader {
  if (!value || typeof value !== "object") return false;
  const { id, name, email } = value as Record<string, unknown>;
  return typeof id === "string" && typeof name === "string" && typeof email === "string";
}

export function rememberedReader(): RememberedReader | null {
  const raw = read();
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    return isReader(parsed) ? parsed : null;
  } catch {
    return null;
  }
}
