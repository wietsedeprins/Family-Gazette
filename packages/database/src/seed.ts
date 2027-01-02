import { loadEnv } from '@fgos/config';
import { addMonths } from '@fgos/domain';
import { hash } from '@node-rs/argon2';
import { createDatabase } from './index.js';

const env = loadEnv();
if (env.NODE_ENV === 'production') throw new Error('The demo seed must not run in production.');

const PASSWORD = 'ochtendronde-demo';

const users = [
  { email: 'lotte@demo.local', displayName: 'Lotte Peeters' },
  { email: 'karim@demo.local', displayName: 'Karim Peeters' },
  { email: 'jeanne@demo.local', displayName: 'Jeanne Peeters' },
  { email: 'sofie@demo.local', displayName: 'Sofie De Smet' },
  { email: 'amir@demo.local', displayName: 'Amir Haddad' },
  { email: 'drukker@demo.local', displayName: 'Nora Van Dijck' },
  { email: 'beheer@demo.local', displayName: 'Wout Claes' },
  { email: 'weg@demo.local', displayName: 'Uitgeschakeld account', status: 'disabled' },
];

const tenants = [
  {
    tenant: { name: 'Familie Peeters', slug: 'demo-familie', tenantType: 'consumer' },
    roles: {
      'lotte@demo.local': 'owner',
      'karim@demo.local': 'editor',
      'jeanne@demo.local': 'viewer',
    },
  },
  {
    tenant: { name: 'Huize Linde', slug: 'demo-woonzorg', tenantType: 'care_organization' },
    roles: {
      'sofie@demo.local': 'owner',
      'lotte@demo.local': 'care_staff',
      'amir@demo.local': 'care_staff',
    },
  },
  {
    // The company itself. An editor sees the orders of every family, an owner runs the platform.
    tenant: { name: 'Family Gazette', slug: 'demo-drukkerij', tenantType: 'platform' },
    roles: { 'beheer@demo.local': 'owner', 'drukker@demo.local': 'editor' },
  },
];

const familyRoles: Record<string, string> = {
  'lotte@demo.local': 'family_admin',
  'karim@demo.local': 'editor',
  'jeanne@demo.local': 'reader',
};

const recipients = [
  {
    displayName: 'Oma Jeanne',
    postalName: 'Jeanne Peeters',
    addressLine1: 'Lindestraat 12',
    postalCode: '9000',
    city: 'Gent',
  },
  {
    displayName: 'Opa Marcel',
    postalName: 'Marcel Dubois',
    addressLine1: 'Rue des Fleurs 8',
    postalCode: '4000',
    city: 'Liège',
    preferredLocale: 'fr-BE',
    deliveryMode: 'both',
  },
  { displayName: 'Tante Rosa', preferredLocale: 'en-GB', deliveryMode: 'digital' },
];

const messages = [
  {
    author: 'karim@demo.local',
    daysAgo: 9,
    messageType: 'memory',
    status: 'submitted',
    body: 'Weet je nog, oma, die zomer dat we met z’n allen in één tent in De Panne sliepen? Ik vond de haringen terug in de garage.',
  },
  {
    author: 'lotte@demo.local',
    daysAgo: 5,
    messageType: 'pet',
    status: 'submitted',
    body: 'Poes Mosterd heeft de vensterbank veroverd. De planten zijn verhuisd.',
  },
  {
    author: 'karim@demo.local',
    daysAgo: 2,
    messageType: 'birthday',
    status: 'submitted',
    body: 'Opa Marcel wordt 82! Er komt taart, en hij mag zelf kiezen welke.',
  },
  {
    author: 'lotte@demo.local',
    daysAgo: 0,
    messageType: 'family_update',
    status: 'draft',
    body: 'We hebben eindelijk de sleutel van',
  },
];

/** In the French of Opa Marcel: one approved, one still machine work, and one not asked for yet. */
const translations = [
  {
    of: 'Weet je nog, oma,',
    translatedBody:
      'Tu te souviens, mamie, de cet été où nous dormions tous dans une seule tente à La Panne ? J’ai retrouvé les piquets dans le garage.',
    approvedBy: 'karim@demo.local',
  },
  {
    of: 'Poes Mosterd',
    translatedBody: 'Moutarde le chat a conquis l’appui de fenêtre. Les plantes ont déménagé.',
  },
];

