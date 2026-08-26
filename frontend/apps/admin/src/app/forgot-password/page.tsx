import { BrandPanel } from "../login/components/BrandPannel";
import { ForgotPasswordForm } from "./components/ForgotPasswordForm";

export default function ForgotPasswordPage() {
  return (
    <div className="flex min-h-screen">
      <BrandPanel />
      <ForgotPasswordForm />
    </div>
  );
}
