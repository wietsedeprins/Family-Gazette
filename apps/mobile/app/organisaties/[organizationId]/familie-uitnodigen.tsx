import {
  alreadyInvitedFamily,
  checkForm,
  createLinkInvitationRequestSchema,
  describeProblem,
  linkScopeOptions,
  managersOnly,
  sentLinkInvitationSchema,
} from '@fgos/contracts';
import { router, useLocalSearchParams } from 'expo-router';
import { Alert, StyleSheet, View } from 'react-native';
import { HouseScreen, Pane } from '../../../components/house-screen';
import { PostForm } from '../../../components/post-form';
import { useSession } from '../../../lib/session';

export default function InviteFamilyScreen() {
  const { residentId, name = 'deze bewoner' } = useLocalSearchParams<{
    residentId: string;
    name?: string;
  }>();
  const { client } = useSession();
  return (
    <HouseScreen
      title={`Wie schrijft er voor ${name}?`}
      text="We sturen een e-mail. De familie beslist zelf, en kan altijd weer stoppen."
      front="brick"
      drawing={
        <View style={styles.window}>
          <Pane waiting width={180} />
        </View>
      }
    >
      <PostForm
        submit="Verstuur de uitnodiging"
        check={(values) =>
          checkForm(createLinkInvitationRequestSchema, values, {
            relationshipLabel: 'Vul in wat deze familie van de bewoner is, zoals kinderen.',
          })
        }
        send={async (body) => {
          const path = `/residents/${encodeURIComponent(residentId)}/link-invitations`;
          const schema = sentLinkInvitationSchema;
          const result = await client.request(path, { method: 'POST', body, schema });
          if (!result.ok) {
            return describeProblem(result.status, { 403: managersOnly, 409: alreadyInvitedFamily });
          }
          if (!result.data.emailSent) {
            Alert.alert(
              'De e-mail vertrok niet',
              'De uitnodiging staat klaar. Stuur ze straks opnieuw.',
            );
          }
          router.back();
          return undefined;
        }}
        fields={[
          { name: 'email', label: 'E-mailadres', keyboardType: 'email-address' },
          { name: 'relationshipLabel', label: 'Wat zijn zij van de bewoner? Zoals kinderen' },
        ]}
        choice={{
          name: 'accessScope',
          legend: 'Wat mag deze familie doen?',
          options: linkScopeOptions,
        }}
      />
    </HouseScreen>
  );
}

const styles = StyleSheet.create({ window: { alignItems: 'center', marginTop: 20 } });
