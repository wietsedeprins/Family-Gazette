import { HousePage, Pane } from './house-page';

export default function NotFound() {
  return (
    <HousePage
      title="Hier woont niemand"
      back={{ href: '/families', label: 'Mijn brievenbussen' }}
      window={<Pane />}
    >
      <p>Deze pagina bestaat niet, of ze is niet voor jou. Kijk eens bij je eigen brievenbussen.</p>
    </HousePage>
  );
}
