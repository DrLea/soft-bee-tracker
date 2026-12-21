import { EyeIcon } from 'lucide-react';

import type { UserProfile } from '@/lib/api/auth';
import { formatText } from '@/lib/format/format-text';
import { getProfileDisplayName } from '@/lib/profile/profile';
import content from '../content.json';

export function ReadOnlyBanner({ profile }: ReadOnlyBannerProps) {
  return (
    <div role='status' className='bg-info/10 text-info flex items-center justify-center gap-2 px-4 py-2 text-sm'>
      <EyeIcon className='size-4 shrink-0' />
      {formatText(content.readOnlyBanner, { name: getProfileDisplayName(profile) })}
    </div>
  );
}

interface ReadOnlyBannerProps {
  profile: UserProfile;
}
