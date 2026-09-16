// ── @mention parsing ─────────────────────────────────────────────────────────
// Shared between ItineraryCommentService (day-accordion + costing-sheet
// threads) and BookingCommentService (booking discussion thread) so both
// surfaces resolve "@handle" the same way and stay in sync with the
// mention-aware composer on the frontend (MentionTextarea.tsx), which
// inserts handles built by the exact same slug rules as buildMentionHandles
// below.
//
// There's no `username` column on the User entity (see libs/auth
// User.entity.ts — just email/firstName/lastName), so a "handle" is derived
// on the fly from a user's name/email rather than stored. Two handles are
// generated per user so either style of typing resolves:
//   - "firstname.lastname" (e.g. "@john.doe")
//   - the email's local part (e.g. "@jdoe" for jdoe@agency.com)

/** Matches "@word" where word is letters/digits/._- (2-50 chars) — mirrors
 *  the character set MentionTextarea allows when building a handle so a
 *  mention typed via the picker always round-trips back to a match here. */
const MENTION_RE = /@([a-zA-Z0-9._-]{2,50})/g;

/** Every distinct @handle found in a block of free text, lowercased, in order of first appearance. */
export function extractMentionHandles(text: string | null | undefined): string[] {
  if (!text) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const match of text.matchAll(MENTION_RE)) {
    const handle = match[1].toLowerCase();
    if (!seen.has(handle)) {
      seen.add(handle);
      out.push(handle);
    }
  }
  return out;
}

/** The handle(s) a given user can be mentioned by — see module doc above. */
export function buildMentionHandles(user: { firstName?: string | null; lastName?: string | null; email?: string | null }): string[] {
  const handles = new Set<string>();
  const first = (user.firstName ?? '').trim().toLowerCase().replace(/\s+/g, '');
  const last = (user.lastName ?? '').trim().toLowerCase().replace(/\s+/g, '');
  if (first && last) handles.add(`${first}.${last}`);
  if (first && !last) handles.add(first);
  const emailLocal = (user.email ?? '').split('@')[0]?.toLowerCase().trim();
  if (emailLocal) handles.add(emailLocal);
  return [...handles];
}