/**
 * When a user has NOT connected their own Gmail (Profile → Send email as me), their email goes out
 * through the shared company mailbox (the SMTP_* settings) instead. So the recipient can still tell who
 * it is from — and so their reply reaches the right person — the email is sent with the user's name as the
 * display name and the user's own address as Reply-To.
 *
 * Returns nothing for a user who HAS connected Gmail (the email already goes out from their own address),
 * or when there is no user (system emails keep the company defaults).
 */
export interface SenderLike {
  name?: string | null;
  firstName?: string | null;
  lastName?: string | null;
  email?: string | null;
}

export function sharedSenderIdentity(
  user: SenderLike | null | undefined,
  hasOwnGmail: boolean,
): { fromName?: string; replyTo?: string } {
  if (hasOwnGmail || !user) return {};
  const name = (user.name ?? [user.firstName, user.lastName].filter(Boolean).join(' ')).trim();
  const email = user.email?.trim();
  return {
    ...(name ? { fromName: name } : {}),
    ...(email ? { replyTo: email } : {}),
  };
}