import * as auth from '@/lib/api/auth';
import { ApiError } from '@/lib/api/errors';
import type { SessionResponse } from '@/lib/api/types';
import { getGoogleIdToken } from '@/lib/google-signin';

/**
 * The native Google flow both auth screens share. Like the web's single
 * /google/redirect endpoint, one flow covers both cases: an existing email
 * signs in, a new one creates the account (login → 404 → signup, with a 409
 * on signup meaning the email exists after all, so login again).
 * Returns null when the account picker was cancelled.
 */
export type GoogleAuthResult = { session: SessionResponse; isNewAccount: boolean };

export async function signInWithGoogle(): Promise<GoogleAuthResult | null> {
  const credential = await getGoogleIdToken();
  if (!credential) return null;

  let session: SessionResponse;
  let isNewAccount = false;
  try {
    session = await auth.googleLogin(credential);
  } catch (loginError) {
    if (!(loginError instanceof ApiError) || loginError.status !== 404) throw loginError;
    try {
      session = await auth.googleSignup(credential);
      isNewAccount = true;
    } catch (signupError) {
      if (!(signupError instanceof ApiError) || signupError.status !== 409) throw signupError;
      session = await auth.googleLogin(credential);
    }
  }

  return { session, isNewAccount };
}
