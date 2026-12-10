import axios, { type AxiosError, type InternalAxiosRequestConfig } from "axios";
import { useAuthStore } from "@/stores/authStore";

const api = axios.create({
  baseURL: process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001/api/v1",
  withCredentials: true,
});

type RetryableRequest = InternalAxiosRequestConfig & { _authRetry?: boolean };
let refreshInFlight: Promise<void> | null = null;

export function refreshAuthSession(): Promise<boolean> {
  if (!refreshInFlight) {
    refreshInFlight = api.post("/auth/refresh").then(() => undefined).finally(() => {
      refreshInFlight = null;
    });
  }
  return refreshInFlight.then(() => true).catch(() => false);
}

api.interceptors.response.use(undefined, async (error: AxiosError) => {
  const request = error.config as RetryableRequest | undefined;
  const requestUrl = request?.url ?? "";
  const isAuthEndpoint = /\/auth\/(signin|signup|oauth|refresh|signout)(\?|$)/.test(requestUrl);

  if (error.response?.status !== 401 || !request || request._authRetry || isAuthEndpoint) {
    return Promise.reject(error);
  }

  request._authRetry = true;
  try {
    const refreshed = await refreshAuthSession();
    if (!refreshed) throw new Error("Session refresh was rejected.");
    return api.request(request);
  } catch (refreshError) {
    useAuthStore.getState().clearAuthentication();
    return Promise.reject(refreshError);
  }
});

export default api;
