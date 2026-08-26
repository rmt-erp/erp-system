import { useState } from "react";
import Link from "next/link";
import { Lock, Eye, EyeOff } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";

interface PasswordFieldProps {
  value: string;
  onChange: (value: string) => void;
}

export function PasswordField({ value, onChange }: PasswordFieldProps) {
  const [showPassword, setShowPassword] = useState(false);

  return (
    <div className="space-y-2">
      {/* Label + Forgot Password */}
      <div className="flex items-center justify-between">
        <Label htmlFor="password" className="text-sm font-medium">
          Password <span className="text-destructive">*</span>
        </Label>

        <Link
          href="/forgot-password"
          className="text-xs text-primary hover:underline underline-offset-4 transition-colors"
        >
          Forgot password?
        </Link>
      </div>

      {/* Input */}
      <div className="relative">
        <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />

        <Input
          id="password"
          type={showPassword ? "text" : "password"}
          placeholder="Enter your password"
          required
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="
            pl-9 pr-10 h-11
            bg-background
            border-muted
            focus-visible:ring-2
            focus-visible:ring-primary/30
            focus-visible:border-primary
            transition-all
          "
        />

        {/* Toggle Button */}
        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={() => setShowPassword((prev) => !prev)}
          tabIndex={-1}
          aria-label={showPassword ? "Hide password" : "Show password"}
          className="
            absolute right-1 top-1
            h-8 w-8
            text-muted-foreground
            hover:text-foreground
            hover:bg-muted
            transition
          "
        >
          {showPassword ? (
            <EyeOff className="h-4 w-4" />
          ) : (
            <Eye className="h-4 w-4" />
          )}
        </Button>
      </div>
    </div>
  );
}
