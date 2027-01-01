import { describeProblem, ownFamilyRoleDescriptions, userSchema } from '@fgos/contracts';
import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import Link from 'next/link';
import { switchAccount } from '../../../../lib/actions';
import { callApi } from '../../../../lib/api';
import { answerInvitation } from '../../../../lib/family-actions';
import { previewInvitation } from '../../../../lib/invitations';
import { ACCESS_COOKIE } from '../../../../lib/session-cookies';
import { House, StreetHeader } from '../../street-page';
import styles from '../../street.module.css';

export const metadata: Metadata = {
  title: 'Je bent uitgenodigd | Family Gazette',
  robots: { index: false },
};

export default async function InvitationPage(props: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ mislukt?: string }>;
}) {
  const token = decodeURIComponent((await props.params).token);
  const failed = (await props.searchParams).mislukt !== undefined;
  const accessToken = (await cookies()).get(ACCESS_COOKIE)?.value;
  const [invitation, me] = await Promise.all([
    previewInvitation(token),
    accessToken ? callApi('/me', { accessToken, schema: userSchema }) : undefined,
  ]);
  const user = me?.ok ? me.data : undefined;

  return (
    <main className={styles.page}>
      <div className={styles.sky}>
        <StreetHeader />
        <div className={styles.welcome}>
          <h1>
            {invitation.ok ? 'Kom je in onze straat schrijven?' : 'Deze uitnodiging werkt niet'}
          </h1>
          <div className={styles.neighbours}>
            {[0, 1, 2].map((house) => (
              <House key={house} index={house} />
            ))}
          </div>
        </div>
      </div>
      <div className={styles.newsroom}>
        <div className={styles.column}>
          {!invitation.ok ? (
            <>
              <p className={styles.lead}>
                {invitation.status === undefined || invitation.status === 429
                  ? describeProblem(invitation.status)
                  : 'Ze is al gebruikt, ingetrokken of ouder dan 7 dagen. Vraag een nieuwe aan wie je uitnodigde.'}
              </p>
              <Link href="/families" className={styles.button}>
                Naar mijn brievenbussen
              </Link>
            </>
          ) : (
            <>
              <p className={styles.lead}>
                <strong>{invitation.data.inviterName}</strong> nodigt je uit bij{' '}
                <strong>{invitation.data.familyName}</strong>.{' '}
                {ownFamilyRoleDescriptions[invitation.data.role]}.
              </p>
              {user && user.email.toLowerCase() !== invitation.data.email.toLowerCase() ? (
                <>
                  <p role={failed ? 'alert' : undefined}>
                    Deze uitnodiging is voor {invitation.data.email}, en jij bent ingelogd als{' '}
                    {user.email}.
                  </p>
                  <form action={switchAccount.bind(null, { kind: 'familie', token })}>
                    <button type="submit" className={styles.button}>
                      Ga verder met een ander account
                    </button>
                  </form>
                </>
              ) : (
                <>
                  {failed && <p role="alert">Het lukte net niet. Probeer het nog eens.</p>}
                  <form
                    action={answerInvitation.bind(null, { kind: 'familie', token })}
                    className={styles.answers}
                  >
                    <button type="submit" className={styles.button}>
                      {invitation.data.role === 'reader' ? 'Ik lees mee' : 'Ik schrijf mee'}
                    </button>
                    {!user && (
                      <button type="submit" name="account" value="bestaand" className={styles.link}>
                        Ik heb al een account
                      </button>
                    )}
                  </form>
                </>
              )}
            </>
          )}
        </div>
      </div>
    </main>
  );
}
