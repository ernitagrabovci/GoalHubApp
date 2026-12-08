import { request } from '@/lib/api/client';

/**
 * A short-lived signed URL that signs the user into the web session and opens
 * the Paddle checkout page. Card details are entered inside Paddle's own
 * checkout — the app only embeds it, so no card data ever reaches GoalHub.
 * This endpoint is not subscription-gated: an unpaid club is who needs it.
 */
export function getCheckoutSessionUrl(
  token: string,
  plan?: 'pro' | 'enterprise',
  signal?: AbortSignal,
) {
  const query = plan ? `?plan=${encodeURIComponent(plan)}` : '';
  return request<{ url: string }>(`/subscription/checkout-session${query}`, {
    token,
    signal,
  });
}
