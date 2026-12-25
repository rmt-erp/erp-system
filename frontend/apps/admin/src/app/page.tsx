import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { defaultLandingPath, MAIN_DASHBOARD_PATH } from "@/lib/route-permissions";

export default async function Home() {
  // Users without "dashboard.view" go straight to their department dashboard.
  // The compact `auth-store` cookie carries roles + dashboard.view (see
  // toCompactCookieValue in store/auth.store.ts). No cookie → /dashboard; the
  // proxy sends unauthenticated visitors to /login from there.
  let landing = MAIN_DASHBOARD_PATH;
  try {
    const raw = (await cookies()).get("auth-store")?.value;
    if (raw) {
      const { state } = JSON.parse(decodeURIComponent(raw));
      landing = defaultLandingPath(state?.user?.roles, state?.user?.permissions, state?.user?.department);
    }
  } catch {
    /* unreadable cookie → default */
  }
  redirect(landing);
}