"use client";

import { useEffect, useState } from "react";
import {
  AlertCircle,
  Check,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Wand2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { apiClient } from "@/lib/api/client";
import { useToast } from "@/hooks/use-toast";
import type { UserRowData } from "./UserTableRow";

// Keep in sync with SetUserPasswordDto on the backend (8–72 chars).
const MIN_LENGTH = 8;
const MAX_LENGTH = 72;

// No look-alike characters (0/O, 1/l/I) so a generated password can be read
// out or typed from a message without mistakes.
const GENERATE_CHARS =
  "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%&*?";

function generatePassword(length = 14): string {
  const bytes = new Uint32Array(length);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => GENERATE_CHARS[b % GENERATE_CHARS.length]).join(
    "",
  );
}

interface SetPasswordDialogProps {
  /** The user whose password is being set. `null` keeps the dialog closed. */
  user: UserRowData | null;
  onClose: () => void;
}

export function SetPasswordDialog({ user, onClose }: SetPasswordDialogProps) {
  const { toast } = useToast();

  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [visible, setVisible] = useState(false);
  const [copied, setCopied] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  // Start from a clean slate every time the dialog opens for a user.
  useEffect(() => {
    if (user) {
      setPassword("");
      setConfirm("");
      setVisible(false);
      setCopied(false);
      setError("");
      setSaving(false);
    }
  }, [user]);

  const tooShort = password.length > 0 && password.length < MIN_LENGTH;
  const mismatch = confirm.length > 0 && password !== confirm;
  const canSubmit =
    password.length >= MIN_LENGTH &&
    password.length <= MAX_LENGTH &&
    password === confirm &&
    !saving;

  const handleGenerate = () => {
    const generated = generatePassword();
    setPassword(generated);
    setConfirm(generated);
    setVisible(true); // let the admin actually see what was generated
    setCopied(false);
    setError("");
  };

  const handleCopy = async () => {
    if (!password) return;
    try {
      await navigator.clipboard.writeText(password);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast({
        title: "Couldn't copy",
        description: "Copy the password manually instead.",
        variant: "destructive",
      });
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !canSubmit) return;

    setSaving(true);
    setError("");
    try {
      await apiClient.post(`/users/${user.id}/set-password`, {
        newPassword: password,
      });
      toast({
        title: "Password updated",
        description: `${user.firstName} ${user.lastName} can now sign in with the new password.`,
      });
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to update password",
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={!!user} onOpenChange={(next) => !next && !saving && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <div className="flex items-start gap-3">
            <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full bg-blue-500/10 text-blue-600">
              <KeyRound className="size-4" />
            </span>
            <div className="grid gap-1">
              <DialogTitle className="text-sm font-semibold leading-snug">
                Set Password
              </DialogTitle>
              <DialogDescription className="text-xs text-muted-foreground">
                Set a new password for{" "}
                <span className="font-medium text-foreground">
                  {user?.firstName} {user?.lastName}
                </span>{" "}
                ({user?.email}) directly — no email is sent. Share it with them
                securely.
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          {error && (
            <div className="flex items-start gap-2.5 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2.5 text-sm text-destructive">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              {error}
            </div>
          )}

          <div className="grid gap-1.5">
            <div className="flex items-center justify-between">
              <Label
                htmlFor="admin-new-password"
                className="text-xs uppercase tracking-wide text-muted-foreground"
              >
                New Password *
              </Label>
              <button
                type="button"
                onClick={handleGenerate}
                disabled={saving}
                className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline disabled:opacity-50"
              >
                <Wand2 className="h-3 w-3" />
                Generate
              </button>
            </div>
            <div className="relative">
              <Input
                id="admin-new-password"
                type={visible ? "text" : "password"}
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                maxLength={MAX_LENGTH}
                className="pr-20"
                aria-invalid={tooShort}
                required
              />
              <div className="absolute right-1 top-1/2 flex -translate-y-1/2 items-center">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8 text-muted-foreground hover:text-foreground"
                  onClick={handleCopy}
                  disabled={!password}
                  tabIndex={-1}
                  aria-label="Copy password"
                >
                  {copied ? (
                    <Check className="h-4 w-4 text-emerald-600" />
                  ) : (
                    <Copy className="h-4 w-4" />
                  )}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8 text-muted-foreground hover:text-foreground"
                  onClick={() => setVisible((v) => !v)}
                  tabIndex={-1}
                  aria-label={visible ? "Hide password" : "Show password"}
                >
                  {visible ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </Button>
              </div>
            </div>
            <p
              className={
                tooShort
                  ? "text-xs text-destructive"
                  : "text-xs text-muted-foreground"
              }
            >
              At least {MIN_LENGTH} characters.
            </p>
          </div>

          <div className="grid gap-1.5">
            <Label
              htmlFor="admin-confirm-password"
              className="text-xs uppercase tracking-wide text-muted-foreground"
            >
              Confirm Password *
            </Label>
            <Input
              id="admin-confirm-password"
              type={visible ? "text" : "password"}
              autoComplete="new-password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              maxLength={MAX_LENGTH}
              aria-invalid={mismatch}
              required
            />
            {mismatch && (
              <p className="text-xs text-destructive">
                Passwords do not match.
              </p>
            )}
          </div>

          <DialogFooter className="border-t border-border pt-4">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onClose}
              disabled={saving}
            >
              Cancel
            </Button>
            <Button type="submit" size="sm" disabled={!canSubmit}>
              {saving ? "Saving…" : "Set Password"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}