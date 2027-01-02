'use client';

import { useSyncExternalStore } from 'react';

const listen = (changed: () => void) => {
  addEventListener('hashchange', changed);
  return () => removeEventListener('hashchange', changed);
};
const read = () => location.hash.slice(1);

/** Comes after the # of the address, which a browser sends to nobody, so no log can hold it. */
export function MailedToken() {
  const token = useSyncExternalStore(listen, read, () => '');
  return <input type="hidden" name="token" value={token} />;
}
