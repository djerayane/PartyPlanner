import type { SqlDatabase } from './client';

const SCHEMA_VERSION = 5;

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

const MIGRATION_2 = `
  ALTER TABLE settings ADD COLUMN backup_generation INTEGER NOT NULL DEFAULT 0
    CHECK (backup_generation >= 0);
  ALTER TABLE settings ADD COLUMN backup_claim_owner TEXT;
  ALTER TABLE settings ADD COLUMN backup_claim_generation INTEGER;
  ALTER TABLE settings ADD COLUMN backup_claim_expires_at TEXT;
`;

const MIGRATION_3 = `
  CREATE TRIGGER backup_events_insert AFTER INSERT ON events BEGIN
    UPDATE settings SET
      backup_generation = backup_generation + 1,
      backup_status = CASE WHEN backup_folder_uri IS NULL THEN 'disabled' ELSE 'pending' END
    WHERE id = 1;
  END;
  CREATE TRIGGER backup_events_update
  AFTER UPDATE OF name, starts_at, location, capacity, status, created_at, updated_at ON events BEGIN
    UPDATE settings SET
      backup_generation = backup_generation + 1,
      backup_status = CASE WHEN backup_folder_uri IS NULL THEN 'disabled' ELSE 'pending' END
    WHERE id = 1;
  END;
  CREATE TRIGGER backup_events_delete AFTER DELETE ON events BEGIN
    UPDATE settings SET
      backup_generation = backup_generation + 1,
      backup_status = CASE WHEN backup_folder_uri IS NULL THEN 'disabled' ELSE 'pending' END
    WHERE id = 1;
  END;

  CREATE TRIGGER backup_registrations_insert AFTER INSERT ON registrations BEGIN
    UPDATE settings SET
      backup_generation = backup_generation + 1,
      backup_status = CASE WHEN backup_folder_uri IS NULL THEN 'disabled' ELSE 'pending' END
    WHERE id = 1;
  END;
  CREATE TRIGGER backup_registrations_update AFTER UPDATE ON registrations BEGIN
    UPDATE settings SET
      backup_generation = backup_generation + 1,
      backup_status = CASE WHEN backup_folder_uri IS NULL THEN 'disabled' ELSE 'pending' END
    WHERE id = 1;
  END;
  CREATE TRIGGER backup_registrations_delete AFTER DELETE ON registrations BEGIN
    UPDATE settings SET
      backup_generation = backup_generation + 1,
      backup_status = CASE WHEN backup_folder_uri IS NULL THEN 'disabled' ELSE 'pending' END
    WHERE id = 1;
  END;

  CREATE TRIGGER backup_attendance_insert AFTER INSERT ON attendance BEGIN
    UPDATE settings SET
      backup_generation = backup_generation + 1,
      backup_status = CASE WHEN backup_folder_uri IS NULL THEN 'disabled' ELSE 'pending' END
    WHERE id = 1;
  END;
  CREATE TRIGGER backup_attendance_update AFTER UPDATE ON attendance BEGIN
    UPDATE settings SET
      backup_generation = backup_generation + 1,
      backup_status = CASE WHEN backup_folder_uri IS NULL THEN 'disabled' ELSE 'pending' END
    WHERE id = 1;
  END;
  CREATE TRIGGER backup_attendance_delete AFTER DELETE ON attendance BEGIN
    UPDATE settings SET
      backup_generation = backup_generation + 1,
      backup_status = CASE WHEN backup_folder_uri IS NULL THEN 'disabled' ELSE 'pending' END
    WHERE id = 1;
  END;

  CREATE TRIGGER backup_blocked_phones_insert AFTER INSERT ON blocked_phones BEGIN
    UPDATE settings SET
      backup_generation = backup_generation + 1,
      backup_status = CASE WHEN backup_folder_uri IS NULL THEN 'disabled' ELSE 'pending' END
    WHERE id = 1;
  END;
  CREATE TRIGGER backup_blocked_phones_update AFTER UPDATE ON blocked_phones BEGIN
    UPDATE settings SET
      backup_generation = backup_generation + 1,
      backup_status = CASE WHEN backup_folder_uri IS NULL THEN 'disabled' ELSE 'pending' END
    WHERE id = 1;
  END;
  CREATE TRIGGER backup_blocked_phones_delete AFTER DELETE ON blocked_phones BEGIN
    UPDATE settings SET
      backup_generation = backup_generation + 1,
      backup_status = CASE WHEN backup_folder_uri IS NULL THEN 'disabled' ELSE 'pending' END
    WHERE id = 1;
  END;

  CREATE TRIGGER backup_user_settings_update
  AFTER UPDATE OF default_country, contact_lookup_enabled,
    invitation_message_template, block_explanation_message_template ON settings BEGIN
    UPDATE settings SET
      backup_generation = backup_generation + 1,
      backup_status = CASE WHEN backup_folder_uri IS NULL THEN 'disabled' ELSE 'pending' END
    WHERE id = 1;
  END;
`;

