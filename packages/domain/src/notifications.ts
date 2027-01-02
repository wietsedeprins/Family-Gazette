export const NOTIFICATION_QUEUE = 'notifications';

/** What somebody can hear about. Each of them can be switched off. */
export const notificationKinds = ['closing', 'birthdays', 'messages', 'chat', 'gazette'] as const;
export type NotificationKind = (typeof notificationKinds)[number];
export type NotificationPreferences = Record<NotificationKind, boolean>;

/** The chat can be busy, so it only rings for whoever asks for it. */
export const defaultNotificationPreferences: NotificationPreferences = {
  closing: true,
  birthdays: true,
  messages: true,
  chat: false,
  gazette: true,
};

/** No phone rings before the first hour, nor from the last one on, where the family lives. */
export const ringingHours = { from: 8, until: 21 } as const;

export const hourIn = (timeZone: string, now: Date): number =>
  Number(
    new Intl.DateTimeFormat('en', { timeZone, hour: 'numeric', hourCycle: 'h23' }).format(now),
  );

export function mayRing(timeZone: string, now: Date): boolean {
  const hour = hourIn(timeZone, now);
  return hour >= ringingHours.from && hour < ringingHours.until;
}
