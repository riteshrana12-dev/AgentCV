"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, LoaderCircle, UserRoundPlus } from "lucide-react";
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

export default function SignUp() {
  const router = useRouter();
  const setAuthenticated = useAuthStore((state) => state.setAuthenticated);
  const [name, setName] = useState("");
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
      const response = await api.post("/auth/signup", { name, email, password });
      const savedUser = response.data?.userCreated;
      setAuthenticated(savedUser?.email ?? email, savedUser?.name ?? name.trim());
      toast.success("Your account is ready");
      router.push(postAuthDestination("/resume"));
    } catch (cause) {
      const apiError = cause as {
        response?: { data?: { message?: string; error?: string } };
      };
      setError(
        apiError.response?.data?.message ??
          apiError.response?.data?.error ??
          (cause instanceof Error
            ? cause.message
            : "Could not create your account."),
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="auth-layout">
      <AuthBrandPanel mode="signup" />
      <section className="auth-form-side" aria-label="Create an AgentCV account">
      <Card className="auth-form-card w-full shadow-sm">
        <CardHeader className="text-center">
          <div className="mx-auto mb-2 flex size-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">
            <UserRoundPlus className="size-5" />
          </div>
          <CardTitle className="text-2xl">Create your account</CardTitle>
          <CardDescription>
            Keep your preparation tools and interview sessions together.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-5">
            <div className="space-y-2">
              <Label htmlFor="signup-name">Full name</Label>
              <Input
                id="signup-name"
                type="text"
                autoComplete="name"
                maxLength={80}
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="Your name"
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="signup-email">Email</Label>
              <Input
                id="signup-email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="you@example.com"
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="signup-password">Password</Label>
              <Input
                id="signup-password"
                type="password"
                autoComplete="new-password"
                minLength={8}
                aria-describedby="signup-password-hint"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="At least 8 characters"
                required
              />
              <p id="signup-password-hint" className="text-xs text-muted-foreground">
                Use at least 8 characters and choose a password you can remember.
              </p>
            </div>
            {error && (
              <Alert variant="destructive">
                <AlertTitle>Sign up failed</AlertTitle>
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
                  <LoaderCircle className="animate-spin" /> Creating account…
                </>
              ) : (
                <>
                  Create account <ArrowRight />
                </>
              )}
            </Button>
            <p className="text-center text-sm text-muted-foreground">
              Already have an account?{" "}
              <Link
                className="font-medium text-primary hover:underline"
                href="/signin"
              >
                Sign in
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
