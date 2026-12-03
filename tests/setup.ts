import 'fake-indexeddb/auto';
import { beforeEach } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import { resetDBConnection } from '../src/lib/db';

// Base vierge pour chaque test.
beforeEach(async () => {
  await resetDBConnection();
  globalThis.indexedDB = new IDBFactory();
});
