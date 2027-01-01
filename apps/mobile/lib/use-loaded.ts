import { describeProblem } from '@fgos/contracts';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import type { ApiClient, ApiResult } from './api-client';
import { useSession } from './session';

/**
 * What a screen shows, loaded again on every visit. Wrap `read` in useCallback. After a refusal
 * nothing stays on the screen, because access may have ended; without an answer it does.
 */
export function useLoaded<T>(read: (client: ApiClient) => Promise<ApiResult<T>>) {
  const { client } = useSession();
  const [data, setData] = useState<T>();
  const [problem, setProblem] = useState<string>();

  const load = useCallback(async () => {
    const result = await read(client);
    if (result.ok) setData(result.data);
    else if (result.status === 403 || result.status === 404) setData(undefined);
    setProblem(result.ok ? undefined : describeProblem(result.status));
  }, [client, read]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );
  return { data, problem, load };
}
