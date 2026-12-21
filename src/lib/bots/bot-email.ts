// the address the new bot dialog suggests: the owner's, plus a suffix on the first part:
// manager+bot@softbee.dev
export function buildDefaultBotEmail(ownerEmail: string): string {
  const { localPart, domain } = splitEmail(ownerEmail.toLowerCase());

  return `${localPart}+${DEFAULT_SUFFIX}@${domain}`;
}

function splitEmail(email: string): EmailParts {
  const separator = email.lastIndexOf('@');

  return { localPart: email.slice(0, separator), domain: email.slice(separator + 1) };
}

const DEFAULT_SUFFIX = 'bot';

interface EmailParts {
  localPart: string;
  domain: string;
}
