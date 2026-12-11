import { z } from 'zod';

import {
  doIndianNamesMatch,
  formatIndianStateName,
  hasValidEnrollmentId,
  hasValidGst,
  verifyEnrollmentIdMatch,
} from '@/shared/utils/gst-eligibility';

export const emailOtpSchema = z.object({
  email: z.string().email('Please enter a valid email address'),
  otp: z.string().length(6, 'Verification code must be exactly 6 digits'),
});

export const basicInfoSchema = z.object({
  fullName: z.string().min(2, 'Full Name must be at least 2 characters'),
  email: z.string().email('Please enter a valid email address'),
  password: z
    .string()
    .optional()
    .or(z.literal(''))
    .refine((val) => !val || val.trim().length >= 6, {
      message: 'Password must be at least 6 characters',
    }),
  mobile: z
    .string()
    .min(10, 'Mobile number required')
    .regex(/^(?:\+91)?[6-9]\d{9}$/, 'Please enter a valid phone number'),
});

export const shopDetailsSchema = z.object({
  shopName: z.string().min(3, 'Shop Name must be at least 3 characters'),
  description: z.string().min(10, 'Please provide a short description (min 10 characters)'),
  logo: z.string().optional().or(z.literal('')),
  banner: z.string().optional().or(z.literal('')),
  phone: z
    .string()
    .min(10, 'Business phone is required')
    .regex(/^(?:\+91)?[6-9]\d{9}$/, 'Please enter a valid 10-digit phone number'),
  email: z.string().email('Valid support email required'),
});

export const businessTypeSchema = z
  .object({
    businessType: z.enum([
      'PROPRIETORSHIP',
      'PARTNERSHIP',
      'PRIVATE_LIMITED',
      'LLP',
      'INDIVIDUAL_ARTISAN',
    ]),
    legalName: z.string().min(2, 'Legal Registered Name is required'),
    pan: z
      .string()
      .toUpperCase()
      .regex(/^[A-Z]{5}[0-9]{4}[A-Z]{1}$/, 'Invalid PAN Card Number format (e.g. ABCDE1234F)'),
    hasGst: z.boolean().optional(),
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
    udyamNumber: z
      .string()
      .trim()
      .toUpperCase()
      .optional()
      .or(z.literal(''))
      .refine((val) => !val || /^UDYAM-[A-Z]{2}-\d{2}-\d{7}$/.test(val), {
        message: 'Invalid Udyam Registration format (e.g. UDYAM-HR-05-0012345)',
      }),
  })
  .superRefine((val, ctx) => {
    const withGst = val.hasGst !== false;
    if (withGst && !hasValidGst(val.gstin)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['gstin'],
        message: 'Active 15-character GSTIN is required for Pan-India sellers.',
      });
    }
    if (!withGst && !hasValidEnrollmentId(val.enrollmentId)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['enrollmentId'],
        message:
          '15-character GST Enrolment ID (from reg.gst.gov.in/registration/generateuid) is mandatory when selling without GST.',
      });
    } else if (!withGst && val.enrollmentId) {
      const enrolCheck = verifyEnrollmentIdMatch({
        enrollmentId: val.enrollmentId,
        pan: val.pan,
      });
      if (!enrolCheck.isValid) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['enrollmentId'],
          message: enrolCheck.message,
        });
      }
    }
  });

export const shopAddressSchema = z.object({
  fullAddress: z.string().min(5, 'Building, Street & Area required'),
  city: z.string().min(2, 'City is required'),
  state: z
    .string()
    .min(2, 'State is required')
    .transform((val) => formatIndianStateName(val)),
  pincode: z.string().regex(/^[1-9][0-9]{5}$/, 'Invalid 6-digit Pincode (e.g. 125001)'),
  landmark: z.string().optional(),
});

export const bankDetailsSchema = z.object({
  accountHolderName: z.string().min(2, 'Account Holder Name required'),
  bankName: z.string().min(2, 'Bank Name required'),
  accountNumber: z.string().min(6, 'Account Number must be at least 6 digits'),
  ifscCode: z
    .string()
    .toUpperCase()
    .min(4, 'IFSC Code required')
    .regex(/^[A-Z]{4}0?[A-Z0-9]{5,6}$/i, 'Invalid IFSC Code format (e.g. SBIN0001234)'),
  upiId: z
    .string()
    .optional()
    .or(z.literal(''))
    .refine((val) => !val || val.length === 0 || /^[\w.-]+@[\w.-]+$/.test(val), {
      message: 'Invalid UPI ID format (e.g. name@upi)',
    }),
});

export const documentsSchema = z.object({
  gstCertificate: z.string().optional().or(z.literal('')),
  enrollmentCertificate: z.string().optional().or(z.literal('')),
  panCard: z.string().optional().or(z.literal('')),
  shopPhoto: z.string().optional().or(z.literal('')),
  cancelledCheque: z.string().optional().or(z.literal('')),
  digitalSignature: z.string().optional().or(z.literal('')),
  udyamCertificate: z.string().optional().or(z.literal('')),
});

export const sellerRegistrationSchema = z
  .object({
    basicInfo: basicInfoSchema,
    shopDetails: shopDetailsSchema,
    businessType: businessTypeSchema,
    address: shopAddressSchema,
    bankDetails: bankDetailsSchema,
    documents: documentsSchema.optional(),
  })
  .superRefine((val, ctx) => {
    const docs = val.documents;
    const withGst = val.businessType.hasGst !== false;

    if (!docs?.panCard || docs.panCard.trim().length < 5) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['documents', 'panCard'],
        message: 'PAN Card photo upload is mandatory.',
      });
    }
    if (!docs?.digitalSignature || docs.digitalSignature.trim().length < 5) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['documents', 'digitalSignature'],
        message: 'Digital Signature (white background) photo upload is mandatory.',
      });
    }
    if (withGst && (!docs?.gstCertificate || docs.gstCertificate.trim().length < 5)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['documents', 'gstCertificate'],
        message: 'GST Certificate photo is mandatory for With-GST sellers.',
      });
    }
    if (
      !withGst &&
      (!docs?.enrollmentCertificate || docs.enrollmentCertificate.trim().length < 5)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['documents', 'enrollmentCertificate'],
        message:
          'GST Enrolment ID acknowledgement (PDF or screenshot) is mandatory for non-GST sellers.',
      });
    }
    if (!withGst && val.businessType.enrollmentId) {
      const enrolStateCheck = verifyEnrollmentIdMatch({
        enrollmentId: val.businessType.enrollmentId,
        pan: val.businessType.pan,
        state: val.address.state,
      });
      if (!enrolStateCheck.isValid) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['businessType', 'enrollmentId'],
          message: enrolStateCheck.message,
        });
      }
    }
    if (!doIndianNamesMatch(val.businessType.legalName, val.bankDetails.accountHolderName)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['bankDetails', 'accountHolderName'],
        message: `Bank Account Holder Name ('${val.bankDetails.accountHolderName}') must match PAN / Legal Name ('${val.businessType.legalName}').`,
      });
    }
  });

export type EmailOtpInput = z.infer<typeof emailOtpSchema>;
export type BasicInfoInput = z.infer<typeof basicInfoSchema>;
export type ShopDetailsInput = z.infer<typeof shopDetailsSchema>;
export type BusinessTypeInput = z.infer<typeof businessTypeSchema>;
export type ShopAddressInput = z.infer<typeof shopAddressSchema>;
export type BankDetailsInput = z.infer<typeof bankDetailsSchema>;
export type DocumentsInput = z.infer<typeof documentsSchema>;
export type SellerRegistrationInput = z.infer<typeof sellerRegistrationSchema>;
