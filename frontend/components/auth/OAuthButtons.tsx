"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { AUTH_RETURN_TO_KEY, safeReturnTo } from "@/components/auth/authRedirect";

type Provider = "google" | "github";

function base64Url(bytes: Uint8Array) {
  let binary = "";
  bytes.forEach((byte) => { binary += String.fromCharCode(byte); });
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

export function OAuthButtons() {
  const [configError, setConfigError] = useState("");
  async function begin(provider: Provider) {
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (!supabaseUrl || !anonKey) {
      setConfigError("Add the public Supabase URL and anon key to the frontend environment to enable OAuth.");
      return;
    }
    try {
      const random = crypto.getRandomValues(new Uint8Array(32));
      const verifier = base64Url(random);
      const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
      const challenge = base64Url(new Uint8Array(digest));
      localStorage.setItem("agentcv_supabase_pkce_verifier", verifier);

      const returnTo = safeReturnTo(new URLSearchParams(window.location.search).get("next"));
      if (returnTo) localStorage.setItem(AUTH_RETURN_TO_KEY, returnTo);
      else localStorage.removeItem(AUTH_RETURN_TO_KEY);
      const callback = `${window.location.origin}/auth/callback`;
      const params = new URLSearchParams({
        provider,
        redirect_to: callback,
        apikey: anonKey,
        code_challenge: challenge,
        code_challenge_method: "s256",
      });
      // This is a full-page redirect to Supabase's external OAuth endpoint.
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.href = `${supabaseUrl.replace(/\/$/, "")}/auth/v1/authorize?${params}`;
    } catch {
      setConfigError("Could not start secure sign-in. Check that the app is open at localhost or HTTPS and try again.");
    }
  }

  return (
    <div className="space-y-3">
      <div className="relative py-1">
        <div className="absolute inset-0 flex items-center"><span className="w-full border-t" /></div>
        <div className="relative flex justify-center"><span className="bg-card px-3 text-xs uppercase tracking-wider text-muted-foreground">or continue with</span></div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Button type="button" variant="outline" onClick={() => begin("google")}>
          <span aria-hidden="true" className="mr-1 font-bold text-base">G</span> Google
        </Button>
        <Button type="button" variant="outline" onClick={() => begin("github")}>
          <svg aria-hidden="true" viewBox="0 0 24 24" className="mr-1 size-5 fill-current">
            <path d="M12 .297a12 12 0 0 0-3.794 23.385c.6.111.82-.261.82-.577v-2.234c-3.338.726-4.043-1.416-4.043-1.416-.546-1.387-1.333-1.756-1.333-1.756-1.09-.745.082-.729.082-.729 1.205.085 1.839 1.237 1.839 1.237 1.07 1.834 2.807 1.304 3.492.997.108-.775.418-1.305.762-1.604-2.665-.303-5.466-1.333-5.466-5.931 0-1.311.469-2.381 1.236-3.221-.124-.303-.536-1.524.117-3.176 0 0 1.008-.322 3.301 1.23a11.5 11.5 0 0 1 6.01 0c2.291-1.552 3.297-1.23 3.297-1.23.655 1.652.243 2.873.12 3.176.77.84 1.235 1.91 1.235 3.221 0 4.61-2.805 5.625-5.476 5.921.43.372.814 1.102.814 2.222v3.293c0 .319.216.694.825.576A12.001 12.001 0 0 0 12 .297Z" />
          </svg>
          GitHub
        </Button>
      </div>
      {configError && <p role="alert" className="text-sm text-destructive">{configError}</p>}
    </div>
  );
}
