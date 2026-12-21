export const extensionMessages = {
  unavailable: 'Could not reach the extension. Reload it and try again.',
  sessionRejected: 'Could not save the session. Log in again.',
  logoutFailed: 'Could not log out of the extension. Try again.',
  misconfigured:
    'Extension is missing Supabase settings. Copy extension/.env.example to extension/.env (local) or extension/.env.dev (shared dev), set VITE_SUPABASE_ANON_KEY, and rebuild.',
  stopRunningFirst: 'Stop the running timer first.',
  trackerNotActive: 'This timer is no longer active. Refresh and try again.',
  cannotPause: 'This timer is not running, so it can’t be paused.',
  cannotResume: 'This timer is not paused, so it can’t be resumed.',
  trackerUpdatedElsewhere: 'The timer was updated elsewhere. Try again.',
  projectRequired: 'Project is required',
  descriptionTooLong: 'Description can be at most 500 characters',
  invalidDate: 'Enter a valid date',
  invalidDuration: 'Enter duration as HH:mm',
  durationExceedsElapsed: 'Duration can’t be longer than the time this timer has run.',
  signedInRequired: 'Log in to track time.',
  directWrite: 'Use the timer controls to change a running timer.'
} as const;
