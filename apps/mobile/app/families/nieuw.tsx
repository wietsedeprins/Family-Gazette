import {
  checkForm,
  createTenantRequestSchema,
  describeProblem,
  tenantSchema,
} from '@fgos/contracts';
import { router, useLocalSearchParams } from 'expo-router';
import { PostScreen } from '../../components/post-screen';
import { Postcard } from '../../components/postcard';
import { useSession } from '../../lib/session';

export default function NewFamilyScreen() {
  const { client } = useSession();
  // Someone who needs a family to answer an invitation goes back to it.
  const { terug } = useLocalSearchParams<{ terug?: string }>();
  const back = () => (terug ? router.back() : router.dismissTo('/families'));
  return (
    <PostScreen>
      <Postcard
        title="Hang een nieuwe bus op"
        submit="Hang de bus op"
        check={(values) => checkForm(createTenantRequestSchema, values)}
        send={async (body) => {
          const options = { method: 'POST', body, schema: tenantSchema } as const;
          const result = await client.request('/tenants', options);
          if (!result.ok) return describeProblem(result.status);
          back();
          return undefined;
        }}
        choice={{
          name: 'type',
          legend: 'Voor wie is de bus?',
          options: [
            { value: 'consumer', label: 'Onze familie' },
            { value: 'care_organization', label: 'Een woonzorgorganisatie' },
          ],
        }}
        fields={[{ name: 'name', label: 'Naam op de bus, zoals Familie Peeters' }]}
        other={{ label: terug ? 'Terug' : 'Naar mijn brievenbussen', onPress: back }}
      />
    </PostScreen>
  );
}
