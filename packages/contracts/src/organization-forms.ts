import { z } from 'zod';
import { checkForm, type FormCheck } from './forms.js';
import {
  consentGiverSchema,
  type CreateResidentRequest,
  createResidentRequestSchema,
  createSiteRequestSchema,
  createStaffInvitationRequestSchema,
  type FamilyLink,
  type LinkInvitation,
  type LinkScope,
  type Resident,
  setStaffSitesRequestSchema,
  type Site,
  type SiteRole,
  type StaffInvitation,
  type StaffMember,
  updateOrganizationRequestSchema,
} from './organizations.js';
import type { TenantRole } from './tenancy.js';

/** Dutch texts and forms of the organization portal, for the website and the app. */
const day = new Intl.DateTimeFormat('nl-BE', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'Europe/Brussels',
});
export const describeDay = (moment: string): string => day.format(new Date(moment));

/** What is behind the window of a resident. */
export function describeLight({
  linkedFamilyCount: families,
  openInvitationCount: open,
}: Pick<Resident, 'linkedFamilyCount' | 'openInvitationCount'>): string {
  if (families > 0) return families === 1 ? '1 familie' : `${families} families`;
  return open > 0 ? 'Wacht op antwoord' : 'Nog geen familie';
}

export const describeRoom = (room: string | null): string | undefined =>
  room ? `Kamer ${room}` : undefined;

export function describeConsent({ displayName, consent }: Resident): {
  who: string;
  noted: string;
} {
  return {
    who:
      consent.givenBy === 'resident'
        ? `${displayName} vroeg dit zelf`
        : `Een vertegenwoordiger van ${displayName} vroeg dit`,
    noted: `Genoteerd door ${consent.recordedByName} op ${describeDay(consent.recordedAt)}`,
  };
}

export const consentGiverOptions = (name = 'De bewoner') => [
  { value: '', label: 'Kies een antwoord' },
  { value: 'resident', label: `${name} zelf` },
  { value: 'representative', label: 'Iemand die in naam van de bewoner spreekt' },
];

export const describePrint = (organizationMayPrint: boolean): string =>
  organizationMayPrint ? 'Mag in huis gedrukt worden' : 'Niet in huis drukken';

export const linkScopeOptions: { value: LinkScope; label: string }[] = [
  { value: 'content', label: 'Verhalen en foto’s sturen' },
  { value: 'content_and_chat', label: 'Verhalen en foto’s sturen, en later ook chatten' },
];

export function describeEndedLink({ revokedAt, revokedSide }: FamilyLink): string {
  const side = revokedSide === 'family' ? 'door de familie' : 'door het huis';
  return revokedAt ? `Gestopt ${side} op ${describeDay(revokedAt)}` : 'Gestopt';
}

export const describeLinkAnswer = ({ status }: LinkInvitation): string | undefined =>
  status === 'declined' ? 'Wil liever niet meedoen' : undefined;

/** On the letterbox of an organization, said to the person who works there. */
export const describeOwnWork = (role: TenantRole): string =>
  role === 'owner' || role === 'admin' ? 'Jij beheert alle huizen' : 'Jij werkt hier mee';

const siteRoleTexts: Record<SiteRole, string> = {
  site_manager: 'Beheert',
  site_staff: 'Ziet',
};
export const describeSiteRole = (role: SiteRole, siteName: string): string =>
  `${siteRoleTexts[role]} ${siteName}`;

export function describeStaff({ role, sites }: StaffMember | StaffInvitation): string {
  if (role === 'owner' || role === 'admin') return 'Beheert alle huizen';
  if (sites.length === 0) return 'Heeft nog geen huis';
  return sites.map((site) => describeSiteRole(site.role, site.siteName)).join(', ');
}

export const siteRoleOptions: { value: SiteRole | 'none'; label: string }[] = [
  { value: 'none', label: 'Geen toegang' },
  { value: 'site_staff', label: 'Ziet de bewoners' },
  { value: 'site_manager', label: 'Beheert de bewoners en hun families' },
];

export const staffRoleOptions = [
  { value: 'care_staff', label: 'Werkt in de huizen die ik hieronder kies' },
  { value: 'admin', label: 'Beheert alle huizen en collega’s' },
];

export const alreadyInvitedFamily =
  'Dit adres heeft al een uitnodiging voor deze bewoner. Die kun je opnieuw sturen.';
export const alreadyStaff =
  'Deze collega werkt hier al of heeft al een uitnodiging. Die kun je opnieuw sturen.';
