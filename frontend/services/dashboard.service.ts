import api from "@/config/api";
import type {
  DashboardActivityPage,
  DashboardAnalytics,
  DashboardOverview,
  DashboardRange,
} from "@/types/dashboard";

type DataResponse<T> = { data: T };

export async function loadDashboardOverview(signal?: AbortSignal) {
  const response = await api.get<DataResponse<DashboardOverview>>("/dashboard/overview", { signal });
  return response.data.data;
}

export async function loadDashboardAnalytics(range: DashboardRange, signal?: AbortSignal) {
  const response = await api.get<DataResponse<DashboardAnalytics>>("/dashboard/analytics", {
    params: { range },
    signal,
  });
  return response.data.data;
}

export async function loadDashboardActivity(options: {
  type: "all" | "resume" | "interview";
  status: string;
  range: DashboardRange;
  limit: number;
  cursor?: string | null;
}, signal?: AbortSignal) {
  const response = await api.get<DataResponse<DashboardActivityPage>>("/dashboard/activity", {
    params: {
      ...options,
      ...(options.cursor ? { cursor: options.cursor } : {}),
      ...(options.status === "all" ? { status: undefined } : {}),
    },
    signal,
  });
  return response.data.data;
}
