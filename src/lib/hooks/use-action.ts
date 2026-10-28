'use client';

import { useCallback, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ApiError } from '../api-client';

/**
 * Runs an async action with pending/error state. On success it refreshes the current server-rendered page, so the
 * data shown always comes from the server rather than being patched up on the client.
 */
export function useAction() {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = useCallback(
    async <T,>(action: () => Promise<T>, options: { refresh?: boolean; onDone?: (result: T) => void } = {}): Promise<T | undefined> => {
      setPending(true);
      setError(null);
      try {
        const result = await action();
        options.onDone?.(result);
        if (options.refresh !== false) router.refresh();
        return result;
      } catch (e) {
        setError(e instanceof ApiError ? e.message : 'Something went wrong. Please try again.');
        return undefined;
      } finally {
        setPending(false);
      }
    },
    [router],
  );

  return { run, pending, error, setError };
}