export const siteNotEmpty =
  'Hier wonen nog mensen, of iemand heeft dit huis net gewijzigd. Geef de bewoners eerst een ander huis.';
export const lastOwner =
  'Een organisatie heeft altijd een eigenaar nodig. Deze persoon is de laatste.';
export const managersOnly = 'Hiervoor heb je meer toegang nodig. Vraag het een beheerder.';
export const alreadyLinked = 'Jullie familie schrijft al voor deze bewoner.';

const text = z.string().default('');

/** A form has one text per field; the API has the address as a whole. */
const siteFormSchema = z
  .object({
    name: text,
    line1: text,
    line2: text,
    postalCode: text,
    city: text,
    region: text,
    countryCode: z.string().default('BE'),
  })
  .transform(({ name, ...address }, ctx) => {
    const result = createSiteRequestSchema.safeParse({ name, address });
    if (result.success) return result.data;
    for (const { path, message } of result.error.issues) {
      ctx.addIssue({ code: 'custom', path: path.slice(-1), message });
    }
    return z.NEVER;
  });

export const checkSiteForm = (values: unknown) =>
  checkForm(siteFormSchema, values, { name: 'Vul de naam van het huis in, hoogstens 80 tekens.' });

export function siteFormValues({ name, address }: Site): Record<string, string> {
  return { name, ...address };
}

const residentFormSchema = z.object({
  siteId: text,
  displayName: text,
  room: text.transform((room) => room.trim() || null),
  locale: z.string().default('nl-BE'),
  deliveryMode: z.string().default('print'),
});

const residentMessages = {
  displayName: 'Vul een naam in, hoogstens 80 tekens.',
  room: 'Gebruik hoogstens 20 tekens.',
  siteId: 'Kies in welk huis deze persoon woont.',
  consentGivenBy: 'Noteer wie om de krant vroeg. Zonder die toestemming kan het niet.',
};

export const checkResidentForm = (values: unknown): FormCheck<CreateResidentRequest> =>
  checkForm(
    createResidentRequestSchema,
    residentFormSchema.extend({ consentGivenBy: text }).parse(values),
    residentMessages,
  );

/** Changing details leaves the consent alone: that has a date and a name of its own. */
export const checkResidentChangeForm = (values: unknown) =>
  checkForm(
    createResidentRequestSchema.omit({ consentGivenBy: true }),
    residentFormSchema.parse(values),
    residentMessages,
  );

export const checkConsentForm = (values: unknown) =>
  checkForm(z.object({ consentGivenBy: consentGiverSchema }), values, residentMessages);

export function residentFormValues(resident: Resident): Record<string, string> {
  const { siteId, displayName, room, locale, deliveryMode } = resident;
  return { siteId, displayName, room: room ?? '', locale, deliveryMode };
}

/** A form has one list per site, named `site-<id>`; the API wants only the sites with access. */
export const siteField = (siteId: string): string => `site-${siteId}`;

function chosenSites(values: Record<string, string>) {
  return Object.entries(values)
    .filter(([name, role]) => name.startsWith('site-') && role !== 'none')
    .map(([name, role]) => ({ siteId: name.slice('site-'.length), role }));
}

export const checkStaffSitesForm = (values: Record<string, string>) =>
  checkForm(setStaffSitesRequestSchema, { sites: chosenSites(values) });

export function checkStaffInvitationForm(values: Record<string, string>) {
  const { email = '', role } = values;
  const sites = role === 'care_staff' ? chosenSites(values) : [];
  return checkForm(
    createStaffInvitationRequestSchema,
    { email, role, sites },
    { sites: 'Geef deze collega toegang tot minstens één huis.' },
  );
}

const organizationFormSchema = z.object({
  legalName: text,
  registrationNumber: text,
  billingEmail: text,
});

export function checkOrganizationForm(values: unknown, updatedAt: string) {
  const { legalName, registrationNumber, billingEmail } = organizationFormSchema.parse(values);
  return checkForm(
    updateOrganizationRequestSchema,
    {
      legalName,
      registrationNumber: registrationNumber.trim() || null,
      billingEmail: billingEmail.trim() || null,
      updatedAt,
    },
    {
      legalName: 'Vul de naam van de organisatie in, hoogstens 120 tekens.',
      registrationNumber: 'Gebruik hoogstens 40 tekens.',
      billingEmail: 'Vul een geldig e-mailadres in, of laat dit leeg.',
    },
  );
}
