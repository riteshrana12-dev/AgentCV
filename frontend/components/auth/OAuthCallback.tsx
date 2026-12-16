"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { LoaderCircle, ShieldAlert } from "lucide-react";
import api from "@/config/api";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useAuthStore } from "@/stores/authStore";
import { AUTH_RETURN_TO_KEY, safeReturnTo } from "@/components/auth/authRedirect";

export function OAuthCallback() {
  const router = useRouter();
  const setAuthenticated = useAuthStore((state) => state.setAuthenticated);
  const [error, setError] = useState("");
  const startedRef = useRef(false);

  useEffect(() => {
    if (startedRef.current) return;
    startedRef.current = true;

    async function finishSignIn() {
      const params = new URLSearchParams(window.location.hash.slice(1));
      const query = new URLSearchParams(window.location.search);
      const providerError = params.get("error_description") ?? params.get("error") ?? query.get("error_description") ?? query.get("error");
      window.history.replaceState(null, "", window.location.pathname);

      if (providerError) {
        localStorage.removeItem("agentcv_supabase_pkce_verifier");
        setError(providerError);
        return;
      }
      try {
        const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
        const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
        if (!supabaseUrl || !anonKey) throw new Error("Supabase URL or public anon key is missing from frontend/.env.local.");

        let accessToken = params.get("access_token");
        const code = query.get("code");
        if (code) {
          const verifier = localStorage.getItem("agentcv_supabase_pkce_verifier");
          if (!verifier) throw new Error("The secure OAuth verifier was not found in this browser. Start sign-in again from the same browser.");
          const tokenResponse = await fetch(`${supabaseUrl.replace(/\/$/, "")}/auth/v1/token?grant_type=pkce`, {
            method: "POST",
            headers: { "Content-Type": "application/json", apikey: anonKey },
            body: JSON.stringify({ auth_code: code, code_verifier: verifier }),
          });
          const tokenResult = await tokenResponse.json();
          localStorage.removeItem("agentcv_supabase_pkce_verifier");
          if (!tokenResponse.ok) {
            throw new Error(tokenResult.msg ?? tokenResult.message ?? "Supabase could not exchange the OAuth code. Start sign-in again.");
          }
          accessToken = tokenResult.access_token;
        }
        if (!accessToken) throw new Error("No OAuth authorization code was returned. Check the provider callback settings and try again.");

        const response = await api.post("/auth/oauth", { access_token: accessToken });
        setAuthenticated(response.data?.user?.email ?? null, response.data?.user?.name ?? null);
        const returnTo = safeReturnTo(localStorage.getItem(AUTH_RETURN_TO_KEY));
        localStorage.removeItem(AUTH_RETURN_TO_KEY);
        router.replace(returnTo ?? "/history");
      } catch (cause) {
        const message = (cause as { response?: { data?: { message?: string } } }).response?.data?.message;
        setError(message ?? (cause instanceof Error ? cause.message : "Could not finish signing in with your provider."));
      }
    }
    void finishSignIn();
  }, [router, setAuthenticated]);

  return (
    <div className="mx-auto flex min-h-[60vh] max-w-md items-center">
      <Card className="w-full">
        <CardHeader className="text-center">
          <div className="mx-auto mb-2 flex size-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">
            {error ? <ShieldAlert className="size-5" /> : <LoaderCircle className="size-5 animate-spin" />}
          </div>
          <CardTitle>{error ? "Sign-in needs attention" : "Finishing sign-in"}</CardTitle>
          <CardDescription>{error || "Verifying your account and opening your resume workspace."}</CardDescription>
        </CardHeader>
        {error && <CardContent className="flex justify-center"><Button onClick={() => router.replace("/signin")}>Return to sign in</Button></CardContent>}
      </Card>
    </div>
  );
}
