export const AFTER_SIGN_IN = "/dashboard";

const NOT_A_TARGET = /^\/\/|^\/(login|register)\/?$|^\/api(\/|$)/i;

function parse(raw: string, origin: string) {
  try {
    return new URL(raw, origin);
  } catch {
    return null;
  }
}

export function safeReturnUrl(raw: string | null | undefined, origin: string): string {
  const home = `${origin}${AFTER_SIGN_IN}`;
  if (!raw?.startsWith("/")) return home;

  const url = parse(raw, origin);
  if (!url || url.origin !== origin || NOT_A_TARGET.test(url.pathname)) return home;
  return `${url.origin}${url.pathname}${url.search}`;
}

export function withNext(page: "/login" | "/register", next: string | null) {
  return next ? `${page}?next=${encodeURIComponent(next)}` : page;
}

export const browser = {
  open(url: string) {
    window.location.assign(url);
  },
};
