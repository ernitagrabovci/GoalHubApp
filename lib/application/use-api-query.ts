import { useRouter } from 'expo-router';
import { useEffect, useState, type DependencyList } from 'react';

import { ApiError } from '@/lib/api/errors';
import { useSession } from '@/lib/session';

type ApiQueryOptions = {
  enabled?: boolean;
  errorMessage?: string;
};

type QueryState<T> = {
  key: string;
  data: T | null;
  error: string | null;
};

/**
 * Loads one API resource for a screen: aborts on unmount or dependency change,
 * sends a 401 through sign-out, and exposes loading/error beside the data.
 * `deps` works like a useEffect dependency list and must list everything the
 * fetcher reads.
 */
export function useApiQuery<T>(
  fetcher: (signal: AbortSignal) => Promise<T>,
  deps: DependencyList,
  options: ApiQueryOptions = {},
): { data: T | null; loading: boolean; error: string | null } {
  const router = useRouter();
  const { signOut } = useSession();
  const { enabled = true, errorMessage = 'Nuk mund të ngarkohet.' } = options;
  const key = JSON.stringify(deps);
  const [state, setState] = useState<QueryState<T> | null>(null);

  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();

    fetcher(controller.signal)
      .then((data) => {
        if (controller.signal.aborted) return;
        setState({ key, data, error: null });
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        if (err instanceof ApiError && err.status === 401) {
          signOut();
          router.replace('/login');
          return;
        }
        setState({
          key,
          data: null,
          error:
            err instanceof ApiError && err.status === 0
              ? 'Nuk mund të lidhemi me serverin. Kontrollo lidhjen.'
              : errorMessage,
        });
      });

    return () => controller.abort();
    // `key` replaces the dependency list; the fetcher reads the same values.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, enabled, signOut, router, errorMessage]);

  return {
    data: state?.data ?? null,
    loading: enabled && (state === null || state.key !== key),
    error: state && state.key === key ? state.error : null,
  };
}
