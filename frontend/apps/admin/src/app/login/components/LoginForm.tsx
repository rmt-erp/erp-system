"use client";

import { useState } from "react";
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
import { LogIn } from "lucide-react";
import { login, setAuthCookies } from "@/lib/auth";

import { MobileLogo } from "./MobileLogo";
import { EmailField } from "./EmailField";
import { PasswordField } from "./PasswordField";
import { LoginError } from "./LoginError";

export function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const callbackUrl = searchParams.get("callbackUrl") || "/dashboard";

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const response = await login({ email, password });
      // ✅ MUST await — sets auth-store cookie that middleware reads
      await setAuthCookies(response);
      router.push(callbackUrl);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Login failed");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex-1 flex items-center justify-center bg-background px-4 py-10">
      <Card className="w-full max-w-[420px] shadow-lg">
        <CardHeader className="text-center space-y-1.5 pb-2">
          <MobileLogo />
          <CardTitle className="text-2xl font-bold tracking-tight">
            Welcome Back
          </CardTitle>
          <CardDescription>
            Sign in to continue to your dashboard
          </CardDescription>
        </CardHeader>

        <CardContent className="pt-5 pb-3 ">
          <form onSubmit={handleLogin} className="space-y-4 ">
            {error && <LoginError message={error} />}

            <EmailField value={email} onChange={setEmail} />

            <PasswordField value={password} onChange={setPassword} />

            <Button
              type="submit"
              className="w-full h-10 font-semibold gap-2 "
              disabled={loading}
            >
              {loading ? (
                <>
                  <LogIn className="h-4 w-4 animate-pulse" />
                  Signing in…
                </>
              ) : (
                <>
                  <LogIn className="h-4 w-4" />
                  Sign In
                </>
              )}
            </Button>
          </form>
        </CardContent>

        <CardFooter className="flex-col gap-0 pt-1 pb-5 px-6">
          <Separator className="mb-4" />
          <p className="text-center text-xs text-muted-foreground">
            Default:{" "}
            <span className="font-medium text-foreground/70">
              superadmin@erp.local
            </span>
            {" / "}
            <span className="font-medium text-foreground/70">Admin123</span>
          </p>
        </CardFooter>
      </Card>
    </div>
  );
}
