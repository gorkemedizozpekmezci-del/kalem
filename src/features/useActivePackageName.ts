import { packageName } from '../document/text';
import { activePackageId } from '../domain/packages';
import type { Quote } from '../domain/quote';
import { useI18n } from '../i18n/useI18n';

/** The package that the totals are about, or `null` in a quote without packages. */
export function useActivePackageName(quote: Quote): string | null {
  const i18n = useI18n();
  const id = activePackageId(quote);
  const index = quote.packages?.tiers.findIndex((tier) => tier.id === id) ?? -1;
  const tier = quote.packages?.tiers[index];
  return tier ? packageName({ position: index + 1, name: tier.name }, i18n) : null;
}
