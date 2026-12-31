"use client";

import { useCallback, useEffect, useState } from "react";
import api from "@/config/api";

type GitHubStatusResponse = {
  github?: {
    connected?: boolean;
    username?: string;
    needsReconnect?: boolean;
  };
};

export function useGitHubConnection() {
  const [isChecking, setIsChecking] = useState(true);
  const [isAvailable, setIsAvailable] = useState(true);
  const [connected, setConnected] = useState(false);
  const [username, setUsername] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setIsChecking(true);
    try {
      const response = await api.get<GitHubStatusResponse>("/auth/github/status");
      setConnected(response.data?.github?.connected === true);
      setUsername(response.data?.github?.username ?? null);
      setIsAvailable(true);
    } catch {
      setConnected(false);
      setUsername(null);
      setIsAvailable(false);
    } finally {
      setIsChecking(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    api
      .get<GitHubStatusResponse>("/auth/github/status")
      .then((response) => {
        if (!active) return;
        setConnected(response.data?.github?.connected === true);
        setUsername(response.data?.github?.username ?? null);
        setIsAvailable(true);
      })
      .catch(() => {
        if (!active) return;
        setConnected(false);
        setUsername(null);
        setIsAvailable(false);
      })
      .finally(() => {
        if (active) setIsChecking(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const connect = useCallback(() => {
    window.location.assign(api.getUri({ url: "/auth/github/connect" }));
  }, []);

  return { isChecking, isAvailable, connected, username, refresh, connect };
}
