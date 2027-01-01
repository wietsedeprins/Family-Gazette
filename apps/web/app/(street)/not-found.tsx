import { StreetPage } from './street-page';

export default function NotFound() {
  return (
    <StreetPage
      title="Hier woont niemand"
      back={{ href: '/families', label: 'Mijn brievenbussen' }}
      houses={[undefined]}
    >
      <p>Deze pagina bestaat niet, of ze is niet voor jou. Kijk eens bij je eigen brievenbussen.</p>
    </StreetPage>
  );
}
