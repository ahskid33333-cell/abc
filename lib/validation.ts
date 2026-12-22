import { z } from "zod";

export const emailField = z
  .string()
  .trim()
  .min(3, "Enter your email address")
  .max(254, "That email address is too long")
  .email("Enter a valid email address");

export const nameField = z
  .string()
  .trim()
  .min(1, "Enter your name")
  .max(120, "That name is too long");

export const passwordField = z
  .string()
  .min(8, "Use at least 8 characters")
  .max(200, "That password is too long");

export const signupSchema = z.object({
  name: nameField,
  email: emailField,
  password: passwordField,
});

export const loginSchema = z.object({
  email: emailField,
  password: z.string().min(1, "Enter your password").max(200),
});

const datetimeField = z.string().min(10, "Enter a date and time").max(40);

export const eventInputSchema = z.object({
  name: z.string().trim().min(1, "Give your event a name").max(120),
  description: z.string().max(2000).optional().default(""),
  welcome_message: z.string().max(2000).optional().default(""),
  registration_open_at: datetimeField,
  registration_close_at: datetimeField,
  submission_deadline: datetimeField,
  delivery_at: datetimeField,
  timezone: z.string().min(1).max(80),
  identity_reveal_enabled: z.boolean().optional().default(false),
  min_participants: z.coerce.number().int().min(3).max(200).optional().default(3),
  max_message_length: z.coerce.number().int().min(200).max(10000).optional().default(4000),
});

export type EventInput = z.infer<typeof eventInputSchema>;

export const eventUpdateSchema = z.object({
  name: z.string().trim().min(1, "Give your event a name").max(120).optional(),
  description: z.string().max(2000).optional(),
  welcome_message: z.string().max(2000).optional(),
  registration_open_at: datetimeField.optional(),
  registration_close_at: datetimeField.optional(),
  submission_deadline: datetimeField.optional(),
  delivery_at: datetimeField.optional(),
  timezone: z.string().min(1).max(80).optional(),
  identity_reveal_enabled: z.boolean().optional(),
  min_participants: z.coerce.number().int().min(3).max(200).optional(),
  max_message_length: z.coerce.number().int().min(200).max(10000).optional(),
});

export const messageSchema = z.object({
  content: z.string().max(60000),
  submit: z.boolean().optional().default(false),
});

export const inviteSchema = z.object({
  email: z.union([emailField, z.literal("")]).optional(),
  send_email: z.boolean().optional().default(false),
});

export const participantInputSchema = z.object({
  name: nameField,
  email: emailField,
});

export const joinSchema = z.object({
  name: nameField,
  email: emailField,
  password: z.string().max(200).optional(),
  mode: z.enum(["register", "login"]).optional().default("register"),
});

export const messageLength = (raw: string) => raw.length;

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function firstIssue(error: z.ZodError): string {
  return error.issues[0]?.message || "Please check the details you entered.";
}
