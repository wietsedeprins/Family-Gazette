import { describeReaders, firstChatPage } from '@fgos/contracts';
import { neighbourIndex } from '@fgos/design';
import type { Metadata } from 'next';
import Link from 'next/link';
import { loadChat, loadOpenReports, loadRoom } from '../../../../../lib/chat-api';
import { loadLimits } from '../../../../../lib/content-api';
import { loadFamily, loadMembers, loadUser } from '../../../../../lib/family-api';
import { AcrossTop } from '../../../across';
import styles from '../../../across.module.css';
import { Chat } from '../../../chat';

export const metadata: Metadata = { title: 'Over de straat | Family Gazette' };

const FACES = 6;

export default async function AcrossTheStreet(props: { params: Promise<{ familyId: string }> }) {
  const family = await loadFamily((await props.params).familyId);
  const manages = family.role === 'family_admin';
  const [user, members, limits, room, reports] = await Promise.all([
    loadUser(),
    loadMembers(family.id),
    loadLimits(family.id),
    loadRoom(family.id),
    manages ? loadOpenReports(family.id) : undefined,
  ]);
  const history = await loadChat(room.id, firstChatPage(room));
  const open = reports?.items.length ?? 0;

  return (
    <Chat userId={user.id} familyName={family.name} limits={limits} start={{ room, history }}>
      <AcrossTop
        title="Over de straat"
        back={{ href: `/families/${family.id}`, label: 'Terug naar de straat' }}
      >
        <div className={styles.readers}>
          <span className={styles.faces} aria-hidden="true">
            {members.slice(0, FACES).map(({ userId }) => (
              <span key={userId}>
                <img
                  src={`/drawings/neighbour-${neighbourIndex(userId)}-lit.svg`}
                  width={126}
                  height={120}
                  alt=""
                />
              </span>
            ))}
          </span>
          <p>{describeReaders(members.length)}</p>
        </div>
        {manages && (
          <p>
            <Link href={`/families/${family.id}/over-de-straat/meldingen`}>
              {open > 0 ? `Meldingen (${open})` : 'Meldingen'}
            </Link>
          </p>
        )}
      </AcrossTop>
    </Chat>
  );
}
