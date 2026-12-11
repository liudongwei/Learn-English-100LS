import * as SQLite from 'expo-sqlite';
import type { SqlExecutor, SqlParam, SqlRunResult } from './executor';

const DB_NAME = 'ls100_v2.db';

/**
 * 隔离 `expo-sqlite` 原生引用的适配器文件。
 * 业务层 schema / repository / migration / backup 均只依赖纯接口 SqlExecutor。
 */
export async function openExpoSqlExecutor(
  dbName: string = DB_NAME
): Promise<SqlExecutor> {
  const nativeDb = await SQLite.openDatabaseAsync(dbName);

  return {
    async execAsync(sql: string): Promise<void> {
      await nativeDb.execAsync(sql);
    },
    async runAsync(
      sql: string,
      params: readonly SqlParam[] = []
    ): Promise<SqlRunResult> {
      const res = await nativeDb.runAsync(
        sql,
        params as SQLite.SQLiteBindParams
      );
      return {
        changes: res.changes,
        lastInsertRowId: res.lastInsertRowId,
      };
    },
    async getFirstAsync<T>(
      sql: string,
      params: readonly SqlParam[] = []
    ): Promise<T | null> {
      return nativeDb.getFirstAsync<T>(sql, params as SQLite.SQLiteBindParams);
    },
    async getAllAsync<T>(
      sql: string,
      params: readonly SqlParam[] = []
    ): Promise<T[]> {
      return nativeDb.getAllAsync<T>(sql, params as SQLite.SQLiteBindParams);
    },
    async withTransactionAsync<T>(task: () => Promise<T>): Promise<T> {
      let result!: T;
      await nativeDb.withTransactionAsync(async () => {
        result = await task();
      });
      return result;
    },
  };
}
