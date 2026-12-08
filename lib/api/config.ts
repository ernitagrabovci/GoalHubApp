const DEFAULT_API_URL = 'https://app.goalhub-eu.com/api/v1';

/**
 * Base URL for the versioned API. Override per-environment with
 * `EXPO_PUBLIC_API_URL` (inlined at build time — restart to pick up changes).
 */
export const API_URL = (process.env.EXPO_PUBLIC_API_URL ?? DEFAULT_API_URL).replace(/\/+$/, '');

/** How long a request may run before it is aborted. */
export const REQUEST_TIMEOUT_MS = 15000;

/**
 * Public Google OAuth client IDs (not secrets — safe to embed). The web client
 * ID is the `serverClientId` the native SDK requests an ID token against, so
 * the token's `aud` is the web client. The iOS ID is only needed on iOS builds.
 * Both can be overridden per build with EXPO_PUBLIC_* env vars.
 */
export const GOOGLE_WEB_CLIENT_ID =
  process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID ??
  '130495017737-uputhuqtbjp0hcu5v96jl7aiqk2eqot9.apps.googleusercontent.com';

export const GOOGLE_IOS_CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID ?? '';
