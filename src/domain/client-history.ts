/**
 * Which quotes belong to which saved client. Quotes hold a copy of the client and know nothing about
 * the library, so this is worked out every time from what the author decided and what is in both.
 *
 * A quote counts for one client at most. Whatever is not certain is only suggested.
 */
import type { SavedClient } from './library';
import { groupFamilies, type QuoteFamily } from './lifecycle';
import type { Party, Quote } from './quote';
import { foldForSearch } from './search';

/** Why a quote may be for a client, although it does not count. */
export type SuggestionReason =
  /** Fits other clients just as well. */
  | 'several'
  /** The same company name, but another tax number. */
  | 'company'
  | 'email'
  | 'name';

export interface ClientHistory {
  /** Most recently changed first, as in the list of quotes. */
  families: QuoteFamily[];
  suggestions: { family: QuoteFamily; reason: SuggestionReason }[];
}

/** "Çınar Kahve A.Ş." and "CINAR KAHVE AŞ" are the same company. */
const lettersAndDigits = (text: string) => foldForSearch(text).replace(/[^\p{L}\p{N}]/gu, '');

/** Invoices use 11111111111 and the like for buyers without a tax number: that tells nobody apart. */
const taxNumberOf = (text: string) => {
  const number = lettersAndDigits(text);
  return new Set(number).size > 1 ? number : '';
};

const identityOf = (party: Party) => ({
  taxNumber: taxNumberOf(party.taxNumber),
  company: lettersAndDigits(party.company),
  name: lettersAndDigits(party.name),
  email: foldForSearch(party.email.trim()),
});
type Identity = ReturnType<typeof identityOf>;

const isShared = (a: Identity, b: Identity, field: keyof Identity) =>
  a[field] !== '' && a[field] === b[field];

const isSameTaxNumber = (a: Identity, b: Identity) => isShared(a, b, 'taxNumber');

/** Needs the same company name, or the same person where there is no company at all. */
function isSameParty(a: Identity, b: Identity): boolean {
  if (a.taxNumber !== '' && b.taxNumber !== '' && a.taxNumber !== b.taxNumber) return false;
  if (a.company !== '' || b.company !== '') return a.company === b.company;
  return isShared(a, b, 'name') && isShared(a, b, 'email');
}

const FIELDS = ['taxNumber', 'company', 'email', 'name'] as const;
const HINTS = ['company', 'email', 'name'] as const;

interface Assignment {
  client: SavedClient | null;
  suggestions: { client: SavedClient; reason: SuggestionReason }[];
}

/** Prepares the clients once, to be asked about any number of quotes. */
export function createClientFinder(
  clients: readonly SavedClient[],
): (family: QuoteFamily) => Assignment {
  const known = clients.map((client) => ({ client, identity: identityOf(client.party) }));
  // Only clients that share something can be meant, and looking them up is much faster.
  const byValue = FIELDS.map((field) => ({
    field,
    known: Map.groupBy(known, ({ identity }) => identity[field]),
  }));
  const sharingSomething = (identity: Identity) => {
    const found = byValue.flatMap(({ field, known: entries }) =>
      identity[field] === '' ? [] : (entries.get(identity[field]) ?? []),
    );
    return [...new Set(found)];
  };
  const linked = new Map(
    clients.flatMap((client) => client.linkedNumbers.map((number) => [number, client] as const)),
  );
  return ({ number, current }) => {
    const chosen = linked.get(number);
    if (chosen) return { client: chosen, suggestions: [] };

    const identity = identityOf(current.client);
    const candidates = sharingSomething(identity).filter(
      ({ client }) => !client.excludedNumbers.includes(number),
    );
    for (const isSame of [isSameTaxNumber, isSameParty]) {
      const same = candidates.filter((candidate) => isSame(candidate.identity, identity));
      const [first] = same;
      if (first && same.length === 1) return { client: first.client, suggestions: [] };
      if (first) {
        const suggestions = same.map(({ client }) => ({ client, reason: 'several' as const }));
        return { client: null, suggestions };
      }
    }
    return {
      client: null,
      suggestions: candidates.flatMap(({ client, identity: other }) => {
        const reason = HINTS.find((field) => isShared(other, identity, field));
        return reason ? [{ client, reason }] : [];
      }),
    };
  };
}

/** The history of every client, by its id. */
export function clientHistories(
  clients: readonly SavedClient[],
  quotes: readonly Quote[],
): Map<string, ClientHistory> {
  const histories = new Map<string, ClientHistory>(
    clients.map(({ id }) => [id, { families: [], suggestions: [] }]),
  );
  const find = createClientFinder(clients);
  for (const family of groupFamilies(quotes)) {
    const { client, suggestions } = find(family);
    if (client) histories.get(client.id)?.families.push(family);
    for (const { client: possible, reason } of suggestions) {
      histories.get(possible.id)?.suggestions.push({ family, reason });
    }
  }
  return histories;
}