const chat = [
  { author: 'karim@demo.local', hoursAgo: 30, body: 'Wie haalt oma zondag op?' },
  { author: 'lotte@demo.local', hoursAgo: 29, body: 'Ik! Dan rijden we langs de zee.' },
  { author: 'karim@demo.local', hoursAgo: 3, body: 'Neem een sjaal mee. Het waait daar nogal.' },
  { author: 'karim@demo.local', hoursAgo: 2, body: 'En handdoeken. Voor de hond, niet voor oma.' },
];

const sites = [
  {
    name: 'Lindehof',
    address: { line1: 'Lindestraat 40', postalCode: '9000', city: 'Gent', countryCode: 'BE' },
    staff: { 'lotte@demo.local': 'site_staff' },
    residents: [
      ['Jeanne Peeters', '12'],
      ['Georges Wauters', '14'],
      ['Maria Claes', '15'],
      ['Achiel De Backer', '17'],
    ],
  },
  {
    name: 'Ter Beke',
    address: { line1: 'Molenstraat 3', postalCode: '9300', city: 'Aalst', countryCode: 'BE' },
    staff: { 'amir@demo.local': 'site_manager' },
    residents: [
      ['Simone Maes', '3'],
      ['Roger Smets', '5'],
    ],
  },
] as const;

const db = createDatabase(env.DATABASE_URL);
try {
  // Idempotent: a second run leaves the same accounts and keeps what was changed in them.
  const passwordHash = await hash(PASSWORD);
  const ids = new Map<string, string>();
  const idOf = (email: string) => {
    const id = ids.get(email);
    if (!id) throw new Error(`The seed has no user ${email}`);
    return id;
  };
  for (const user of users) {
    const { id } = await db.user.upsert({
      where: { email: user.email },
      update: {},
      create: { ...user, passwordHash },
    });
    ids.set(user.email, id);
  }
  for (const { tenant, roles } of tenants) {
    const { id: tenantId } = await db.tenant.upsert({
      where: { slug: tenant.slug },
      update: {},
      create: tenant,
    });
    for (const [email, role] of Object.entries(roles)) {
      const userId = idOf(email);
      await db.tenantMembership.upsert({
        where: { tenantId_userId: { tenantId, userId } },
        update: {},
        create: { tenantId, userId, role },
      });
    }
    if (tenant.tenantType !== 'consumer') continue;

    const createdBy = idOf('lotte@demo.local');
    // The migration may already have made this family out of a Sprint 1 account.
    const { id: familyId } = await db.family.upsert({
      where: { tenantId_slug: { tenantId, slug: tenant.slug } },
      update: {},
      create: { tenantId, slug: tenant.slug, name: tenant.name, createdBy },
    });
    for (const [email, role] of Object.entries(familyRoles)) {
      const userId = idOf(email);
      await db.familyMember.upsert({
        where: { familyId_userId: { familyId, userId } },
        update: {},
        create: { familyId, userId, role, joinedAt: new Date() },
      });
    }
    await seedSubscription(tenantId, familyId, createdBy);
    await seedChat(familyId, idOf);
    if ((await db.recipient.count({ where: { familyId } })) === 0) {
      await db.recipient.createMany({
        data: recipients.map((r) => ({ tenantId, familyId, ...r })),
      });
    }
    if ((await db.message.count({ where: { familyId } })) === 0) {
      await db.message.createMany({
        data: messages.map(({ author, daysAgo, ...message }) => {
          const writtenAt = new Date(Date.now() - daysAgo * 24 * 60 * 60 * 1000);
          return {
            ...message,
            tenantId,
            familyId,
            authorId: idOf(author),
            createdAt: writtenAt,
            submittedAt: message.status === 'submitted' ? writtenAt : null,
          };
        }),
      });
    }
    await seedTranslations(familyId, idOf);
  }
  await seedOrganization(idOf);
  console.log(`Seed complete: ${users.length} users, ${tenants.length} tenants`);
} finally {
  await db.$disconnect();
}

