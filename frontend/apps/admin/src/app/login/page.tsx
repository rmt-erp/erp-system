"use client";

import { BrandPanel } from "./components/BrandPannel";
import { LoginForm } from "./components/LoginForm";

export default function LoginPage() {
  return (
    <div className="flex min-h-screen">
      <BrandPanel />
      <LoginForm />
    </div>
  );
}
