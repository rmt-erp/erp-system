import { AlertCircle } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";

interface LoginErrorProps {
  message: string;
}

export function LoginError({ message }: LoginErrorProps) {
  return (
    <Alert variant="destructive" className="py-2.5">
      <AlertCircle className="h-4 w-4" />
      <AlertDescription className="text-sm">{message}</AlertDescription>
    </Alert>
  );
}
