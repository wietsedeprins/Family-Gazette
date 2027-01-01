import { familyPageSchema } from '@fgos/contracts';
import type { Metadata } from 'next';
import Link from 'next/link';
import { callAsUser } from '../../../../../lib/family-api';
import { previewLinkInvitation } from '../../../../../lib/invitations';
import {
  acceptResident,
  declineResident,
  hangLetterbox,
} from '../../../../../lib/organization-actions';
import { ActionButton } from '../../../../(street)/action-button';
import street from '../../../../(street)/street.module.css';
import { FirstAnAccount, InvitationPage, OtherAccount, Unusable, visitor } from '../../parts';
import { ConsentForm } from './consent-form';

export const metadata: Metadata = {
  title: 'Achter dit raam woont iemand | Family Gazette',
  robots: { index: false },
};

export default async function ResidentInvitationPage(props: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ bedankt?: string }>;
}) {
  const token = decodeURIComponent((await props.params).token);
  if ((await props.searchParams).bedankt !== undefined) {
    return (
      <InvitationPage title="Bedankt voor je antwoord">
        <p className={street.lead}>
          We laten het huis weten dat jullie liever niet meedoen. Er is niets gekoppeld.
        </p>
        <Link href="/">Naar Family Gazette</Link>
      </InvitationPage>
    );
  }
  const [preview, user] = await Promise.all([previewLinkInvitation(token), visitor()]);
  if (!preview.ok) return <Unusable status={preview.status} />;

  const invitation = { kind: 'bewoner', token } as const;
  const { organizationName, siteName, residentName, inviterName, email, accessScope } =
    preview.data;
  const other = user && user.email.toLowerCase() !== email.toLowerCase();
  const own =
    user && !other ? await callAsUser('/families?limit=100', familyPageSchema) : undefined;
  // Only an admin can speak for the family.
  const families = own?.ok ? own.data.items.filter(({ role }) => role === 'family_admin') : [];

  return (
    <InvitationPage title={`Achter dit raam woont ${residentName}`}>
      <p className={street.lead}>
        <strong>{inviterName}</strong> van <strong>{organizationName}</strong> vraagt of jullie
        familie het licht wil aansteken. Dan sturen jullie verhalen en foto’s voor de krant van{' '}
        {residentName}, in {siteName}
        {accessScope === 'content_and_chat' && '. Later kunnen jullie ook chatten'}.
      </p>
      {other ? (
        <OtherAccount invitation={invitation} email={email} user={user} />
      ) : !user ? (
        <FirstAnAccount invitation={invitation} label="Steek het licht aan" />
      ) : families.length === 0 ? (
        <>
          <p>Jullie familie heeft hier nog geen brievenbus. Hang die eerst op, dan kom je terug.</p>
          <form action={hangLetterbox.bind(null, token)}>
            <button type="submit" className={street.button}>
              Hang onze bus op
            </button>
          </form>
        </>
      ) : (
        <ConsentForm
          action={acceptResident.bind(null, token)}
          residentName={residentName}
          organizationName={organizationName}
          families={families.map(({ id, name }) => ({ id, name }))}
        />
      )}
      {!other && (
        <ActionButton action={declineResident.bind(null, token)} label="Nee, liever niet" />
      )}
    </InvitationPage>
  );
}
