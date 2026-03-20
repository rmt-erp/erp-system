import { Mail } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

interface EmailFieldProps {
  value: string;
  onChange: (value: string) => void;
}

export function EmailField({ value, onChange }: EmailFieldProps) {
  return (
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
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="pl-9 h-10 bg-muted/50"
        />
      </div>
    </div>
  );
}
