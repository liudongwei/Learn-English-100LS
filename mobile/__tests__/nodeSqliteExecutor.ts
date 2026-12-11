/// <reference types="node" />
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import type {
  KeyValueStore,
  SqlExecutor,
  SqlParam,
  SqlRunResult,
} from '../src/db/executor';

export interface NodeTestDatabase {
  executor: SqlExecutor;
  close: () => void;
}

/**
 * 基于 Node 22 内置 `node:sqlite` (`DatabaseSync`) 的真实内存 SQLite 适配器，
 * 实现生产契约 `SqlExecutor`，在 Windows 与 Linux CI 零额外依赖运行真实 SQL 测试。
 */
export function createNodeSqliteExecutor(): NodeTestDatabase {
  const db = new DatabaseSync(':memory:');
  let txDepth = 0;

  const toBindParams = (params: readonly SqlParam[]): SQLInputValue[] =>
    params.map((p) => p as SQLInputValue);

  const executor: SqlExecutor = {
    async execAsync(sql: string): Promise<void> {
      db.exec(sql);
    },

    async runAsync(
      sql: string,
      params: readonly SqlParam[] = []
    ): Promise<SqlRunResult> {
      const stmt = db.prepare(sql);
      const res = stmt.run(...toBindParams(params));
      return {
        changes: Number(res.changes),
        lastInsertRowId: Number(res.lastInsertRowid),
      };
    },

    async getFirstAsync<T>(
      sql: string,
      params: readonly SqlParam[] = []
    ): Promise<T | null> {
      const stmt = db.prepare(sql);
      const row = stmt.get(...toBindParams(params));
      return row ? ({ ...row } as T) : null;
    },

    async getAllAsync<T>(
      sql: string,
      params: readonly SqlParam[] = []
    ): Promise<T[]> {
      const stmt = db.prepare(sql);
      const rows = stmt.all(...toBindParams(params));
      return rows.map((row) => ({ ...row }) as T);
    },

    async withTransactionAsync<T>(task: () => Promise<T>): Promise<T> {
      const savepoint = txDepth > 0 ? `sp_${txDepth}` : null;
      db.exec(savepoint ? `SAVEPOINT ${savepoint}` : 'BEGIN');
      txDepth += 1;
      try {
        const result = await task();
        txDepth -= 1;
        db.exec(savepoint ? `RELEASE SAVEPOINT ${savepoint}` : 'COMMIT');
        return result;
      } catch (err) {
        txDepth -= 1;
        db.exec(
          savepoint
            ? `ROLLBACK TO SAVEPOINT ${savepoint}; RELEASE SAVEPOINT ${savepoint}`
            : 'ROLLBACK'
        );
        throw err;
      }
    },
  };

  return {
    executor,
    close: () => db.close(),
  };
}

export function createMemoryKeyValueStore(
  initial: Record<string, string> = {}
): KeyValueStore & { snapshot: () => Record<string, string> } {
  const store = new Map<string, string>(Object.entries(initial));
  return {
    async getItem(key: string): Promise<string | null> {
      return store.get(key) ?? null;
    },
    async setItem(key: string, value: string): Promise<void> {
      store.set(key, value);
    },
    snapshot(): Record<string, string> {
      return Object.fromEntries(store.entries());
    },
  };
}
