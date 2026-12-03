import { z } from 'zod';

/** Standard email format */
export const emailSchema = z
  .string()
  .email('Enter a valid email address');

/**
 * Password: min 8 chars, at least one number,
 * at least one special character
 */
export const passwordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .regex(/[0-9]/, 'Password must contain at least one number')
  .regex(/[^A-Za-z0-9]/, 'Password must contain at least one special character');

/** 10-digit Indian mobile, optional +91 prefix */
export const phoneSchema = z
  .string()
  .regex(/^(\+91)?[6-9]\d{9}$/, 'Enter a valid 10-digit mobile number');

/** 15-character GST identification number */
export const gstinSchema = z
  .string()
  .regex(
    /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][0-9A-Z]Z[0-9A-Z]$/,
    'Enter a valid GSTIN',
  );

/** 10-character Permanent Account Number */
export const panSchema = z
  .string()
  .regex(/^[A-Z]{5}[0-9]{4}[A-Z]$/, 'Enter a valid PAN');

/** DD/MM/YYYY format, must be a real calendar date */
export const dateSchema = z
  .string()
  .regex(
    /^(0[1-9]|[12]\d|3[01])\/(0[1-9]|1[0-2])\/\d{4}$/,
    'Enter date as DD/MM/YYYY',
  )
  .refine((value) => {
    const [dayStr, monthStr, yearStr] = value.split('/');
    const day = Number(dayStr);
    const month = Number(monthStr);
    const year = Number(yearStr);

    // Constructing via Date and checking round-trip catches
    // invalid calendar dates like 31/02/2024.
    const date = new Date(year, month - 1, day);
    return (
      date.getFullYear() === year &&
      date.getMonth() === month - 1 &&
      date.getDate() === day
    );
  }, 'Enter a valid calendar date');

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, 'Password is required'),
});

export const individualSignupSchema = z
  .object({
    fullName: z.string().min(2, 'Full name is required'),
    email: emailSchema,
    password: passwordSchema,
    confirmPassword: z.string(),
    phone: phoneSchema,
    pan: panSchema,
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });

export const orgSignupSchema = z
  .object({
    fullName: z.string().min(2, 'Full name is required'),
    email: emailSchema,
    password: passwordSchema,
    confirmPassword: z.string(),
    phone: phoneSchema,
    orgName: z.string().min(2, 'Organization name is required'),
    gstin: gstinSchema,
    pan: panSchema,
    address: z.string().min(5, 'Address is required'),
    orgType: z.enum(['MSME', 'CORPORATE', 'FINANCIAL_INSTITUTION', 'MUNICIPAL_BODY', 'OTHER']),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });

export type LoginInput = z.infer<typeof loginSchema>;
export type IndividualSignupInput = z.infer<typeof individualSignupSchema>;
export type OrgSignupInput = z.infer<typeof orgSignupSchema>;
export type SignupInput = IndividualSignupInput & OrgSignupInput;

// Backwards-compatible names used by the implementation plan.
export const individualSchema = individualSignupSchema;
export const orgSchema = orgSignupSchema;
