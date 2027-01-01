import { familyRoleOptions } from '@fgos/contracts';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { changeRole, removeMember } from '../../../../../../lib/family-actions';
import { loadFamily, loadMembers, loadUser } from '../../../../../../lib/family-api';
import { PostForm } from '../../../../../(post)/post-form';
import { ActionButton } from '../../../../action-button';
import { StreetPage } from '../../../../street-page';

export const metadata: Metadata = { title: 'Op de redactie | Family Gazette' };

export default async function MemberPage(props: {
  params: Promise<{ familyId: string; memberId: string }>;
}) {
  const { familyId, memberId } = await props.params;
  const [family, members, user] = await Promise.all([
    loadFamily(familyId),
    loadMembers(familyId),
    loadUser(),
  ]);
  const member = members.find(({ id }) => id === memberId);
  const manages = family.role === 'family_admin';
  const self = member?.userId === user.id;
  if (!member || (!manages && !self)) notFound();

  return (
    <StreetPage
      title={self ? `Jij bij ${family.name}` : member.displayName}
      text={
        self
          ? 'Als je de familie verlaat, zie je deze straat niet meer. Terugkomen kan met een nieuwe uitnodiging.'
          : `Wat mag ${member.displayName} doen bij ${family.name}?`
      }
      back={{ href: `/families/${family.id}`, label: 'Terug naar de straat' }}
      houses={[0, 1, 2]}
    >
      {manages && (
        <PostForm
          action={changeRole.bind(null, family.id, member.id)}
          submit="Bewaar deze rol"
          initial={{ role: member.role }}
          fields={[]}
          choice={{ name: 'role', legend: 'Rol op de redactie', options: familyRoleOptions }}
        />
      )}
      <ActionButton
        action={removeMember.bind(
          null,
          family.id,
          member.id,
          self ? '/families' : `/families/${family.id}#redactie`,
        )}
        label={self ? 'Verlaat deze familie' : `Haal ${member.displayName} uit de familie`}
      />
    </StreetPage>
  );
}
