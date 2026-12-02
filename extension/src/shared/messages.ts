export const extensionMessages = {
  unavailable: 'Could not reach the extension. Reload it and try again.',
  sessionRejected: 'Could not save the session. Log in again.',
  logoutFailed: 'Could not log out of the extension. Try again.',
  misconfigured: 'Extension is missing local Supabase settings. Copy extension/.env.example to extension/.env and rebuild.'
} as const;
