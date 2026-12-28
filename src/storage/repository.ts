import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { ZodType } from 'zod';
import { backupReminderSchema, DEFAULT_BACKUP_REMINDER } from '../domain/backup-reminder';
import { jobSchema } from '../domain/job';
import { LIBRARY_KINDS, librarySchemas } from '../domain/library';
import { storedQuoteSchema } from '../domain/migrate';
import { countersSchema } from '../domain/numbering';
import {
  DEFAULT_SETTINGS,
  settingsSchema,
  type RecordChanges,
  type Workspace,
  type WorkspaceChanges,
} from '../domain/workspace';

interface KalemDb extends DBSchema {
  // Stored records are untrusted until they pass the schema: an older or newer app wrote them.
  quotes: { key: string; value: unknown };
  meta: { key: 'settings' | 'counters' | 'backupReminder'; value: unknown };
  clients: { key: string; value: unknown };
  catalog: { key: string; value: unknown };
  templates: { key: string; value: unknown };
  jobs: { key: string; value: unknown };
}

export interface LoadedWorkspace extends Workspace {
  /** Records that failed validation. They stay in the database untouched. */
  unreadableCount: number;
}

export interface WorkspaceRepository {
  /**
   * Calls `onBlocked` when another tab with an older version of the app is still open. The database
   * cannot be upgraded until that tab is closed; loading then continues by itself.
   */
  load(onBlocked?: () => void): Promise<LoadedWorkspace>;
  /** Applies all changes in one transaction: either everything is saved or nothing is. */
  commit(changes: WorkspaceChanges): Promise<void>;
  /** Called when another tab has changed the workspace. Returns an unsubscribe function. */
  onExternalChange(listener: () => void): () => void;
  /**
   * Called when a newer version of the app, in another tab, needs to upgrade the database. This
   * tab can still save for `RELEASE_DELAY_MS` and has to be reloaded afterwards.
   */
  onOutdated(listener: () => void): () => void;
  close(): Promise<void>;
}

/**
 * v1: quotes and meta. v2: the library. v3: jobs. v4: only fields, which an older app that is still
 * open in another tab would drop when it saves; raising the version makes that tab stop. An upgrade
 * never touches existing records.
 */
const DB_VERSION = 4;
const RECORD_STORES = ['quotes', ...LIBRARY_KINDS, 'jobs'] as const;
const ALL_STORES = [...RECORD_STORES, 'meta'] as const;

/** Longer than the editor waits before it saves, so that nothing typed gets lost. */
export const RELEASE_DELAY_MS = 1_500;

function readAll<T>(records: unknown[], schema: ZodType<T>): T[] {
  return records.flatMap((record) => {
    const result = schema.safeParse(record);
    return result.success ? [result.data] : [];
  });
}

export function createIndexedDbRepository(name = 'kalem'): WorkspaceRepository {
  let connection: Promise<IDBPDatabase<KalemDb>> | undefined;
  const outdatedListeners = new Set<() => void>();
  const channel = new BroadcastChannel(`${name}-changes`);

  const connect = (onBlocked?: () => void) => {
    connection ??= openDB<KalemDb>(name, DB_VERSION, {
      upgrade(db, oldVersion) {
        if (oldVersion < 1) {
          db.createObjectStore('quotes');
          db.createObjectStore('meta');
        }
        if (oldVersion < 2) {
          for (const kind of LIBRARY_KINDS) db.createObjectStore(kind);
        }
        if (oldVersion < 3) db.createObjectStore('jobs');
      },
      blocked() {
        onBlocked?.();
      },
      blocking(_current, _requested, event) {
        for (const listener of outdatedListeners) listener();
        const db = event.target as IDBDatabase;
        setTimeout(() => {
          db.close();
          connection = undefined;
        }, RELEASE_DELAY_MS);
      },
    }).catch((error: unknown) => {
      connection = undefined; // Let the next call try again.
      throw error;
    });
    return connection;
  };

  return {
    async load(onBlocked) {
      const db = await connect(onBlocked);
      const tx = db.transaction(ALL_STORES);
      const [records, clients, catalog, templates, jobs, ...meta] = await Promise.all([
        tx.objectStore('quotes').getAll(),
        tx.objectStore('clients').getAll(),
        tx.objectStore('catalog').getAll(),
        tx.objectStore('templates').getAll(),
        tx.objectStore('jobs').getAll(),
        tx.objectStore('meta').get('settings'),
        tx.objectStore('meta').get('counters'),
        tx.objectStore('meta').get('backupReminder'),
      ]);
      const [settings, counters, backupReminder] = meta;

      const loaded = {
        quotes: readAll(records, storedQuoteSchema),
        clients: readAll(clients, librarySchemas.clients),
        catalog: readAll(catalog, librarySchemas.catalog),
        templates: readAll(templates, librarySchemas.templates),
        jobs: readAll(jobs, jobSchema),
      };
      const stored = { quotes: records, clients, catalog, templates, jobs };
      return {
        ...loaded,
        settings: settingsSchema.safeParse(settings).data ?? DEFAULT_SETTINGS,
        counters: countersSchema.safeParse(counters).data ?? {},
        backupReminder:
          backupReminderSchema.safeParse(backupReminder).data ?? DEFAULT_BACKUP_REMINDER,
        unreadableCount: RECORD_STORES.reduce(
          (total, store) => total + stored[store].length - loaded[store].length,
          0,
        ),
      };
    },

    async commit({ settings, counters, backupReminder, ...changes }) {
      const db = await connect();
      const tx = db.transaction(ALL_STORES, 'readwrite');
      const meta = tx.objectStore('meta');
      const requests: Promise<unknown>[] = [tx.done];
      try {
        for (const store of RECORD_STORES) {
          const records = tx.objectStore(store);
          const { deleteIds = [], put = [] }: RecordChanges<{ id: string }> =
            (store === 'quotes' ? changes : changes[store]) ?? {};
          for (const id of deleteIds) requests.push(records.delete(id));
          for (const record of put) requests.push(records.put(record, record.id));
        }
        if (settings) requests.push(meta.put(settings, 'settings'));
        if (counters) requests.push(meta.put(counters, 'counters'));
        if (backupReminder) requests.push(meta.put(backupReminder, 'backupReminder'));
        // Without this the browser waits for the page to answer once more, and drops the changes if
        // the page is closed first. It mattered for long quotes.
        tx.commit();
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

    onOutdated(listener) {
      outdatedListeners.add(listener);
      return () => outdatedListeners.delete(listener);
    },

    async close() {
      channel.close();
      (await connection)?.close();
    },
  };
}
