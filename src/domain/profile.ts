import { z } from 'zod';
import { brandSchema, currencySchema, longTextSchema, partySchema, rateBpsSchema } from './quote';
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

/** What new quotes start with. It is copied into them, so later changes never reach old quotes. */
export const profileSchema = z.object({
  sender: partySchema,
  brand: brandSchema,
  currency: currencySchema,
  taxRateBps: rateBpsSchema,
  terms: longTextSchema,
});
export type SenderProfile = z.infer<typeof profileSchema>;

/** Which parts the author has filled in; only those are worth copying into a quote. */
export function filledParts({ sender, brand, terms }: SenderProfile) {
  return {
    sender: Object.values(sender).some((value) => value.trim() !== ''),
    brand:
      brand.logoDataUrl !== null ||
      brand.accentColor.toLowerCase() !== DEFAULT_PROFILE.brand.accentColor,
    terms: terms.trim() !== '',
  };
}

export const DEFAULT_PROFILE: SenderProfile = {
  sender: EMPTY_PARTY,
  brand: { accentColor: '#1f3a5f', logoDataUrl: null },
  currency: 'TRY',
  taxRateBps: 2_000,
  terms: '',
};
