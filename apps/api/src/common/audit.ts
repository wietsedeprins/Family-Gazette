import type { Prisma } from '@fgos/database';

interface AuditEvent {
  tenantId?: string;
  actorUserId: string;
  action:
    | 'tenant.created'
    | 'membership.role_changed'
    | 'invitation.created'
    | 'invitation.accepted'
    | 'invitation.resent'
    | 'invitation.revoked'
    | 'family.created'
    | 'family.updated'
    | 'family_member.role_changed'
    | 'family_member.removed'
    | 'recipient.created'
    | 'recipient.updated'
    | 'recipient.archived'
    | 'session.reuse_detected';
  resourceType:
    'tenant' | 'membership' | 'invitation' | 'family' | 'family_member' | 'recipient' | 'session';
  resourceId: string;
  /** No names, addresses or tokens: audit rows outlive the account they describe. */
  metadata?: Record<string, string>;
}

/** Takes the transaction of the change itself, so neither can exist without the other. */
export async function recordAudit(tx: Prisma.TransactionClient, event: AuditEvent): Promise<void> {
  await tx.auditLog.create({ data: event });
}
