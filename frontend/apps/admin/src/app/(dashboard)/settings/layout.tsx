import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { SettingsShell } from "./components/settings-shell";
import { hasAnySettingsAreaPermission, ALL_SETTINGS_AREA_PREFIXES } from "./settings-access";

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

    // Blanket access (super_admin, or settings.view/settings.manage) still
    // works. On top of that, a role that only has a granular permission for
    // ONE settings page (e.g. just "roles.view", or just an Inventory Setup
    // tab like "inventory.lookups.agents.view") can now enter this section
    // too — individual pages/cards are responsible for hiding what that
    // role isn't allowed to see once inside.
    const canView =
      roles.includes("super_admin") ||
      hasAnySettingsAreaPermission(permissions, ALL_SETTINGS_AREA_PREFIXES);

    if (!canView) redirect("/403");
  } catch {
    redirect("/login");
  }

  return <SettingsShell>{children}</SettingsShell>;
}
