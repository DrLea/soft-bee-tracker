// Same rule as getFullName and private.person_display_name:
// both trimmed name parts, otherwise the email.

export function formatFullName(firstName: string, lastName: string, email: string | null): string {
  const first = firstName.trim();
  const last = lastName.trim();

  if (first && last) {
    return `${first} ${last}`;
  }

  return email ?? `${first} ${last}`.trim();
}

export function signedInLabel(identity: SignedInIdentity, fallback: string): string {
  const displayName = identity.displayName?.trim();

  if (displayName) {
    return displayName;
  }

  const email = identity.email?.trim();

  if (email) {
    return email;
  }

  return fallback;
}

interface SignedInIdentity {
  displayName: string | null;
  email: string | null;
}
