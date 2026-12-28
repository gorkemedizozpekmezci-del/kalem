import { z } from 'zod';
import {
  bankAccountSchema,
  brandSchema,
  currencySchema,
  designSchema,
  longTextSchema,
  partySchema,
  rateBpsSchema,
  signatureDataUrlSchema,
} from './quote';
import type { Party } from './quote';

export const EMPTY_PARTY: Party = {
  name: '',
  company: '',
  email: '',
  phone: '',
  website: '',
  address: '',
  taxOffice: '',
  taxNumber: '',
};

/**
 * What new quotes start with, except for the bank accounts and the signature, which the author adds
 * to a quote. It is copied into them, so later changes never reach old quotes.
 */
export const profileSchema = z.object({
  sender: partySchema,
  // Added in v2: profiles stored by v1 have no design.
  brand: brandSchema.extend({ design: designSchema.default('classic') }),
  currency: currencySchema,
  taxRateBps: rateBpsSchema,
  terms: longTextSchema,
  /** One per currency. Added in v4. */
  bankAccounts: z.partialRecord(currencySchema, bankAccountSchema).default({}).catch({}),
  /** Added in v5. */
  signatureDataUrl: signatureDataUrlSchema.default(null).catch(null),
});
export type SenderProfile = z.infer<typeof profileSchema>;

export const isPartyFilled = (party: Party): boolean =>
  Object.values(party).some((value) => value.trim() !== '');

/** Which parts the author has filled in; only those are worth copying into a quote. */
export function filledParts({ sender, brand, terms }: SenderProfile) {
  return {
    sender: isPartyFilled(sender),
    brand:
      brand.logoDataUrl !== null ||
      brand.design !== DEFAULT_PROFILE.brand.design ||
      brand.accentColor.toLowerCase() !== DEFAULT_PROFILE.brand.accentColor,
    terms: terms.trim() !== '',
  };
}

export const DEFAULT_PROFILE: SenderProfile = {
  sender: EMPTY_PARTY,
  brand: { accentColor: '#1f3a5f', logoDataUrl: null, design: 'classic' },
  currency: 'TRY',
  taxRateBps: 2_000,
  terms: '',
  bankAccounts: {},
  signatureDataUrl: null,
};
