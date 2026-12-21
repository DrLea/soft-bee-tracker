import { z } from 'zod';

import { currentPasswordSchema } from '@/lib/schemas/bot-form.schema';
import { passwordSchema } from '@/lib/schemas/password.schema';
import content from './content.json';

// what changePassword accepts. the server checks the current password itself
export const changePasswordRequestSchema = z.object({
  currentPassword: currentPasswordSchema,
  password: passwordSchema
});

// the profile dialog: the signed-in user proves it's them before choosing a new password
export const changePasswordFormSchema = z
  .object({
    currentPassword: currentPasswordSchema,
    password: passwordSchema,
    confirmPassword: z.string().min(1, content.password.confirmRequired)
  })
  .refine((values) => values.password === values.confirmPassword, {
    message: content.password.mismatch,
    path: ['confirmPassword']
  });

export type ChangePasswordFormValues = z.infer<typeof changePasswordFormSchema>;
