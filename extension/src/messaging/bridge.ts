// keep in sync with src/lib/extension/publish-session.ts
export const EXTENSION_SESSION_PUBLISHER = 'softBeeExtensionPublishSession';
export const EXTENSION_SESSION_CLEAR = 'softBeeExtensionClearSession';

export const EXTENSION_AUTH_PATH = '/extension/auth';

const configuredAppOrigin = (import.meta.env.VITE_APP_ORIGIN ?? 'http://localhost:3000').replace(/\/$/, '');

/** Origins allowed to publish the site session into the extension (auth bridge). */
export const APP_ORIGINS = resolveAppOrigins(configuredAppOrigin);

/** Site live-tracker FAB marker — extension hides only while this is on screen. */
export const SITE_FAB_SELECTOR = '[data-live-fab]';

export const HOST_ID = 'soft-bee-tracker-host';

function resolveAppOrigins(origin: string): readonly string[] {
  if (origin === 'http://localhost:3000' || origin === 'http://127.0.0.1:3000') {
    return ['http://localhost:3000', 'http://127.0.0.1:3000'];
  }

  return [origin];
}
