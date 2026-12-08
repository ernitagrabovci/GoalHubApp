import type { ApiClub } from '@/lib/api/types';

/** The subscription verdict arrives at the top level of the auth payload. */
export type SubscriptionSnapshot = {
  subscription_active?: boolean | null;
  has_subscription?: boolean | null;
  club?: ApiClub | null;
  user?: { role?: string } | null;
};

/**
 * Whether logging in should land on the plan picker.
 *
 * The prompt belongs to the club's first subscription only: before the club
 * has ever paid, a lapsed trial sends every role to the paywall. Once Paddle
 * holds the card, renewal is automatic, so a lapsed monthly charge must not
 * throw the user back to the plans (the 402 handler still covers a server
 * that actually denies access).
 *
 * A missing verdict (an older backend) fails open; the 402 handler still
 * catches a lapsed administrator on the first gated request.
 */
export function needsSubscription(
  snapshot: SubscriptionSnapshot | null | undefined,
): boolean {
  const verdict = snapshot?.subscription_active ?? snapshot?.club?.subscription_active;
  const hasSubscription = snapshot?.has_subscription === true;
  return verdict === false && !hasSubscription;
}

/**
 * Mirrors the web's finishLogin/finishGoogle rule: an administrator whose
 * club is not `active` (a fresh trial, or never paid) is taken to the plan
 * page after signing in — and, like the web's /setup/payment, has to complete
 * a payment before the app opens.
 */
export function needsPaymentSetup(
  snapshot: SubscriptionSnapshot | null | undefined,
): boolean {
  return (
    snapshot?.user?.role === 'administrator' &&
    (!snapshot?.club || snapshot.club.subscription_status !== 'active')
  );
}

/**
 * Where a finished sign-in lands, matching the web:
 *  - a lapsed club with no card yet → the plan page, locked;
 *  - a new account or an un-activated administrator club → the plan page,
 *    locked — first signup must pay before the app opens (the web's
 *    /setup/payment has no exit);
 *  - everyone else → home.
 */
export type PostAuthLanding = 'home' | 'plans-locked';

export function postAuthLanding(
  snapshot: SubscriptionSnapshot | null | undefined,
  options?: { isNewAccount?: boolean },
): PostAuthLanding {
  if (needsSubscription(snapshot)) return 'plans-locked';
  if (options?.isNewAccount || needsPaymentSetup(snapshot)) return 'plans-locked';
  return 'home';
}
