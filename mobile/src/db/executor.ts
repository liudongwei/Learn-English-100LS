/**
 * 可注入的轻量 SQL 执行器契约（零原生依赖）。
 * - App 运行时由 `sqliteAdapter.ts` 绑定 `expo-sqlite`；
 * - Node 22 CI 测试环境可由 QA 直接注入 `node:sqlite` 执行真实 SQL 集成测试。
 */

export type SqlParam = string | number | null | Uint8Array;

export interface SqlRunResult {
  changes: number;
  lastInsertRowId: number;
}

export interface SqlExecutor {
  execAsync(sql: string): Promise<void>;
  runAsync(sql: string, params?: readonly SqlParam[]): Promise<SqlRunResult>;
  getFirstAsync<T>(sql: string, params?: readonly SqlParam[]): Promise<T | null>;
  getAllAsync<T>(sql: string, params?: readonly SqlParam[]): Promise<T[]>;
  withTransactionAsync<T>(task: () => Promise<T>): Promise<T>;
}

export interface KeyValueStore {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
}
