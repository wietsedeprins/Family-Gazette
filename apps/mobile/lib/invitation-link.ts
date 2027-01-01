/**
 * The token from what someone pastes: the link from the e-mail, text around it, or just the code.
 * Our tokens are 32 random bytes in base64url.
 */
export function invitationToken(text: string): string | undefined {
  const fromLink = /\/uitnodiging\/([\w-]+)/.exec(text)?.[1];
  const token = fromLink ?? text.trim();
  return /^[\w-]{20,128}$/.test(token) ? token : undefined;
}
