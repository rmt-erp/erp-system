import { useState } from "react";
import { Lock, Eye, EyeOff } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";

interface NewPasswordFieldsProps {
  password: string;
  onPasswordChange: (value: string) => void;
  confirmPassword: string;
  onConfirmPasswordChange: (value: string) => void;
}

function PasswordInput({
  id,
  label,
  placeholder,
  value,
  onChange,
}: {
  id: string;
  label: string;
  placeholder: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const [visible, setVisible] = useState(false);

  return (
    <div className="space-y-1.5">
      <Label htmlFor={id} className="text-sm font-medium">
        {label} <span className="text-destructive">*</span>
      </Label>
      <div className="relative">
        <Lock className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
        <Input
          id={id}
          type={visible ? "text" : "password"}
          placeholder={placeholder}
          required
          minLength={8}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="pl-9 pr-10 h-11 bg-background border-muted focus-visible:ring-2 focus-visible:ring-primary/30 focus-visible:border-primary transition-all"
        />
        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={() => setVisible((prev) => !prev)}
          tabIndex={-1}
          aria-label={visible ? "Hide password" : "Show password"}
          className="absolute right-1 top-1 h-8 w-8 text-muted-foreground hover:text-foreground hover:bg-muted transition"
        >
          {visible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
        </Button>
      </div>
    </div>
  );
}

export function NewPasswordFields({
  password,
  onPasswordChange,
  confirmPassword,
  onConfirmPasswordChange,
}: NewPasswordFieldsProps) {
  const mismatch = confirmPassword.length > 0 && password !== confirmPassword;

  return (
    <div className="space-y-4">
      <PasswordInput
        id="newPassword"
        label="New Password"
        placeholder="Enter your new password"
        value={password}
        onChange={onPasswordChange}
      />
      <div className="space-y-1.5">
        <PasswordInput
          id="confirmPassword"
          label="Confirm Password"
          placeholder="Re-enter your new password"
          value={confirmPassword}
          onChange={onConfirmPasswordChange}
        />
        {mismatch && (
          <p className="text-xs text-destructive">Passwords do not match</p>
        )}
      </div>
      <p className="text-xs text-muted-foreground">
        Must be at least 8 characters long.
      </p>
    </div>
  );
}
