import { dehydrate, HydrationBoundary, QueryClient } from '@tanstack/react-query';
import { Suspense } from 'react';

import { PageHeader } from '@components/common/page-header/page-header';
import { CrewWorkspaceSkeleton } from '@components/crew/crew-workspace/crew-workspace-skeleton';
import { CrewWorkspace } from '@components/crew/crew-workspace/crew-workspace';
import { InviteMemberDialog } from '@components/crew/invite-member-dialog/invite-member-dialog';
import { ROUTES } from '@/constants';
import { getRouteSession, requireRouteAccess } from '@/lib/api/auth/server';
import { getCrewServer } from '@/lib/api/crew/server';
import { getInvitableRoles } from '@/lib/api/invites';
import content from './content.json';

export default async function CrewPage() {
  // staff are turned away by the route guard (ROLE_RESTRICTED_ROUTES)
  const profile = await requireRouteAccess(ROUTES.CREW);
  const queryClient = new QueryClient();
  // same cached claim requireRouteAccess just checked; picker options only, the
  // server action re-checks the inviter on every call
  const [session] = await Promise.all([getRouteSession(), queryClient.prefetchQuery({ queryKey: ['crew'], queryFn: getCrewServer })]);
  const invitableRoles = getInvitableRoles(session?.role ?? null);
  const inviteAction = invitableRoles.length > 0 && !profile.isBot ? <InviteMemberDialog invitableRoles={invitableRoles} /> : null;

  return (
    <>
      <PageHeader title={content.title} actions={inviteAction} />
      <HydrationBoundary state={dehydrate(queryClient)}>
        <Suspense fallback={<CrewWorkspaceSkeleton />}>
          <CrewWorkspace viewer={{ id: profile.id, role: profile.role, isReadOnly: profile.isBot }} />
        </Suspense>
      </HydrationBoundary>
    </>
  );
}
