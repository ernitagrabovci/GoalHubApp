import { request } from '@/lib/api/client';
import type {
  LoginResponse,
  MeResponse,
  MessageResponse,
  ProfileResponse,
  SessionResponse,
} from '@/lib/api/types';

/**
 * Password login. A 2FA account answers with a challenge instead of a token —
 * call `challengeTwoFactor` with the returned token to finish signing in.
 */
export function login(email: string, password: string) {
  return request<LoginResponse>('/auth/login', {
    method: 'POST',
    body: { email, password },
  });
}

/**
 * Self-service administrator signup — creates the account and a 14-day-trial
 * club, then answers with a session like login. The backend requires the email
 * to be lowercase, so the caller normalises it before sending.
 */
export function signup(input: { name: string; email: string; password: string; clubName: string }) {
  return request<SessionResponse>('/auth/signup', {
    method: 'POST',
    body: {
      name: input.name,
      email: input.email,
      password: input.password,
      club_name: input.clubName,
    },
  });
}

/** Exchange a valid TOTP or recovery code for a session token. */
export function challengeTwoFactor(challengeToken: string, code: string) {
  return request<SessionResponse>('/auth/two-factor/challenge', {
    method: 'POST',
    body: { challenge_token: challengeToken, code },
  });
}

/**
 * Google native sign-in. `credential` is a Google ID token (JWT). `login`
 * answers 404 for an unknown email; `signup` answers 409 when that email
 * already exists. The caller falls back between them (see `app/login.tsx`).
 */
export function googleLogin(credential: string) {
  return request<SessionResponse>('/auth/google/login', {
    method: 'POST',
    body: { credential },
  });
}

export function googleSignup(credential: string) {
  return request<SessionResponse>('/auth/google/signup', {
    method: 'POST',
    body: { credential },
  });
}

export function me(token: string) {
  return request<MeResponse>('/auth/me', { token });
}

export function logout(token: string) {
  return request<MessageResponse>('/auth/logout', { method: 'POST', token });
}

export function forgotPassword(email: string) {
  return request<MessageResponse>('/auth/forgot-password', {
    method: 'POST',
    body: { email },
  });
}

export function changePassword(token: string, currentPassword: string, password: string) {
  return request<MessageResponse>('/auth/change-password', {
    method: 'POST',
    token,
    body: {
      current_password: currentPassword,
      password,
      password_confirmation: password,
    },
  });
}

export function updateProfile(token: string, name: string, language?: 'sq' | 'en') {
  return request<ProfileResponse>('/profile', {
    method: 'PATCH',
    token,
    body: language ? { name, language } : { name },
  });
}

export function updateEmail(token: string, email: string, password: string) {
  return request<ProfileResponse>('/profile/email', {
    method: 'PATCH',
    token,
    body: { email, password },
  });
}
