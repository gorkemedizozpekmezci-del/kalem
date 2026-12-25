import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import { countersSchema } from '../domain/numbering';
import { quoteSchema, type Quote } from '../domain/quote';
import {
  DEFAULT_SETTINGS,
  settingsSchema,
  type Workspace,
  type WorkspaceChanges,
} from '../domain/workspace';

interface KalemDb extends DBSchema {
  // Stored records are untrusted until they pass the schema: an older or newer app wrote them.
  quotes: { key: string; value: unknown };
  meta: { key: 'settings' | 'counters'; value: unknown };
}

export interface LoadedWorkspace extends Workspace {
  /** Records that failed validation. They stay in the database untouched. */
  unreadableCount: number;
}

export interface WorkspaceRepository {
  load(): Promise<LoadedWorkspace>;
  /** Applies all changes in one transaction: either everything is saved or nothing is. */
  commit(changes: WorkspaceChanges): Promise<void>;
  /** Called when another tab has changed the workspace. Returns an unsubscribe function. */
  onExternalChange(listener: () => void): () => void;
  close(): Promise<void>;
}

const DB_VERSION = 1;

export function createIndexedDbRepository(name = 'kalem'): WorkspaceRepository {
  let connection: Promise<IDBPDatabase<KalemDb>> | undefined;
  const channel = new BroadcastChannel(`${name}-changes`);

  const connect = () => {
    connection ??= openDB<KalemDb>(name, DB_VERSION, {
      upgrade(db) {
        db.createObjectStore('quotes');
        db.createObjectStore('meta');
      },
    }).catch((error: unknown) => {
      connection = undefined; // Let the next call try again.
      throw error;
    });
    return connection;
  };

  return {
    async load() {
      const db = await connect();
      const tx = db.transaction(['quotes', 'meta']);
      const [records, settings, counters] = await Promise.all([
        tx.objectStore('quotes').getAll(),
        tx.objectStore('meta').get('settings'),
        tx.objectStore('meta').get('counters'),
      ]);

      const quotes: Quote[] = [];
      for (const record of records) {
        const result = quoteSchema.safeParse(record);
        if (result.success) quotes.push(result.data);
      }
      return {
        quotes,
        settings: settingsSchema.safeParse(settings).data ?? DEFAULT_SETTINGS,
        counters: countersSchema.safeParse(counters).data ?? {},
        unreadableCount: records.length - quotes.length,
      };
    },

    async commit({ deleteIds = [], put = [], settings, counters }) {
      const db = await connect();
      const tx = db.transaction(['quotes', 'meta'], 'readwrite');
      const quotes = tx.objectStore('quotes');
      const meta = tx.objectStore('meta');
      const requests: Promise<unknown>[] = [tx.done];
      try {
        for (const id of deleteIds) requests.push(quotes.delete(id));
        for (const quote of put) requests.push(quotes.put(quote, quote.id));
        if (settings) requests.push(meta.put(settings, 'settings'));
        if (counters) requests.push(meta.put(counters, 'counters'));
      } catch (error) {
        // A value that cannot be stored throws without ending the transaction, and the requests
        // made before it would still be saved.
        for (const request of requests) request.catch(() => undefined);
        tx.abort();
        throw error;
      }
      await Promise.all(requests);
      channel.postMessage('changed');
    },

    onExternalChange(listener) {
      channel.addEventListener('message', listener);
      return () => {
        channel.removeEventListener('message', listener);
      };
    },

    async close() {
      channel.close();
      (await connection)?.close();
    },
  };
}
