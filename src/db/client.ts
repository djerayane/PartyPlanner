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

class DatabaseOperationQueue {
  private tail: Promise<void> = Promise.resolve();

  run<T>(operation: () => Promise<T>): Promise<T> {
    const result = this.tail.then(operation, operation);
    this.tail = result.then(() => undefined, () => undefined);
    return result;
  }
}

const operationQueues = new Map<string, DatabaseOperationQueue>();

function getOperationQueue(databaseName: string): DatabaseOperationQueue {
  const existing = operationQueues.get(databaseName);
  if (existing) return existing;
  const queue = new DatabaseOperationQueue();
  operationQueues.set(databaseName, queue);
  return queue;
}

function adaptExpoDatabase(
  database: SQLiteDatabase,
  openTransactionConnection: () => Promise<SQLiteDatabase>,
  operationQueue: DatabaseOperationQueue,
  serializeOperations = true,
): SqlDatabase {
  const run = <T>(operation: () => Promise<T>) =>
    serializeOperations ? operationQueue.run(operation) : operation();

  return {
    execAsync: (source) => run(() => database.execAsync(source)),
    runAsync: (source, parameters = []) => run(async () => {
      const result = await database.runAsync(source, parameters);
      return { changes: result.changes, lastInsertRowId: result.lastInsertRowId };
    }),
    getFirstAsync: (source, parameters = []) =>
      run(() => database.getFirstAsync(source, parameters)),
    getAllAsync: (source, parameters = []) =>
      run(() => database.getAllAsync(source, parameters)),
    withExclusiveTransactionAsync: (task) => run(async () => {
      const transaction = await openTransactionConnection();
      let began = false;
      try {
        await transaction.execAsync('PRAGMA foreign_keys = ON');
        await transaction.execAsync('BEGIN EXCLUSIVE');
        began = true;
        await task(adaptExpoDatabase(
          transaction,
          openTransactionConnection,
          operationQueue,
          false,
        ));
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
    }),
  };
}

export async function openPartyPlannerDatabase(
  databaseName = PARTYPLANNER_DATABASE_NAME,
): Promise<SqlDatabase> {
  const operationQueue = getOperationQueue(databaseName);
  const database = await openDatabaseAsync(databaseName);
  await operationQueue.run(() => database.execAsync('PRAGMA foreign_keys = ON'));
  const openTransactionConnection = () =>
    openDatabaseAsync(databaseName, { useNewConnection: true });
  return adaptExpoDatabase(database, openTransactionConnection, operationQueue);
}
