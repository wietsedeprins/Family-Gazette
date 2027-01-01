import { describeProblem, userSchema, type User } from '@fgos/contracts';
import { cookies } from 'next/headers';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { switchAccount } from '../../../lib/actions';
import { callApi } from '../../../lib/api';
import { answerInvitation } from '../../../lib/family-actions';
import type { Invitation } from '../../../lib/invitations';
import { ACCESS_COOKIE } from '../../../lib/session-cookies';
import { StreetHeader } from '../../(street)/street-page';
import street from '../../(street)/street.module.css';
import { Pane } from '../house-page';
import styles from '../house.module.css';

/** Who is logged in, without asking a visitor to log in. */
export async function visitor(): Promise<User | undefined> {
  const accessToken = (await cookies()).get(ACCESS_COOKIE)?.value;
  const me = accessToken ? await callApi('/me', { accessToken, schema: userSchema }) : undefined;
  return me?.ok ? me.data : undefined;
}

export function InvitationPage(props: { title: string; families?: number; children: ReactNode }) {
  return (
    <main className={street.page}>
      <div className={styles.sky}>
        <StreetHeader />
        <div className={`${styles.inner} ${styles.askTitle}`}>
          <h1>{props.title}</h1>
        </div>
      </div>
      <div className={styles.ask}>
        <Pane families={props.families ?? 0} />
      </div>
      <div className={`${street.sheet} ${styles.desk}`}>
        <div className={street.column}>{props.children}</div>
      </div>
    </main>
  );
}

export function Unusable({ status }: { status: number | undefined }) {
  return (
    <InvitationPage title="Deze uitnodiging werkt niet">
      <p className={street.lead}>
        {status === undefined || status === 429
          ? describeProblem(status)
          : 'Ze is al beantwoord, ingetrokken of ouder dan 7 dagen. Vraag een nieuwe aan wie je uitnodigde.'}
      </p>
      <Link href="/families" className={street.button}>
        Naar mijn brievenbussen
      </Link>
    </InvitationPage>
  );
}

/** For whoever is logged in with another address than the one that was invited. */
export function OtherAccount(props: { invitation: Invitation; email: string; user: User }) {
  return (
    <>
      <p>
        Deze uitnodiging is voor {props.email}, en jij bent ingelogd als {props.user.email}.
      </p>
      <form action={switchAccount.bind(null, props.invitation)}>
        <button type="submit" className={street.button}>
          Ga verder met een ander account
        </button>
      </form>
    </>
  );
}

export function FirstAnAccount({ invitation, label }: { invitation: Invitation; label: string }) {
  return (
    <form action={answerInvitation.bind(null, invitation)} className={street.answers}>
      <button type="submit" className={street.button}>
        {label}
      </button>
      <button type="submit" name="account" value="bestaand" className={street.link}>
        Ik heb al een account
      </button>
    </form>
  );
}
