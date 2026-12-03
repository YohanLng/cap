import { useEffect, useRef, useState } from 'react';
import { subscribe, type TableName } from './db';

/**
 * Exécute une requête IndexedDB et la relance dès qu'une des tables observées change.
 * Renvoie undefined pendant le premier chargement.
 */
export function useLive<T>(query: () => Promise<T>, tables: TableName[], deps: unknown[] = []): T | undefined {
  const [value, setValue] = useState<T | undefined>(undefined);
  const queryRef = useRef(query);
  queryRef.current = query;

  useEffect(() => {
    let alive = true;
    let seq = 0;
    const run = () => {
      const mine = ++seq;
      queryRef.current().then(
        (v) => alive && mine === seq && setValue(v),
        (err) => console.error('Lecture locale impossible', err),
      );
    };
    run();
    const unsub = subscribe((changed) => {
      if (tables.some((t) => changed.has(t))) run();
    });
    return () => {
      alive = false;
      unsub();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  return value;
}
