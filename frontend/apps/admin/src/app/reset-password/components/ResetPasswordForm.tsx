"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { KeyRound, CheckCircle2, AlertTriangle } from "lucide-react";
import { resetPassword } from "@/lib/auth";

import { MobileLogo } from "../../login/components/MobileLogo";
import { LoginError } from "../../login/components/LoginError";
import { NewPasswordFields } from "./NewPasswordFields";

export function ResetPasswordForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const token = searchParams.get("token") || "";

  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (password !== confirmPassword) {
      setError("Passwords do not match");
      return;
    }
    if (password.length < 8) {
      setError("Password must be at least 8 characters long");
      return;
    }

    setLoading(true);
    try {
      await resetPassword(token, password);
      setSuccess(true);
      setTimeout(() => router.push("/login"), 2500);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to reset password",
      );
    } finally {
      setLoading(false);
    }
  };

  // No token in the URL at all — link was malformed or the page was opened directly.
  if (!token) {
    return (
      <StatusCard
        icon={<AlertTriangle className="h-10 w-10 text-destructive" />}
        title="Invalid Reset Link"
        description="This password reset link is missing or malformed. Please request a new one."
      >
        <Button asChild className="w-full h-10 font-semibold">
          <Link href="/forgot-password">Request a new link</Link>
        </Button>
      </StatusCard>
    );
  }

  if (success) {
    return (
      <StatusCard
        icon={<CheckCircle2 className="h-10 w-10 text-green-600" />}
        title="Password Reset"
        description="Your password has been updated successfully. Redirecting you to sign in…"
      >
        <Button asChild className="w-full h-10 font-semibold">
          <Link href="/login">Go to Sign In</Link>
        </Button>
      </StatusCard>
    );
  }

  return (
    <div className="flex-1 flex items-center justify-center bg-background px-4 py-10">
      <Card className="w-full max-w-[420px] shadow-lg">
        <CardHeader className="text-center space-y-1.5 pb-2">
          <MobileLogo />
          <CardTitle className="text-2xl font-bold tracking-tight">
            Set a New Password
          </CardTitle>
          <CardDescription>
            Choose a new password for your account
          </CardDescription>
        </CardHeader>

        <CardContent className="pt-5 pb-3">
          <form onSubmit={handleSubmit} className="space-y-4">
            {error && <LoginError message={error} />}

            <NewPasswordFields
              password={password}
              onPasswordChange={setPassword}
              confirmPassword={confirmPassword}
              onConfirmPasswordChange={setConfirmPassword}
            />

            <Button
              type="submit"
              className="w-full h-10 font-semibold gap-2"
              disabled={loading}
            >
              {loading ? (
                <>
                  <KeyRound className="h-4 w-4 animate-pulse" />
                  Updating…
                </>
              ) : (
                <>
                  <KeyRound className="h-4 w-4" />
                  Reset Password
                </>
              )}
            </Button>
          </form>
        </CardContent>

        <CardFooter className="flex-col gap-0 pt-1 pb-5 px-6">
          <Separator className="mb-4" />
          <p className="text-center text-xs text-muted-foreground">
            Remembered your password?{" "}
            <Link
              href="/login"
              className="font-medium text-primary hover:underline underline-offset-4"
            >
              Back to Sign In
            </Link>
          </p>
        </CardFooter>
      </Card>
    </div>
  );
}

function StatusCard({
  icon,
  title,
  description,
  children,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex-1 flex items-center justify-center bg-background px-4 py-10">
      <Card className="w-full max-w-[420px] shadow-lg">
        <CardHeader className="text-center space-y-3 pb-2">
          <div className="flex justify-center">{icon}</div>
          <CardTitle className="text-xl font-bold tracking-tight">
            {title}
          </CardTitle>
          <CardDescription>{description}</CardDescription>
        </CardHeader>
        <CardContent className="pt-5 pb-6">{children}</CardContent>
      </Card>
    </div>
  );
}
