"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";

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

      const callback = `${window.location.origin}/auth/callback`;
      const params = new URLSearchParams({
        provider,
        redirect_to: callback,
        apikey: anonKey,
        code_challenge: challenge,
        code_challenge_method: "s256",
      });
      window.location.assign(`${supabaseUrl.replace(/\/$/, "")}/auth/v1/authorize?${params}`);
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
          <span aria-hidden="true" className="mr-1 flex size-5 items-center justify-center rounded-full bg-foreground text-[10px] font-bold text-background">GH</span> GitHub
        </Button>
      </div>
      {configError && <p role="alert" className="text-sm text-destructive">{configError}</p>}
    </div>
  );
}
