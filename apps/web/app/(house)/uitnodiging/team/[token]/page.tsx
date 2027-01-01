import type { Metadata } from 'next';
import { answerInvitation } from '../../../../../lib/family-actions';
import { previewStaffInvitation } from '../../../../../lib/invitations';
import street from '../../../../(street)/street.module.css';
import { FirstAnAccount, InvitationPage, OtherAccount, Unusable, visitor } from '../../parts';

export const metadata: Metadata = {
  title: 'Je bent uitgenodigd | Family Gazette',
  robots: { index: false },
};

const list = new Intl.ListFormat('nl-BE', { type: 'conjunction' });

export default async function StaffInvitationPage(props: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ mislukt?: string }>;
}) {
  const token = decodeURIComponent((await props.params).token);
  const failed = (await props.searchParams).mislukt !== undefined;
  const [preview, user] = await Promise.all([previewStaffInvitation(token), visitor()]);
  if (!preview.ok) return <Unusable status={preview.status} />;

  const invitation = { kind: 'team', token } as const;
  const { organizationName, inviterName, email, siteNames } = preview.data;
  const other = user && user.email.toLowerCase() !== email.toLowerCase();
  return (
    <InvitationPage title="Kom je mee licht maken?" families={3}>
      <p className={street.lead}>
        <strong>{inviterName}</strong> nodigt je uit om voor <strong>{organizationName}</strong> te
        werken
        {siteNames.length > 0 ? `, in ${list.format(siteNames)}` : ', in alle huizen'}. Je ziet er
        voor welke bewoners een familie schrijft.
      </p>
      {failed && !other && <p role="alert">Het lukte net niet. Probeer het nog eens.</p>}
      {other ? (
        <OtherAccount invitation={invitation} email={email} user={user} />
      ) : user ? (
        <form action={answerInvitation.bind(null, invitation)}>
          <button type="submit" className={street.button}>
            Ik kom erbij
          </button>
        </form>
      ) : (
        <FirstAnAccount invitation={invitation} label="Ik kom erbij" />
      )}
    </InvitationPage>
  );
}
