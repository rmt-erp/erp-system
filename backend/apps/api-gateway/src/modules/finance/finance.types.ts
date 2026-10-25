/** Minimal view of the authenticated user (what JwtStrategy.validate returns). */
export interface FinanceActor {
  id: string;
  email?: string;
  firstName?: string;
  lastName?: string;
  roles?: string[];
}

export function actorName(actor?: FinanceActor | null): string | null {
  if (!actor) return null;
  const full = [actor.firstName, actor.lastName].filter(Boolean).join(' ').trim();
  return full || actor.email || null;
}
