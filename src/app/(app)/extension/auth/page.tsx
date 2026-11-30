import { Suspense } from 'react';

import { ExtensionAuthBridge } from '@components/extension/extension-auth-bridge/extension-auth-bridge';
import { ROUTES } from '@/constants';
import { requireRouteAccess } from '@/lib/api/auth/server';
import content from '@components/extension/extension-auth-bridge/content.json';

export default async function ExtensionAuthPage() {
  await requireRouteAccess(ROUTES.EXTENSION_AUTH);

  return (
    <Suspense fallback={<p className='text-muted-foreground text-sm'>{content.pendingBody}</p>}>
      <ExtensionAuthBridge />
    </Suspense>
  );
}
