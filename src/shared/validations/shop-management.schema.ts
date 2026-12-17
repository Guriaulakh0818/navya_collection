import { z } from 'zod';

import {
  formatIndianStateName,
  hasValidGst,
  verifyEnrollmentIdMatch,
} from '@/shared/utils/gst-eligibility';

export const shopManagementSchema = z
  .object({
    shopId: z.string().optional(),
    name: z.string().min(2, 'Shop Name must be at least 2 characters'),
    ownerName: z.string().optional().or(z.literal('')),
    contactPerson: z.string().optional().or(z.literal('')),
    slug: z
      .string()
      .min(2, 'Slug must be at least 2 characters')
      .regex(
        /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
        'Slug must be URL-friendly (lowercase letters, numbers, and hyphens)',
      )
      .optional()
      .or(z.literal('')),
    logo: z.string().optional().or(z.literal('')),
    banner: z.string().optional().or(z.literal('')),
    description: z.string().optional().or(z.literal('')),
    phone: z.string().min(10, 'Valid contact phone required'),
    email: z.string().email('Valid support email required'),
    fullAddress: z.string().min(5, 'Physical address required'),
    city: z.string().min(2, 'City is required'),
    state: z
      .string()
      .min(2, 'State is required')
      .transform((val) => formatIndianStateName(val)),
    pincode: z.string().regex(/^[1-9][0-9]{5}$/, 'Invalid 6-digit Pincode'),
    shippingPolicy: z.string().optional().or(z.literal('')),
    returnPolicy: z.string().optional().or(z.literal('')),
    metaTitle: z.string().optional().or(z.literal('')),
    metaDescription: z.string().optional().or(z.literal('')),
    gstin: z
      .string()
      .trim()
      .toUpperCase()
      .optional()
      .or(z.literal(''))
      .refine(
        (val) => !val || /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/.test(val),
        { message: 'Invalid GSTIN format (e.g. 06ABCDE1234F1Z5)' },
      ),
    enrollmentId: z
      .string()
      .trim()
      .toUpperCase()
      .optional()
      .or(z.literal(''))
      .refine((val) => !val || /^[A-Z0-9]{15}$/.test(val), {
        message:
          'GST Enrolment ID must be 15 alphanumeric characters (from reg.gst.gov.in/registration/generateuid)',
      }),
    panNumber: z.string().optional().or(z.literal('')),
    udyamNumber: z
      .string()
      .trim()
      .toUpperCase()
      .optional()
      .or(z.literal(''))
      .refine((val) => !val || /^UDYAM-[A-Z]{2}-\d{2}-\d{7}$/.test(val), {
        message: 'Invalid Udyam Registration format (e.g. UDYAM-HR-05-0012345)',
      }),
    enrollmentCertificateUrl: z.string().optional().or(z.literal('')),
    cancelledChequeUrl: z.string().optional().or(z.literal('')),
    digitalSignatureUrl: z.string().optional().or(z.literal('')),
    bankAccountHolder: z.string().optional().or(z.literal('')),
    bankAccountNumber: z.string().optional().or(z.literal('')),
    bankIfscCode: z.string().optional().or(z.literal('')),
    bankName: z.string().optional().or(z.literal('')),
    upiId: z.string().optional().or(z.literal('')),
    isClosed: z.boolean().optional().default(false),
    closedReason: z.string().optional().or(z.literal('')),
    closedUntil: z.string().optional().or(z.literal('')),
    vacationMessage: z.string().optional().or(z.literal('')),
  })
  .superRefine((val, ctx) => {
    if (!hasValidGst(val.gstin) && val.enrollmentId && val.enrollmentId.trim().length > 0) {
      const check = verifyEnrollmentIdMatch({
        enrollmentId: val.enrollmentId,
        pan: val.panNumber || undefined,
        state: val.state || undefined,
      });
      if (!check.isValid) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['enrollmentId'],
          message: check.message,
        });
      }
    }
  });

export type ShopManagementInput = z.infer<typeof shopManagementSchema>;

export const sellerSettlementSchema = z.object({
  shopId: z.string().optional(),
  bankAccountHolder: z.string().trim().min(2, 'Account Holder Name is required'),
  bankName: z.string().trim().min(2, 'Bank Name is required'),
  bankAccountNumber: z
    .string()
    .trim()
    .regex(/^[0-9]{6,22}$/, 'Account Number must be 6 to 22 digits'),
  bankIfscCode: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{4}0[A-Z0-9]{6}$/, 'Invalid IFSC Code (e.g. PUNB0446000)'),
  upiId: z
    .string()
    .trim()
    .optional()
    .or(z.literal(''))
    .refine((val) => !val || /^[a-zA-Z0-9.\-_]{2,}@[a-zA-Z0-9.\-]{2,}$/.test(val), {
      message: 'Invalid UPI ID format (e.g. shopname@okicici)',
    }),
});

export type SellerSettlementInput = z.infer<typeof sellerSettlementSchema>;
