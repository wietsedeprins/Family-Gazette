import {
  familySchema,
  type InvitationPreview,
  invitationPreviewSchema,
  type LinkInvitationPreview,
  linkInvitationPreviewSchema,
  organizationPageSchema,
  type StaffInvitationPreview,
  staffInvitationPreviewSchema,
  tenantSchema,
} from '@fgos/contracts';
import { cookies, headers } from 'next/headers';
import type { ZodType } from 'zod';
import { type ApiResult, callApi } from './api';
import { ACCESS_COOKIE, INVITATION_COOKIE } from './session-cookies';

/** To write along in a family, to write to a resident, or to work for an organization. */
const kinds = ['familie', 'bewoner', 'team'] as const;
export interface Invitation {
  kind: (typeof kinds)[number];
  token: string;
}

export function invitationPath({ kind, token }: Invitation): string {
  const code = encodeURIComponent(token);
  return kind === 'familie' ? `/uitnodiging/${code}` : `/uitnodiging/${kind}/${code}`;
}

async function preview<T>(path: string, token: string, schema: ZodType<T>): Promise<ApiResult<T>> {
  return callApi(path, {
    method: 'POST',
    body: { token },
    forwardedFor: (await headers()).get('x-forwarded-for'),
    schema,
  });
}

export const previewInvitation = (token: string): Promise<ApiResult<InvitationPreview>> =>
  preview('/family-invitations/preview', token, invitationPreviewSchema);
export const previewLinkInvitation = (token: string): Promise<ApiResult<LinkInvitationPreview>> =>
  preview('/link-invitations/preview', token, linkInvitationPreviewSchema);
export const previewStaffInvitation = (token: string): Promise<ApiResult<StaffInvitationPreview>> =>
  preview('/invitations/preview', token, staffInvitationPreviewSchema);

/** The invitation someone is answering while they make an account or log in. */
export async function waitingInvitation(): Promise<Invitation | undefined> {
  const [name, token] = (await cookies()).get(INVITATION_COOKIE)?.value.split('/') ?? [];
  const kind = kinds.find((known) => known === name);
  return kind && token ? { kind, token } : undefined;
}

/** For whom that invitation is, and what comes after the account. */
export async function pendingInvitation(): Promise<{ email: string; then: string } | undefined> {
  const invitation = await waitingInvitation();
  if (!invitation) return undefined;
  if (invitation.kind === 'bewoner') {
    const result = await previewLinkInvitation(invitation.token);
    if (!result.ok) return undefined;
    const { email, residentName } = result.data;
    return { email, then: `je kunt antwoorden over ${residentName}` };
  }
  if (invitation.kind === 'team') {
    const result = await previewStaffInvitation(invitation.token);
    if (!result.ok) return undefined;
    return { email: result.data.email, then: `je hoort bij ${result.data.organizationName}` };
  }
  const result = await previewInvitation(invitation.token);
  if (!result.ok) return undefined;
  return { email: result.data.email, then: `je hoort bij ${result.data.familyName}` };
}

/** Uses the invitation and says where to go next, or back to what went wrong. */
export async function acceptInvitation(invitation: Invitation): Promise<string> {
  const jar = await cookies();
  const accessToken = jar.get(ACCESS_COOKIE)?.value;
  const { kind, token } = invitation;
  // Writing to a resident asks for more than a yes, so that happens on the page itself.
  if (kind === 'bewoner') return invitationPath(invitation);
  const options = { method: 'POST', body: { token }, accessToken } as const;
  const failed = `${invitationPath(invitation)}?mislukt=1`;
  jar.delete(INVITATION_COOKIE);

  if (kind === 'familie') {
    const result = await callApi('/family-invitations/accept', {
      ...options,
      schema: familySchema,
    });
    if (result.ok) return `/families/${result.data.id}`;
    return result.status === 409 ? '/families' : failed;
  }
  const result = await callApi('/invitations/accept', { ...options, schema: tenantSchema });
  if (!result.ok) return result.status === 409 ? '/families' : failed;
  const organizations = await callApi('/organizations?limit=100', {
    accessToken,
    schema: organizationPageSchema,
  });
  const own =
    organizations.ok &&
    organizations.data.items.find(({ tenantId }) => tenantId === result.data.id);
  return own ? `/organisaties/${own.id}` : '/families';
}
