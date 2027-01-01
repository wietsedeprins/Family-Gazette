import { familySchema, type InvitationPreview, invitationPreviewSchema } from '@fgos/contracts';
import { cookies, headers } from 'next/headers';
import { type ApiResult, callApi } from './api';
import { ACCESS_COOKIE, INVITATION_COOKIE } from './session-cookies';

export async function previewInvitation(token: string): Promise<ApiResult<InvitationPreview>> {
  return callApi('/family-invitations/preview', {
    method: 'POST',
    body: { token },
    forwardedFor: (await headers()).get('x-forwarded-for'),
    schema: invitationPreviewSchema,
  });
}

/** The invitation someone is answering while they make an account or log in. */
export async function pendingInvitation(): Promise<InvitationPreview | undefined> {
  const token = (await cookies()).get(INVITATION_COOKIE)?.value;
  const result = token ? await previewInvitation(token) : undefined;
  return result?.ok ? result.data : undefined;
}

/** Uses the invitation and says where to go next: the family, or back to what went wrong. */
export async function acceptInvitation(token: string): Promise<string> {
  const jar = await cookies();
  const result = await callApi('/family-invitations/accept', {
    method: 'POST',
    body: { token },
    accessToken: jar.get(ACCESS_COOKIE)?.value,
    schema: familySchema,
  });
  jar.delete(INVITATION_COOKIE);
  if (result.ok) return `/families/${result.data.id}`;
  if (result.status === 409) return '/families';
  return `/uitnodiging/${encodeURIComponent(token)}?mislukt=1`;
}
