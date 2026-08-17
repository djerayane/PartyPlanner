import type { SqlDatabase } from './client';

const SCHEMA_VERSION = 1;

const MIGRATION_1 = `
  CREATE TABLE events (
    id TEXT PRIMARY KEY NOT NULL,
    name TEXT NOT NULL,
    starts_at TEXT NOT NULL,
    location TEXT,
    capacity INTEGER CHECK (capacity IS NULL OR capacity > 0),
    status TEXT NOT NULL CHECK (status IN ('upcoming', 'active', 'closed')),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    next_entry_number INTEGER NOT NULL DEFAULT 1 CHECK (next_entry_number >= 1)
  );

  CREATE TABLE registrations (
    id TEXT PRIMARY KEY NOT NULL,
    event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
    entry_number INTEGER NOT NULL CHECK (entry_number >= 1),
    phone_e164 TEXT NOT NULL,
    display_name TEXT,
    shared_contact_name TEXT,
    additional_guests INTEGER NOT NULL CHECK (additional_guests >= 0),
    qr_token TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE UNIQUE INDEX registrations_event_entry_number
    ON registrations(event_id, entry_number);
  CREATE UNIQUE INDEX registrations_event_phone_e164
    ON registrations(event_id, phone_e164);
  CREATE UNIQUE INDEX registrations_qr_token
    ON registrations(qr_token);

  CREATE TABLE attendance (
    registration_id TEXT PRIMARY KEY NOT NULL
      REFERENCES registrations(id) ON DELETE CASCADE,
    checked_in_at TEXT NOT NULL,
    method TEXT NOT NULL CHECK (method IN ('qr', 'entry_number'))
  );

  CREATE TABLE blocked_phones (
    phone_e164 TEXT PRIMARY KEY NOT NULL,
    explanation TEXT,
    source_event_id TEXT REFERENCES events(id) ON DELETE SET NULL,
    blocked_at TEXT NOT NULL
  );

  CREATE TABLE settings (
    id INTEGER PRIMARY KEY NOT NULL CHECK (id = 1),
    default_country TEXT NOT NULL,
    contact_lookup_enabled INTEGER NOT NULL CHECK (contact_lookup_enabled IN (0, 1)),
    invitation_message_template TEXT NOT NULL,
    block_explanation_message_template TEXT NOT NULL,
    backup_folder_uri TEXT,
    last_successful_backup_at TEXT,
    backup_status TEXT NOT NULL
      CHECK (backup_status IN ('disabled', 'up_to_date', 'pending', 'failed'))
  );

  INSERT INTO settings (
    id,
    default_country,
    contact_lookup_enabled,
    invitation_message_template,
    block_explanation_message_template,
    backup_folder_uri,
    last_successful_backup_at,
    backup_status
  ) VALUES (1, 'FR', 0, '', '', NULL, NULL, 'disabled');
`;

interface MetadataRow {
  value: string;
}

export async function migrateDatabase(database: SqlDatabase): Promise<void> {
  await database.execAsync('PRAGMA foreign_keys = ON');
  await database.execAsync(`
    CREATE TABLE IF NOT EXISTS metadata (
      key TEXT PRIMARY KEY NOT NULL,
      value TEXT NOT NULL
    );
  `);

  const row = await database.getFirstAsync<MetadataRow>(
    'SELECT value FROM metadata WHERE key = ?',
    ['schema_version'],
  );
  const currentVersion = row ? Number(row.value) : 0;

  if (currentVersion > SCHEMA_VERSION) {
    throw new Error(`Unsupported database schema version: ${currentVersion}`);
  }

  if (currentVersion < 1) {
    await database.withExclusiveTransactionAsync(async (transaction) => {
      await transaction.execAsync(MIGRATION_1);
      await transaction.runAsync(
        'INSERT INTO metadata (key, value) VALUES (?, ?)',
        ['schema_version', String(SCHEMA_VERSION)],
      );
    });
  }
}
