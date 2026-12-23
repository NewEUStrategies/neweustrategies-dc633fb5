import { z } from "zod";

/** Transport ceilings shared by the public form and the server validator. */
export const CONTACT_FIELD_LIMITS = {
  name: 200,
  firstName: 100,
  lastName: 100,
  email: 320,
  phone: 40,
  company: 200,
  subject: 300,
  message: 8000,
  custom: 500,
} as const;

export const contactTextSchema = z.object({
  name: z.string().trim().min(1).max(CONTACT_FIELD_LIMITS.name),
  email: z.string().trim().email().max(CONTACT_FIELD_LIMITS.email),
  subject: z.string().trim().max(CONTACT_FIELD_LIMITS.subject).optional(),
  message: z.string().trim().min(1).max(CONTACT_FIELD_LIMITS.message),
});

/**
 * Pola, które redaktor może w formularzu ukryć albo uczynić nieobowiązkowymi,
 * choć domyślnie serwer ich wymaga. Adresu e-mail tu nie ma: to jedyny kanał
 * odpowiedzi i klucz kontaktu w CRM.
 */
export const CONTACT_OPTIONAL_FIELDS = ["name", "message", "consent"] as const;
export type ContactOptionalField = (typeof CONTACT_OPTIONAL_FIELDS)[number];
