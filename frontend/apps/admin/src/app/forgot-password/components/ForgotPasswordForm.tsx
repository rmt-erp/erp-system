"use client";

import { useState } from "react";
import Link from "next/link";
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
import { Mail, Send, MailCheck, ArrowLeft } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { forgotPassword } from "@/lib/auth";

import { MobileLogo } from "../../login/components/MobileLogo";
import { LoginError } from "../../login/components/LoginError";

export function ForgotPasswordForm() {
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await forgotPassword(email);
      // Always show the same confirmation, regardless of whether the email
      // exists — the backend intentionally doesn't reveal that, to prevent
      // account enumeration.
      setSubmitted(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setLoading(false);
    }
  };

  if (submitted) {
    return (
      <div className="flex-1 flex items-center justify-center bg-background px-4 py-10">
        <Card className="w-full max-w-[420px] shadow-lg">
          <CardHeader className="text-center space-y-3 pb-2">
            <div className="flex justify-center">
              <MailCheck className="h-10 w-10 text-primary" />
            </div>
            <CardTitle className="text-xl font-bold tracking-tight">
              Check Your Email
            </CardTitle>
            <CardDescription>
              If an account exists for <span className="font-medium text-foreground/80">{email}</span>,
              we&apos;ve sent a link to reset your password. It expires in 1 hour.
            </CardDescription>
          </CardHeader>
          <CardContent className="pt-2 pb-6">
            <Button asChild variant="outline" className="w-full h-10 font-semibold gap-2">
              <Link href="/login">
                <ArrowLeft className="h-4 w-4" />
                Back to Sign In
              </Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="flex-1 flex items-center justify-center bg-background px-4 py-10">
      <Card className="w-full max-w-[420px] shadow-lg">
        <CardHeader className="text-center space-y-1.5 pb-2">
          <MobileLogo />
          <CardTitle className="text-2xl font-bold tracking-tight">
            Forgot Password?
          </CardTitle>
          <CardDescription>
            Enter your email and we&apos;ll send you a reset link
          </CardDescription>
        </CardHeader>

        <CardContent className="pt-5 pb-3">
          <form onSubmit={handleSubmit} className="space-y-4">
            {error && <LoginError message={error} />}

            <div className="space-y-1.5">
              <Label htmlFor="email" className="text-sm font-medium">
                Email Address <span className="text-destructive">*</span>
              </Label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  id="email"
                  type="email"
                  placeholder="Enter your email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="pl-9 h-10 bg-muted/50"
                />
              </div>
            </div>

            <Button
              type="submit"
              className="w-full h-10 font-semibold gap-2"
              disabled={loading}
            >
              {loading ? (
                <>
                  <Send className="h-4 w-4 animate-pulse" />
                  Sending…
                </>
              ) : (
                <>
                  <Send className="h-4 w-4" />
                  Send Reset Link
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
