import { API_URL, REQUEST_TIMEOUT_MS } from '@/lib/api/config';
import { ApiError, toApiError } from '@/lib/api/errors';
import type { FieldErrors } from '@/lib/api/types';

type Method = 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';

type RequestOptions = {
  method?: Method;
  body?: unknown;
  token?: string | null;
  signal?: AbortSignal;
};

type ErrorBody = { message?: string; errors?: FieldErrors };

/** The root navigator owns the single 402 reaction (send the admin to plans). */
let paymentRequiredHandler: (() => void) | null = null;
let paymentHandlerFiredAt = 0;

export function setPaymentRequiredHandler(handler: (() => void) | null) {
  paymentRequiredHandler = handler;
}

/** Many gated calls can 402 at once; only the first navigation should fire. */
function firePaymentRequired() {
  if (!paymentRequiredHandler) return;
  const now = Date.now();
  if (now - paymentHandlerFiredAt < 1500) return;
  paymentHandlerFiredAt = now;
  paymentRequiredHandler();
}

/**
 * Single JSON entry point for the API. Attaches the bearer token when given,
 * aborts after the timeout, and turns any non-2xx into an `ApiError`.
 */
export async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { method = 'GET', body, token, signal } = options;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  if (signal) {
    if (signal.aborted) controller.abort();
    else signal.addEventListener('abort', () => controller.abort(), { once: true });
  }

  // FormData must go out untouched: fetch sets its own multipart boundary, and
  // an explicit Content-Type would strip that boundary and break the upload.
  const isFormData = typeof FormData !== 'undefined' && body instanceof FormData;

  let response: Response;
  try {
    response = await fetch(`${API_URL}${path}`, {
      method,
      headers: {
        Accept: 'application/json',
        ...(body !== undefined && !isFormData ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: isFormData ? body : body !== undefined ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
  } catch (error) {
    throw toApiError(error);
  } finally {
    clearTimeout(timeout);
  }

  const text = await response.text();
  let data: unknown = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
  }

  if (!response.ok) {
    const errorBody = (data ?? {}) as ErrorBody;
    /* 402 is the backend's subscription paywall — surface it as a paywall, not
       a generic failure, and let the root navigator open the plan picker. */
    if (response.status === 402) {
      firePaymentRequired();
      throw new ApiError(
        'Abonimi ka skaduar ose nuk është aktiv. Zgjidh një plan për të vazhduar.',
        402,
        errorBody.errors,
      );
    }
    /* A role denial is the user's cue, not a server fault; give it copy they
       can act on instead of Laravel's "This action is unauthorized." */
    const message =
      response.status === 403
        ? 'Nuk ke leje për këtë faqe. Kontakto administratorin.'
        : errorBody.message || `Request failed (${response.status}).`;
    throw new ApiError(message, response.status, errorBody.errors);
  }

  return data as T;
}
