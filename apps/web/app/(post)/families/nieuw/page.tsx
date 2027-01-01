import type { Metadata } from 'next';
import Link from 'next/link';
import { createFamily } from '../../../../lib/actions';
import { PostForm } from '../../post-form';
import { Postcard } from '../../postcard';

export const metadata: Metadata = { title: 'Nieuwe brievenbus | Family Gazette' };

export default function NewFamilyPage() {
  return (
    <Postcard
      title="Hang een nieuwe bus op"
      text="De naam komt op de bus, en later bovenaan jullie krant."
    >
      <PostForm
        action={createFamily}
        submit="Hang de bus op"
        choice={{
          name: 'type',
          legend: 'Voor wie is de bus?',
          options: [
            { value: 'consumer', label: 'Onze familie' },
            { value: 'care_organization', label: 'Een woonzorgorganisatie' },
          ],
        }}
        fields={[{ name: 'name', label: 'Naam op de bus, zoals Familie Peeters' }]}
      >
        <Link href="/families">Naar mijn brievenbussen</Link>
      </PostForm>
    </Postcard>
  );
}
