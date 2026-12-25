"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, LoaderCircle, LockKeyhole } from "lucide-react";
import { toast } from "sonner";
import api from "@/config/api";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { OAuthButtons } from "@/components/auth/OAuthButtons";
import { AuthBrandPanel } from "@/components/auth/AuthBrandPanel";
import { useAuthStore } from "@/stores/authStore";
import { postAuthDestination } from "@/components/auth/authRedirect";

export default function SignIn() {
  const router = useRouter();
  const setAuthenticated = useAuthStore((state) => state.setAuthenticated);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(event: React.SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (new TextEncoder().encode(password).byteLength > 72) {
      setError("That password is too long. Please use a shorter password.");
      return;
    }
    setLoading(true);
    setError("");
    try {
      const response = await api.post("/auth/signin", { email, password });
      setAuthenticated(
        response.data?.user?.email ?? email,
        response.data?.user?.name ?? null,
      );
      toast.success("Signed in successfully");
      router.push(postAuthDestination("/resume"));
    } catch (cause) {
      const apiError = cause as {
        response?: { data?: { message?: string; error?: string } };
      };
      setError(
        apiError.response?.data?.message ??
          apiError.response?.data?.error ??
          (cause instanceof Error ? cause.message : "Could not sign in."),
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="auth-layout">
      <AuthBrandPanel mode="signin" />
      <section className="auth-form-side" aria-label="Sign in to AgentCV">
        <Card className="auth-form-card w-full shadow-sm">
          <CardHeader className="text-center">
            <div className="mx-auto mb-2 flex size-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">
              <LockKeyhole className="size-5" />
            </div>
            <CardTitle className="text-2xl">Welcome back</CardTitle>
            <CardDescription>
              Sign in to continue preparing for your next role.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit} className="space-y-5">
              <div className="space-y-2">
                <Label htmlFor="signin-email">Email</Label>
                <Input
                  id="signin-email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder="you@example.com"
                  required
                />
              </div>
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label htmlFor="signin-password">Password</Label>
                </div>
                <Input
                  id="signin-password"
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder="Your password"
                  required
                />
              </div>
              {error && (
                <Alert variant="destructive">
                  <AlertTitle>Sign in failed</AlertTitle>
                  <AlertDescription>{error}</AlertDescription>
                </Alert>
              )}
              <Button
                type="submit"
                className="w-full"
                size="lg"
                disabled={loading}
              >
                {loading ? (
                  <>
                    <LoaderCircle className="animate-spin" /> Signing in…
                  </>
                ) : (
                  <>
                    Sign in <ArrowRight />
                  </>
                )}
              </Button>
              <p className="text-center text-sm text-muted-foreground">
                New to AgentCV?{" "}
                <Link
                  className="font-medium text-primary hover:underline"
                  href="/signup"
                >
                  Create an account
                </Link>
              </p>
              <OAuthButtons />
            </form>
          </CardContent>
        </Card>
      </section>
    </div>
  );
}
