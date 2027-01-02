import { describePeriod } from './edition-forms.js';
import type { Edition } from './editions.js';
import type {
  PrintOrder,
  ProductionGroup,
  ProductionOrder,
  ShippingAddress,
  ReportProgressRequest,
} from './printing.js';

/** Dutch texts of the platform, where a gazette leaves on paper. For the website and the app. */
type Publication = Pick<Edition, 'publicationType' | 'periodStart' | 'periodEnd'>;

/** 'de krant van januari 2027', to use inside a sentence. */
export function publicationName(edition: Publication): string {
  const period = describePeriod(edition);
  const days = `${period.charAt(0).toLowerCase()}${period.slice(1)}`;
  return edition.publicationType === 'yearbook'
    ? `het jaarboek van ${days}`
    : `de krant van ${days}`;
}
const capitalise = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

const dayOf = new Intl.DateTimeFormat('nl-BE', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  timeZone: 'Europe/Brussels',
});
const day = (moment: string) => dayOf.format(new Date(moment));

const headlines: Record<PrintOrder['status'], string> = {
  queued: 'staat klaar op het perron',
  submitted: 'staat klaar op het perron',
  printing: 'wordt gedrukt',
  printed: 'is gedrukt',
  shipped: 'is vertrokken',
  delivered: 'is aangekomen',
  failed: 'heeft wat vertraging',
  cancelled: 'blijft thuis',
};
export const printHeadline = (order: Publication & Pick<PrintOrder, 'status'>): string =>
  `${capitalise(publicationName(order))} ${headlines[order.status]}`;

export const copiesText = (copies: number): string =>
  copies === 1 ? 'één exemplaar' : `${copies} exemplaren`;

/** 'Eén exemplaar voor Oma Jeanne, bestelling 1044.' */
export const describeOrder = ({
  copies,
  number,
  recipient,
}: Pick<PrintOrder, 'copies' | 'number' | 'recipient'>): string =>
  `${copiesText(copies).replace('éé', 'Eé')} voor ${recipient.displayName}, bestelling ${number}.`;

export interface PrintStop {
  label: string;
  /** When it happened, or what to expect. */
  when: string;
  state: 'passed' | 'here' | 'ahead';
}

/** At which of the four signs the gazette is. */
const stopOf: Record<PrintOrder['status'], number> = {
  queued: 0,
  submitted: 0,
  printing: 1,
  printed: 1,
  shipped: 2,
  delivered: 3,
  failed: 0,
  cancelled: 0,
};

/** The signs along the track, from the order to the letterbox. None for a cancelled order. */
export function printStops(
  order: Pick<
    PrintOrder,
    'status' | 'createdAt' | 'printedAt' | 'shippedAt' | 'deliveredAt' | 'recipient'
  >,
): PrintStop[] {
  const { status, createdAt, printedAt, shippedAt, deliveredAt, recipient } = order;
  if (status === 'cancelled') return [];
  const here = status === 'failed' && printedAt ? 1 : stopOf[status];
  const moments = [
    ['Besteld', day(createdAt), ''],
    ['Gedrukt', printedAt && day(printedAt), status === 'printing' ? 'de pers draait' : 'straks'],
    ['Onderweg', shippedAt && `sinds ${day(shippedAt)}`, 'straks'],
    [`In de bus bij ${recipient.displayName}`, deliveredAt && day(deliveredAt), 'nog even geduld'],
  ] as const;
  return moments.map(([label, when, expected], at) => ({
    label,
    // A printer can skip a step, and then nobody knows when that was.
    when: when ?? (at < here ? 'klaar' : expected),
    state: at < here || status === 'delivered' ? 'passed' : at === here ? 'here' : 'ahead',
  }));
}

/** Whether something can still happen to it without the person who looks. */
export const isTravelling = ({ status }: Pick<PrintOrder, 'status'>): boolean =>
  !['delivered', 'cancelled', 'failed'].includes(status);

/** One line for an address, without the name. */
export const addressLine = (address: ShippingAddress): string =>
  [
    address.line1,
    address.line2,
    `${address.postalCode} ${address.city}`,
    address.region,
    address.countryCode === 'BE' ? '' : address.countryCode,
  ]
    .filter((part) => part !== '')
    .join(', ');

export const printOrderProblems: Record<number, string> = {
  400: 'Kies voor wie de afdruk is, en tussen 1 en 20 exemplaren.',
  403: 'Alleen wie de krant samenstelt, kan dit.',
  409: 'Dit lukte niet, want er is intussen iets veranderd. Kijk nog eens.',
  429: 'Dat waren veel bestellingen na elkaar. Probeer het straks opnieuw.',
};

/** The board of the printing house. */
export const productionGroupNames: Record<ProductionGroup, string> = {
  to_print: 'Te drukken',
  printing: 'Wordt gedrukt',
  printed: 'Gedrukt',
  shipped: 'Onderweg',
  delivered: 'Geleverd',
  failed: 'Mislukt',
};
export const productionGroups = Object.keys(productionGroupNames) as ProductionGroup[];

export function productionGroupOf(status: ProductionOrder['status']): ProductionGroup | undefined {
  if (status === 'cancelled') return undefined;
  return status === 'queued' || status === 'submitted' ? 'to_print' : status;
}

export const printerNames: Record<ProductionOrder['provider'], string> = {
  mock: 'Proefdrukker',
  in_house: 'Eigen drukkerij',
  external: 'Externe drukker',
};

export const printFailureTexts: Record<NonNullable<ProductionOrder['failure']>, string> = {
  unavailable: 'De drukker antwoordde niet.',
  rejected: 'De drukker weigerde de bestelling.',
  invalid: 'Het bestand voor de drukker ontbreekt of is beschadigd.',
};

export const progressLabels: Record<ReportProgressRequest['status'], string> = {
  printing: 'Start met drukken',
  printed: 'Klaar met drukken',
  shipped: 'Is verstuurd',
  delivered: 'Is geleverd',
};

export const productionProblems: Record<number, string> = {
  400: 'Dit adres of deze code kunnen we niet lezen. Een link begint met https://.',
  404: 'Deze bestelling is er niet meer.',
  409: 'Dit lukte niet, want er is intussen iets veranderd. Kijk nog eens.',
};
