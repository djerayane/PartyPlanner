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

function adaptExpoDatabase(
  database: SQLiteDatabase,
  openTransactionConnection: () => Promise<SQLiteDatabase>,
): SqlDatabase {
  return {
    execAsync: (source) => database.execAsync(source),
    runAsync: async (source, parameters = []) => {
      const result = await database.runAsync(source, parameters);
      return { changes: result.changes, lastInsertRowId: result.lastInsertRowId };
    },
    getFirstAsync: (source, parameters = []) => database.getFirstAsync(source, parameters),
    getAllAsync: (source, parameters = []) => database.getAllAsync(source, parameters),
    withExclusiveTransactionAsync: async (task) => {
      const transaction = await openTransactionConnection();
      let began = false;
      try {
        await transaction.execAsync('PRAGMA foreign_keys = ON');
        await transaction.execAsync('BEGIN EXCLUSIVE');
        began = true;
        await task(adaptExpoDatabase(transaction, openTransactionConnection));
        await transaction.execAsync('COMMIT');
        began = false;
      } catch (error) {
        if (began) {
          try {
            await transaction.execAsync('ROLLBACK');
          } catch {
            // Preserve the repository error that caused the rollback.
          }
        }
        throw error;
      } finally {
        await transaction.closeAsync();
      }
    },
  };
}

export async function openPartyPlannerDatabase(
  databaseName = PARTYPLANNER_DATABASE_NAME,
): Promise<SqlDatabase> {
  const database = await openDatabaseAsync(databaseName);
  await database.execAsync('PRAGMA foreign_keys = ON');
  const openTransactionConnection = () =>
    openDatabaseAsync(databaseName, { useNewConnection: true });
  return adaptExpoDatabase(database, openTransactionConnection);
}
