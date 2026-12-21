import { dehydrate, HydrationBoundary, QueryClient } from '@tanstack/react-query';
import { Suspense } from 'react';

import { ProjectsPageSkeleton } from '@components/projects/projects-skeleton';
import { ProjectsWorkspace } from '@components/projects/projects-workspace/projects-workspace';
import { ROUTES } from '@/constants';
import { requireRouteAccess } from '@/lib/api/auth/server';
import { getProjectRecordsServer } from '@/lib/api/projects/server';
import { getProjectPeopleServer } from '@/lib/api/users/server';

export default async function ProjectsPage() {
  const profile = await requireRouteAccess(ROUTES.PROJECTS);
  const queryClient = new QueryClient();

  await Promise.all([
    queryClient.prefetchQuery({ queryKey: ['projects', 'list', 'records'], queryFn: getProjectRecordsServer }),
    queryClient.prefetchQuery({ queryKey: ['users', 'project-people'], queryFn: getProjectPeopleServer })
  ]);

  return (
    <HydrationBoundary state={dehydrate(queryClient)}>
      <Suspense fallback={<ProjectsPageSkeleton />}>
        <ProjectsWorkspace viewerId={profile.id} role={profile.role} isReadOnly={profile.isBot} />
      </Suspense>
    </HydrationBoundary>
  );
}
