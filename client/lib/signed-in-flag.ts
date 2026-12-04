const KEY = "my-shelfie:signed-in";

export function rememberSignedIn() {
  try {
    localStorage.setItem(KEY, "1");
  } catch {}
}

export function forgetSignedIn() {
  try {
    localStorage.removeItem(KEY);
  } catch {}
}

export function wasSignedIn() {
  try {
    return localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
}
