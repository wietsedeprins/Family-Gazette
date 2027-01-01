import {
  alreadyInvited,
  checkForm,
  createFamilyInvitationRequestSchema,
  describeProblem,
  familyRoleOptions,
  sentFamilyInvitationSchema,
} from '@fgos/contracts';
import { router, useLocalSearchParams } from 'expo-router';
import { Alert } from 'react-native';
import { PostForm } from '../../../components/post-form';
import { StreetScreen } from '../../../components/street-screen';
import { useSession } from '../../../lib/session';

export default function InviteScreen() {
  const { familyId } = useLocalSearchParams<{ familyId: string }>();
  const { client } = useSession();
  return (
    <StreetScreen
      title="Wie schrijft er mee?"
      text="We sturen een e-mail met een uitnodiging. Die blijft 7 dagen geldig."
      houses={[0, 1, 2]}
    >
      <PostForm
        submit="Verstuur de uitnodiging"
        check={(values) => checkForm(createFamilyInvitationRequestSchema, values)}
        send={async (body) => {
          const path = `/families/${encodeURIComponent(familyId)}/invitations`;
          const schema = sentFamilyInvitationSchema;
          const result = await client.request(path, { method: 'POST', body, schema });
          if (!result.ok) return describeProblem(result.status, { 409: alreadyInvited });
          if (!result.data.emailSent) {
            Alert.alert(
              'De e-mail vertrok niet',
              'De uitnodiging staat klaar. Stuur ze straks opnieuw.',
            );
          }
          router.back();
          return undefined;
        }}
        fields={[{ name: 'email', label: 'E-mailadres', keyboardType: 'email-address' }]}
        choice={{ name: 'role', legend: 'Wat mag deze persoon doen?', options: familyRoleOptions }}
      />
    </StreetScreen>
  );
}
