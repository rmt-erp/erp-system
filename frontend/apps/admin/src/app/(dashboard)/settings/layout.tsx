import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { SettingsShell } from "./components/settings-shell";

export default async function SettingsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const cookieStore = await cookies();
  const authCookie = cookieStore.get("auth-store")?.value;

  if (!authCookie) redirect("/login");

  try {
    const { state } = JSON.parse(decodeURIComponent(authCookie));
    const roles: string[] = state?.user?.roles ?? [];
    const permissions: string[] = state?.user?.permissions ?? [];

    const canView =
      roles.includes("super_admin") || permissions.includes("settings.view");

    if (!canView) redirect("/403");
  } catch {
    redirect("/login");
  }

  return <SettingsShell>{children}</SettingsShell>;
}
