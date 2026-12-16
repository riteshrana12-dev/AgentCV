export const AUTH_RETURN_TO_KEY = "agentcv_auth_return_to";

export function safeReturnTo(value: string | null): string | null {
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.includes("\\")) return null;

  try {
    const target = new URL(value, window.location.origin);
    if (target.origin !== window.location.origin) return null;
    return `${target.pathname}${target.search}${target.hash}`;
  } catch {
    return null;
  }
}

export function postAuthDestination(fallback: string): string {
  return safeReturnTo(new URLSearchParams(window.location.search).get("next")) ?? fallback;
}
