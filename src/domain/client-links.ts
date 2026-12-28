/**
 * Which quotes the author has assigned to a saved client by hand, and which not. The decision is
 * kept with the client: quotes hold a copy of the client and know nothing about the library.
 *
 * A quote counts for one client at most, whichever way the links get here.
 */
import type { SavedClient } from './library';

type Links = Pick<SavedClient, 'linkedNumbers' | 'excludedNumbers'>;

export const NO_LINKS: Links = { linkedNumbers: [], excludedNumbers: [] };

export const hasLinks = ({ linkedNumbers, excludedNumbers }: Links) =>
  linkedNumbers.length + excludedNumbers.length > 0;

/** The same object when there is nothing to remove, so that nothing is saved for no reason. */
const without = <T extends Links>(client: T, isGone: (number: string) => boolean): T => {
  const { linkedNumbers, excludedNumbers } = client;
  return linkedNumbers.some(isGone) || excludedNumbers.some(isGone)
    ? {
        ...client,
        linkedNumbers: linkedNumbers.filter((number) => !isGone(number)),
        excludedNumbers: excludedNumbers.filter((number) => !isGone(number)),
      }
    : client;
};

/** Forgets quotes that do not exist any more: an import may bring other ones with their numbers. */
export const withoutNumbers = (clients: readonly SavedClient[], numbers: ReadonlySet<string>) =>
  clients.map((client) => without(client, (number) => numbers.has(number)));

/** Assigns a quote to a client, and takes it from the one it was assigned to before. */
export const linkNumber = (clients: readonly SavedClient[], clientId: string, number: string) =>
  clients.map((client) => {
    if (client.id === clientId) {
      if (client.linkedNumbers.includes(number)) return client;
      const rest = without(client, (other) => other === number);
      return { ...rest, linkedNumbers: [...rest.linkedNumbers, number] };
    }
    if (!client.linkedNumbers.includes(number)) return client;
    return { ...client, linkedNumbers: client.linkedNumbers.filter((other) => other !== number) };
  });

/** Notes that a quote is not for this client, whatever it looks like. */
export const excludeNumber = (clients: readonly SavedClient[], clientId: string, number: string) =>
  clients.map((client) => {
    if (client.id !== clientId || client.excludedNumbers.includes(number)) return client;
    const rest = without(client, (other) => other === number);
    return { ...rest, excludedNumbers: [...rest.excludedNumbers, number] };
  });

/** What was decided about one quote, to be able to go back to it. */
export interface NumberLinks {
  linkedTo: string | null;
  excludedFrom: string[];
}

export const linksOfNumber = (clients: readonly SavedClient[], number: string): NumberLinks => ({
  linkedTo: clients.find(({ linkedNumbers }) => linkedNumbers.includes(number))?.id ?? null,
  excludedFrom: clients
    .filter(({ excludedNumbers }) => excludedNumbers.includes(number))
    .map(({ id }) => id),
});

export function withLinksOfNumber(
  clients: readonly SavedClient[],
  number: string,
  { linkedTo, excludedFrom }: NumberLinks,
): SavedClient[] {
  let result = withoutNumbers(clients, new Set([number]));
  for (const id of excludedFrom) result = excludeNumber(result, id, number);
  return linkedTo === null ? result : linkNumber(result, linkedTo, number);
}

interface IncomingLinks {
  /** The client here that stands for the one in the file. */
  clientId: string;
  links: Links;
}

/**
 * Adds the links of a backup to `clients`. What was decided here stays, unless the author wants
 * the entries of the file; links the file does not mention stay either way.
 */
export function mergeLinks(
  clients: readonly SavedClient[],
  incoming: readonly IncomingLinks[],
  replaces: boolean,
): SavedClient[] {
  let merged = [...clients];
  for (const { clientId, links } of incoming) {
    for (const number of links.linkedNumbers) {
      const isDecided = merged.some(
        ({ id, linkedNumbers, excludedNumbers }) =>
          linkedNumbers.includes(number) || (id === clientId && excludedNumbers.includes(number)),
      );
      if (replaces || !isDecided) merged = linkNumber(merged, clientId, number);
    }
    for (const number of links.excludedNumbers) {
      const isLinked = merged.some(
        ({ id, linkedNumbers }) => id === clientId && linkedNumbers.includes(number),
      );
      if (replaces || !isLinked) merged = excludeNumber(merged, clientId, number);
    }
  }
  return merged;
}
