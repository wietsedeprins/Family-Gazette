import type { Prisma } from '@fgos/database';

export interface AuditEvent {
  tenantId?: string;
  /** Absent when someone answers an invitation without signing in. */
  actorUserId?: string;
  action:
    | 'tenant.created'
    | 'tenant.external_ai_changed'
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
    | 'organization.created'
    | 'organization.updated'
    | 'site.created'
    | 'site.updated'
    | 'resident.created'
    | 'resident.updated'
    | 'resident.archived'
    | 'resident_link.invited'
    | 'resident_link.invitation_resent'
    | 'resident_link.invitation_revoked'
    | 'resident_link.declined'
    | 'resident_link.consented'
    | 'resident_link.updated'
    | 'resident_link.revoked'
    | 'message.archived'
    | 'message.restored'
    | 'message.deleted'
    | 'translation.approved'
    | 'layout_suggestion.accepted'
    | 'layout_suggestion.rejected'
    | 'edition.created'
    | 'edition.composed'
    | 'edition.approved'
    | 'edition.cancelled'
    | 'edition.reopened'
    | 'print_order.created'
    | 'print_order.cancelled'
    | 'print_order.progressed'
    | 'print_order.retried'
    | 'print_order.moved'
    | 'print_order.package_opened'
    | 'subscription.chosen'
    | 'subscription.cancelled'
    | 'gift.bought'
    | 'gift.redeemed'
    | 'chat_message.deleted'
    | 'chat_message.reported'
    | 'chat_report.resolved'
    | 'chat_member.blocked'
    | 'chat_member.unblocked'
    | 'staff.sites_changed'
    | 'staff.removed'
    | 'support.started'
    | 'support.viewed'
    | 'support.ended'
    | 'data.export_requested'
    | 'data.export_downloaded'
    | 'account.deletion_requested'
    | 'account.deletion_cancelled'
    | 'session.reuse_detected';
  resourceType:
    | 'tenant'
    | 'membership'
    | 'invitation'
    | 'family'
    | 'family_member'
    | 'recipient'
    | 'organization'
    | 'site'
    | 'message'
    | 'translation'
    | 'layout_suggestion'
    | 'edition'
    | 'print_order'
    | 'gift'
    | 'chat_message'
    | 'resident_link'
    | 'resident_link_invitation'
    | 'support_access'
    | 'data_request'
    | 'session';
  resourceId: string;
  /** No names, addresses or tokens: audit rows outlive the account they describe. */
  metadata?: Record<string, string>;
}

/** Takes the transaction of the change itself, so neither can exist without the other. */
export async function recordAudit(tx: Prisma.TransactionClient, event: AuditEvent): Promise<void> {
  // Not `create`, which reads the row back: it can be in the log of the other side of a link.
  await tx.auditLog.createMany({ data: [event] });
}
