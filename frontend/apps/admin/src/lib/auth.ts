import { apiClient } from "@/lib/api/client";
import { useAuthStore, AuthUser } from "@/store/auth.store";

export interface LoginCredentials {
  email: string;
  password: string;
}

export interface AuthResponse {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  user: {
    id: string;
    email: string;
    firstName: string;
    lastName: string;
    avatarUrl: string | null;
    roles: string[];
  };
}

export type UserProfile = AuthUser;

export async function login(
  credentials: LoginCredentials,
): Promise<AuthResponse> {
  const { data } = await apiClient.post<AuthResponse>(
    "/auth/login",
    credentials,
  );
  return data;
}

export async function getProfile(): Promise<UserProfile> {
  const { data } = await apiClient.get<UserProfile>("/auth/profile");
  return data;
}

export async function refreshTokens(
  refreshToken: string,
): Promise<AuthResponse> {
  const { data } = await apiClient.post<AuthResponse>("/auth/refresh", {
    refreshToken,
  });
  return data;
}

/**
 * Called right after login succeeds.
 * 1. Stores access + refresh tokens in cookies
 * 2. Fetches /auth/profile to get full permissions list
 * 3. Hydrates the Zustand store (which also syncs to cookie for middleware)
 */
export async function setAuthCookies(tokens: AuthResponse): Promise<void> {
  const expires = new Date(Date.now() + tokens.expiresIn * 1000).toUTCString();

  // Store raw tokens for apiClient interceptor
  document.cookie = `token=${tokens.accessToken}; path=/; expires=${expires}`;
  document.cookie = `refreshToken=${tokens.refreshToken}; path=/; max-age=${7 * 24 * 60 * 60}`;

  // Fetch profile (apiClient interceptor picks up the token cookie above)
  try {
    const profile = await getProfile();
    useAuthStore.getState().setUser(profile);
  } catch {
    // Fallback: store basic user info without permissions
    useAuthStore.getState().setUser({
      ...tokens.user,
      permissions: [],
    });
  }
}

export function clearAuthCookies(): void {
  const expired = "expires=Thu, 01 Jan 1970 00:00:00 GMT";
  document.cookie = `token=; path=/; ${expired}`;
  document.cookie = `refreshToken=; path=/; ${expired}`;
  document.cookie = `auth-store=; path=/; ${expired}`;
  useAuthStore.getState().clearUser();
}

export function getTokenFromCookie(): string | null {
  if (typeof document === "undefined") return null;
  const match = document.cookie.match(/(?:^|; )token=([^;]*)/);
  return match ? match[1] : null;
}
