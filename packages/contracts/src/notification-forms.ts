import type { NotificationKind } from './notifications.js';

/** One bell in the belfry, in Dutch. */
export const notificationBells: readonly {
  kind: NotificationKind;
  title: string;
  text: string;
}[] = [
  {
    kind: 'closing',
    title: 'De krant sluit bijna',
    text: 'Drie dagen ervoor, als je nog niets schreef',
  },
  { kind: 'birthdays', title: 'Iemand is jarig', text: 'Op de dag zelf, om 9 uur' },
  {
    kind: 'messages',
    title: 'Nieuw aan de waslijn',
    text: 'Een bericht of foto van je familie',
  },
  { kind: 'chat', title: 'Nieuw in de chat', text: 'Wie er schreef, niet wat er staat' },
  { kind: 'gazette', title: 'De krant is klaar', text: 'En wanneer ze onderweg is' },
];

export const ringingText = 'Tussen 21 en 8 uur blijft het stil.';
