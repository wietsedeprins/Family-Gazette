import Constants from 'expo-constants';
import * as SecureStore from 'expo-secure-store';
import { createContext, type ReactNode, useContext, useEffect, useMemo, useState } from 'react';
import { ApiClient } from './api-client';

const KEY = 'refresh-token';

const store = {
  load: () => SecureStore.getItemAsync(KEY),
  save: (token: string) =>
    SecureStore.setItemAsync(KEY, token, {
      keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
    }),
  clear: () => SecureStore.deleteItemAsync(KEY),
};

/** During development the API runs on the computer that also serves the app to the phone. */
function apiUrl(): string {
  const configured = process.env.EXPO_PUBLIC_API_URL;
  if (configured) return configured;
  const computer = Constants.expoConfig?.hostUri?.split(':')[0] ?? 'localhost';
  return `http://${computer}:3001`;
}

interface Session {
  signedIn: boolean;
  client: ApiClient;
  setSignedIn(value: boolean): void;
}

const SessionContext = createContext<Session | undefined>(undefined);

export function useSession(): Session {
  const session = useContext(SessionContext);
  if (!session) throw new Error('useSession needs a SessionProvider');
  return session;
}

/** Shows nothing until the keychain has answered, so the wrong screen never flashes by. */
export function SessionProvider({ children }: { children: ReactNode }) {
  const [signedIn, setSignedIn] = useState<boolean>();
  const client = useMemo(() => new ApiClient(apiUrl(), store, () => setSignedIn(false)), []);

  useEffect(() => {
    client.hasSession().then(setSignedIn, () => setSignedIn(false));
  }, [client]);

  const session = useMemo(
    () => (signedIn === undefined ? undefined : { signedIn, client, setSignedIn }),
    [signedIn, client],
  );
  return session && <SessionContext value={session}>{children}</SessionContext>;
}
