import { dehydrate, HydrationBoundary, QueryClient } from '@tanstack/react-query';
import { Suspense } from 'react';

import { PageHeader } from '@components/common/page-header/page-header';
import { TrackerWorkspace } from '@components/tracker/tracker-workspace/tracker-workspace';
import { TrackerWorkspaceSkeleton } from '@components/tracker/tracker-workspace/tracker-workspace-skeleton';
import { ROUTES } from '@/constants';
import { requireRouteAccess } from '@/lib/api/auth/server';
import { getMyLeaveAllowancesServer, getMyLeaveRequestsServer } from '@/lib/api/leave/server';
import { getTrackersServer } from '@/lib/api/trackers/server';
import content from './content.json';

export default async function TrackerPage() {
  const profile = await requireRouteAccess(ROUTES.TRACKER);
  const queryClient = new QueryClient();

  await Promise.all([
    queryClient.prefetchQuery({ queryKey: ['trackers', 'list'], queryFn: () => getTrackersServer(profile.id) }),
    queryClient.prefetchQuery({ queryKey: ['leave', 'requests', 'mine'], queryFn: () => getMyLeaveRequestsServer(profile.id) }),
    queryClient.prefetchQuery({ queryKey: ['leave', 'allowances', 'mine'], queryFn: () => getMyLeaveAllowancesServer(profile.id) })
  ]);

  const header = <PageHeader title={content.title} />;

  return (
    <HydrationBoundary state={dehydrate(queryClient)}>
      <Suspense fallback={<TrackerWorkspaceSkeleton header={header} />}>
        <TrackerWorkspace header={header} isReadOnly={profile.isBot} />
      </Suspense>
    </HydrationBoundary>
  );
}
