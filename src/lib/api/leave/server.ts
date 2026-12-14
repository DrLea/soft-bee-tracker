import 'server-only';

import {
  LEAVE_ALLOWANCE_COLUMNS,
  LEAVE_REQUEST_COLUMNS,
  mapLeaveAllowanceRowToLeaveAllowance,
  mapLeaveErrorToApiError,
  mapLeaveRequestRowToLeaveRequest
} from '@/lib/api/leave/mappers';
import type { LeaveAllowance, LeaveRequest } from '@/lib/api/leave/types';
import { createServerClient } from '@/lib/supabase/server';

export async function getMyLeaveRequestsServer(userId: string): Promise<LeaveRequest[]> {
  const supabase = await createServerClient();
  const { data, error, status } = await supabase
    .from('leave_requests')
    .select(LEAVE_REQUEST_COLUMNS)
    .eq('user_id', userId)
    .order('start_date', { ascending: false });

  if (error) {
    throw mapLeaveErrorToApiError(error, status);
  }

  return data.map(mapLeaveRequestRowToLeaveRequest);
}

export async function getMyLeaveAllowancesServer(userId: string): Promise<LeaveAllowance[]> {
  const supabase = await createServerClient();
  const { data, error, status } = await supabase.from('leave_allowances').select(LEAVE_ALLOWANCE_COLUMNS).eq('user_id', userId);

  if (error) {
    throw mapLeaveErrorToApiError(error, status);
  }

  return data.map(mapLeaveAllowanceRowToLeaveAllowance);
}
