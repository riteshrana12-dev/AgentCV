import { refreshAuthSession } from "@/config/api";

export async function authenticatedFetch(
  input: RequestInfo | URL,
  init: RequestInit = {},
): Promise<Response> {
  const requestInit: RequestInit = { ...init, credentials: "include" };
  const response = await fetch(input, requestInit);
  if (response.status !== 401 || !(await refreshAuthSession())) return response;
  return fetch(input, requestInit);
}
