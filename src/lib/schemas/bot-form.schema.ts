import { z } from 'zod';

import { emailSchema } from '@/lib/schemas/email.schema';
import content from './content.json';

// the owner's own password, asked again before a bot is created or its password reset. the
// server checks it; this only refuses an empty field
export const currentPasswordSchema = z.string().min(1, content.password.required).max(72, content.bot.passwordTooLong);

// the auth server applies its own password rules, and the actions show its message.
// it also refuses passwords over 72 characters
export const botPasswordSchema = z.string().min(1, content.password.required).max(72, content.bot.passwordTooLong);

export const botFormSchema = z.object({
  loginEmail: emailSchema,
  password: botPasswordSchema,
  currentPassword: currentPasswordSchema
});

export const resetBotFormSchema = z.object({
  password: botPasswordSchema,
  currentPassword: currentPasswordSchema
});

export type ResetBotFormValues = z.infer<typeof resetBotFormSchema>;
