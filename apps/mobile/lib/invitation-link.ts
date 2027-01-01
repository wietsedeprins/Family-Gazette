export type InvitationKind = 'familie' | 'bewoner' | 'team';

/**
 * The invitation in what someone pastes: the link from the e-mail, text around it, or just the
 * code of a family invitation. Our tokens are 32 random bytes in base64url.
 */
export function readInvitation(text: string): { kind: InvitationKind; token: string } | undefined {
  const link = /\/uitnodiging\/(?:(bewoner|team)\/)?([\w-]+)/.exec(text);
  const token = link?.[2] ?? text.trim();
  if (!/^[\w-]{20,128}$/.test(token)) return undefined;
  const kind = link?.[1];
  return { kind: kind === 'bewoner' || kind === 'team' ? kind : 'familie', token };
}
