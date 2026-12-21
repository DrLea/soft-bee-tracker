import type { Database } from '@/types';

export type BotAccount = Pick<Database['public']['Tables']['bot_accounts']['Row'], 'bot_id' | 'login_email' | 'created_at'>;

export interface BotCredentials {
  loginEmail: string;
  password: string;
}

// the owner's current password comes along, so a borrowed session can't create a bot
export interface CreateBotInput extends BotCredentials {
  currentPassword: string;
}

// the new password the owner chose in the reset dialog, and their own current password
export interface ResetBotInput {
  password: string;
  currentPassword: string;
}

// a result, not a thrown error: next hides thrown server action errors from the client
// in production
export type BotActionResult<Data> =
  | { status: 'success'; data: Data }
  | { status: 'failed'; message: string }
  // the session was revoked or blocked mid-use; load signOutPath as a full page
  | { status: 'signed-out'; message: string; signOutPath: string };
