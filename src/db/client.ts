import { openDatabaseAsync, type SQLiteDatabase } from 'expo-sqlite';

export type SqlValue = string | number | null | Uint8Array;
export type SqlParameters = SqlValue[];

export interface SqlRunResult {
  changes: number;
  lastInsertRowId: number;
}

export interface SqlDatabase {
  execAsync(source: string): Promise<void>;
  runAsync(source: string, parameters?: SqlParameters): Promise<SqlRunResult>;
  getFirstAsync<T>(source: string, parameters?: SqlParameters): Promise<T | null>;
  getAllAsync<T>(source: string, parameters?: SqlParameters): Promise<T[]>;
  withExclusiveTransactionAsync(task: (database: SqlDatabase) => Promise<void>): Promise<void>;
}

export const PARTYPLANNER_DATABASE_NAME = 'partyplanner.db';

function adaptExpoDatabase(database: SQLiteDatabase): SqlDatabase {
  return {
    execAsync: (source) => database.execAsync(source),
    runAsync: async (source, parameters = []) => {
      const result = await database.runAsync(source, parameters);
      return { changes: result.changes, lastInsertRowId: result.lastInsertRowId };
    },
    getFirstAsync: (source, parameters = []) => database.getFirstAsync(source, parameters),
    getAllAsync: (source, parameters = []) => database.getAllAsync(source, parameters),
    withExclusiveTransactionAsync: (task) =>
      database.withExclusiveTransactionAsync((transaction) => task(adaptExpoDatabase(transaction))),
  };
}

export async function openPartyPlannerDatabase(
  databaseName = PARTYPLANNER_DATABASE_NAME,
): Promise<SqlDatabase> {
  const database = await openDatabaseAsync(databaseName);
  await database.execAsync('PRAGMA foreign_keys = ON');
  return adaptExpoDatabase(database);
}
