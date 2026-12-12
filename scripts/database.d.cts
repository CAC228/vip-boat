import type { PoolClient, PoolConfig } from "pg";

export type StorageInfo = {
  stage: string;
  started: number;
  schema?: string;
  version?: number;
  migration?: string;
};

export const supported: number;
export function problem(code: string): Error;
export function connection(): PoolConfig;
export function inspect(client: PoolClient, info: StorageInfo): Promise<{ hasCore: boolean; hasAdminQueries: boolean; applied: Set<string> }>;
export function diagnostic(info: StorageInfo, error?: unknown): Record<string, unknown>;