/** Also fills in the messages that an earlier version of this seed made. */
async function seedTranslations(familyId: string, idOf: (email: string) => string): Promise<void> {
  if ((await db.messageTranslation.count({ where: { messages: { familyId } } })) > 0) return;
  const now = new Date();
  for (const { of, translatedBody, approvedBy } of translations) {
    const message = await db.message.findFirst({
      where: { familyId, status: 'submitted', deletedAt: null, body: { startsWith: of } },
    });
    if (!message) continue;
    await db.messageTranslation.create({
      data: {
        messageId: message.id,
        locale: 'fr-BE',
        version: 1,
        status: 'ready',
        translatedBody,
        sourceLocale: message.sourceLocale,
        sourceBody: message.body,
        provider: 'demo',
        providerVersion: '1',
        requestedBy: idOf('karim@demo.local'),
        completedAt: now,
        ...(approvedBy && {
          reviewStatus: 'approved',
          reviewedBy: idOf(approvedBy),
          reviewedAt: now,
        }),
      },
    });
  }
}

/** The largest plan, as if Lotte had paid for it, so every part of the product can be tried. */
async function seedSubscription(tenantId: string, familyId: string, paidBy: string): Promise<void> {
  // Who cancelled it, or chose another plan, wanted that.
  if ((await db.subscription.count({ where: { familyId } })) > 0) return;
  const now = new Date();
  await db.subscription.create({
    data: {
      tenantId,
      familyId,
      paidBy,
      planCode: 'hele-familie',
      status: 'active',
      billingInterval: 'month',
      // Only the pretended payment company knows this customer.
      provider: 'mock',
      providerCustomerId: 'mock-customer-demo',
      currentPeriodStart: now,
      currentPeriodEnd: addMonths(now, 1),
      periodAmountMinor: 2_495,
      anchorDay: now.getUTCDate(),
    },
  });
}

/** A short conversation in which Lotte still has the last messages to read. */
async function seedChat(familyId: string, idOf: (email: string) => string): Promise<void> {
  const room = await db.chatRoom.upsert({
    where: { familyId },
    update: {},
    create: { familyId },
  });
  if (room.lastRevision > 0) return;
  await db.chatMessage.createMany({
    data: chat.map(({ author, hoursAgo, body }, index) => ({
      roomId: room.id,
      authorId: idOf(author),
      body,
      sequence: index + 1,
      revision: index + 1,
      createdAt: new Date(Date.now() - hoursAgo * 60 * 60 * 1000),
    })),
  });
  await db.chatRoom.update({ where: { id: room.id }, data: { lastRevision: chat.length } });
  await db.chatRoomMember.create({
    data: { roomId: room.id, userId: idOf('lotte@demo.local'), lastReadSequence: 2 },
  });
}

/** Two sites with residents, and Familie Peeters already linked to one of them. */
async function seedOrganization(idOf: (email: string) => string): Promise<void> {
  const tenant = await db.tenant.findUniqueOrThrow({ where: { slug: 'demo-woonzorg' } });
  const { id: organizationId } = await db.organization.upsert({
    where: { tenantId: tenant.id },
    update: {},
    create: { tenantId: tenant.id, legalName: tenant.name },
  });
  if ((await db.organizationSite.count({ where: { organizationId } })) > 0) return;

  const now = new Date();
  const sofie = idOf('sofie@demo.local');
  for (const { name, address, staff, residents } of sites) {
    const { id: siteId } = await db.organizationSite.create({
      data: { organizationId, name, address },
    });
    for (const [email, role] of Object.entries(staff)) {
      const member = await db.tenantMembership.findUniqueOrThrow({
        where: { tenantId_userId: { tenantId: tenant.id, userId: idOf(email) } },
      });
      await db.siteStaff.create({ data: { siteId, membershipId: member.id, role } });
    }
    await db.recipient.createMany({
      data: residents.map(([displayName, room]) => ({
        tenantId: tenant.id,
        organizationId,
        siteId,
        displayName,
        room,
        consentGivenBy: 'resident',
        consentRecordedAt: now,
        consentRecordedBy: sofie,
      })),
    });
  }

  const jeanne = await db.recipient.findFirstOrThrow({
    where: { organizationId, displayName: 'Jeanne Peeters' },
  });
  const family = await db.family.findFirstOrThrow({
    where: { slug: 'demo-familie', tenants: { slug: 'demo-familie' } },
  });
  await db.residentFamilyLink.create({
    data: {
      recipientId: jeanne.id,
      familyId: family.id,
      relationshipLabel: 'Haar kinderen',
      organizationMayPrint: true,
      consentedBy: idOf('lotte@demo.local'),
      consentedAt: now,
      consentVersion: '2027-01',
    },
  });
}
