import type { Database } from '@/types';

export type UserRole = 'worker' | 'manager' | 'admin';

export type UserAccess = Database['public']['Tables']['user_access']['Row'];

export type UserStatus = 'pending' | 'active' | 'blocked';

export interface UserPositions {
  titles: string[];
}

export interface UserProfile {
  id: string;
  username: string;
  email: string;
  firstName: string;
  lastName: string;
  phone: string | null;
  avatarUrl: string | null;
  role: UserRole;
  dateEmployment: string | null;
  positions: UserPositions | null;
  linkedin: string | null;
  upwork: string | null;
  timeZone: string | null;
  isConfirmed: boolean;
  isBlocked: boolean;
  // a read-only bot session: every other field is its owner's
  isBot: boolean;
}

export interface SignInRequest {
  email: string;
  password: string;
}

export interface SignUpRequest {
  username: string;
  email: string;
  firstName: string;
  lastName: string;
  phone?: string;
  linkedin?: string;
  upwork?: string;
  password: string;
}

export interface RecoverPasswordRequest {
  email: string;
}

export interface UpdateProfileRequest {
  username: string;
  firstName: string;
  lastName: string;
  phone: string | null;
  linkedin: string | null;
  upwork: string | null;
  timeZone: string | null;
}

export interface UpdateAvatarRequest {
  avatarUrl: string | null;
}

export interface RequestEmailChangeRequest {
  email: string;
}

export interface UpdatePasswordRequest {
  password: string;
}

export interface ChangePasswordRequest {
  currentPassword: string;
  password: string;
}

// wrong-password and throttled refer to the current password
export type ChangePasswordResult =
  | { status: 'success' }
  | { status: 'failed'; message: string; code?: 'wrong-password' | 'throttled' }
  // the session was revoked or blocked mid-use; load signOutPath as a full page
  | { status: 'signed-out'; message: string; signOutPath: string };

export interface SignUpMetadata {
  username: string;
  first_name: string;
  last_name: string;
  phone: string | null;
  linkedin: string | null;
  upwork: string | null;
}
