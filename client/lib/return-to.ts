export const AFTER_SIGN_IN = "/dashboard";

const NOT_A_TARGET = /^\/(login|register)\/?$|^\/api(\/|$)/i;

export function safeReturnPath(raw: string | null | undefined, origin: string): string {
  if (!raw?.startsWith("/")) return AFTER_SIGN_IN;

  const url = new URL(raw, origin);
  if (url.origin !== origin || NOT_A_TARGET.test(url.pathname)) return AFTER_SIGN_IN;
  return `${url.pathname}${url.search}`;
}

export function withNext(page: "/login" | "/register", next: string | null) {
  return next ? `${page}?next=${encodeURIComponent(next)}` : page;
}

export const browser = {
  open(path: string) {
    window.location.assign(path);
  },
};
