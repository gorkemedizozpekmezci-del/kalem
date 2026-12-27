/**
 * Packages: two or three scopes of the same quote, of which the client takes one. A line belongs to
 * all of them or to those it names, and a package costs what its lines cost.
 *
 * Every total of a quote is that of one package, the active one, so that lists, statistics and the
 * payment plan never have to choose for themselves.
 */
import type { LineItem, Quote, Section } from './quote';

export type Packaged = Pick<Quote, 'packages' | 'acceptedPackageId'>;

/** What the client took, or else what the author suggests. `null` in a quote without packages. */
export function activePackageId({ packages, acceptedPackageId }: Packaged): string | null {
  return packages && (acceptedPackageId ?? packages.defaultId);
}

export const isInPackage = ({ packageIds }: Pick<LineItem, 'packageIds'>, id: string | null) =>
  id === null || packageIds === null || packageIds.includes(id);

/** The same quote as if this package were the one that counts. */
export const withPackage = <T extends Packaged>(quote: T, id: string): T => ({
  ...quote,
  packages: quote.packages && { ...quote.packages, defaultId: id },
  acceptedPackageId: null,
});

/** The sections with only the lines of the active package. The very same ones without packages. */
export function activeSections(quote: Packaged & Pick<Quote, 'sections'>): Section[] {
  const id = activePackageId(quote);
  if (id === null) return quote.sections;
  return quote.sections.map((section) => ({
    ...section,
    items: section.items.filter((item) => isInPackage(item, id)),
  }));
}
