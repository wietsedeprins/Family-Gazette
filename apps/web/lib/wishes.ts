import { cookies } from 'next/headers';
import { WISH_COOKIE } from './session-cookies';

const PACKET = 'uitpakken/';

/** The code of the present that somebody is unpacking. */
export async function waitingGift(): Promise<string | undefined> {
  const wish = (await cookies()).get(WISH_COOKIE)?.value;
  return wish?.startsWith(PACKET) ? wish.slice(PACKET.length) : undefined;
}

/** Whether somebody has to sign in because they want to withdraw. */
export const wantsToWithdraw = async (): Promise<boolean> =>
  (await cookies()).get(WISH_COOKIE)?.value === 'herroepen';

/** Where somebody was before we asked who they are. A packet stays, the rest is asked once. */
export async function waitingWish(): Promise<string | undefined> {
  const jar = await cookies();
  const wish = jar.get(WISH_COOKIE)?.value;
  if (wish?.startsWith(PACKET)) return '/cadeau/uitpakken';
  if (wish !== 'geven' && wish !== 'herroepen') return undefined;
  jar.delete(WISH_COOKIE);
  return wish === 'geven' ? '/cadeau/geven' : '/herroepen';
}