const MIGRATION_4 = `
  ALTER TABLE settings ADD COLUMN backup_account_email TEXT;
  ALTER TABLE settings ADD COLUMN backup_installation_id TEXT;
  ALTER TABLE settings ADD COLUMN backup_remote_file_id TEXT;
  ALTER TABLE settings ADD COLUMN backup_remote_revision TEXT;
  ALTER TABLE settings ADD COLUMN backup_connection_state TEXT NOT NULL DEFAULT 'disabled'
    CHECK (backup_connection_state IN (
      'disabled', 'connected', 'reauthorization_required', 'conflict'
    ));
`;

const MIGRATION_5 = `
  ALTER TABLE registrations ADD COLUMN arrival_time TEXT
    CHECK (
      arrival_time IS NULL OR (
        arrival_time GLOB '[0-2][0-9]:[0-5][0-9]'
        AND substr(arrival_time, 1, 2) BETWEEN '00' AND '23'
      )
    );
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
  let currentVersion = row ? Number(row.value) : 0;

  if (currentVersion > SCHEMA_VERSION) {
    throw new Error(`Unsupported database schema version: ${currentVersion}`);
  }

  if (currentVersion < 1) {
    await database.withExclusiveTransactionAsync(async (transaction) => {
      await transaction.execAsync(MIGRATION_1);
      await transaction.runAsync(
        'INSERT INTO metadata (key, value) VALUES (?, ?)',
        ['schema_version', '1'],
      );
    });
    currentVersion = 1;
  }

  if (currentVersion < 2) {
    await database.withExclusiveTransactionAsync(async (transaction) => {
      await transaction.execAsync(MIGRATION_2);
      await transaction.runAsync(
        'UPDATE metadata SET value = ? WHERE key = ?',
        ['2', 'schema_version'],
      );
    });
    currentVersion = 2;
  }

  if (currentVersion < 3) {
    await database.withExclusiveTransactionAsync(async (transaction) => {
      await transaction.execAsync(MIGRATION_3);
      await transaction.runAsync(
        'UPDATE metadata SET value = ? WHERE key = ?',
        ['3', 'schema_version'],
      );
    });
    currentVersion = 3;
  }

  if (currentVersion < 4) {
    await database.withExclusiveTransactionAsync(async (transaction) => {
      await transaction.execAsync(MIGRATION_4);
      await transaction.runAsync(
        'UPDATE metadata SET value = ? WHERE key = ?',
        ['4', 'schema_version'],
      );
    });
    currentVersion = 4;
  }

  if (currentVersion < 5) {
    await database.withExclusiveTransactionAsync(async (transaction) => {
      await transaction.execAsync(MIGRATION_5);
      await transaction.runAsync(
        'UPDATE metadata SET value = ? WHERE key = ?',
        [String(SCHEMA_VERSION), 'schema_version'],
      );
    });
  }
}
