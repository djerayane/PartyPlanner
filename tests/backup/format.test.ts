import {
  exportBackup,
  parseBackup,
  restoreBackup,
  type BackupDataV1,
} from '@/backup/format';

import {
  completedSettings,
  makeEvent,
  makeRegistration,
  TestRepository,
} from '../components/test-repository';

const createdAt = '2026-08-18T09:10:11.000Z';

function dataFixture(): BackupDataV1 {
  return {
    events: [
      makeEvent({ id: 'event-2', name: 'Zèbre' }),
      makeEvent({ id: 'event-1', name: 'Anniversaire' }),
    ],
    registrations: [
      { ...makeRegistration(2), id: 'registration-2' },
      { ...makeRegistration(1), id: 'registration-1' },
    ],
    attendance: [{
      registrationId: 'registration-1',
      checkedInAt: '2026-09-12T18:35:00.000Z',
      method: 'qr',
    }],
    blockedPhones: [{
      phoneE164: '+33699999999',
      explanation: null,
      sourceEventId: 'event-1',
      blockedAt: '2026-08-18T09:00:00.000Z',
    }],
    settings: {
      defaultCountry: 'FR',
      contactLookupEnabled: false,
      invitationMessageTemplate: completedSettings.invitationMessageTemplate,
      blockExplanationMessageTemplate: completedSettings.blockExplanationMessageTemplate,
    },
  };
}

describe('backup format v1', () => {
  test('exports the same canonical JSON regardless of repository insertion order', async () => {
    const data = dataFixture();
    const first = new TestRepository({
      events: data.events,
      registrations: data.registrations,
      attendance: data.attendance,
      settings: completedSettings,
    });
    first.blocks.push(...data.blockedPhones);
    const second = new TestRepository({
      events: [...data.events].reverse(),
      registrations: [...data.registrations].reverse(),
      attendance: [...data.attendance].reverse(),
      settings: completedSettings,
    });
    second.blocks.push(...data.blockedPhones.slice().reverse());

    await expect(exportBackup(first, createdAt)).resolves.toBe(
      await exportBackup(second, createdAt),
    );
    expect(JSON.parse(await exportBackup(first, createdAt))).toMatchObject({
      format: 'partyplanner-backup',
      version: 1,
      createdAt,
      data: {
        events: [{ id: 'event-1' }, { id: 'event-2' }],
        registrations: [{ id: 'registration-1' }, { id: 'registration-2' }],
      },
    });
  });

  test.each([
    [{ format: 'another-app', version: 1, createdAt, data: dataFixture() }],
    [{ format: 'partyplanner-backup', version: 2, createdAt, data: dataFixture() }],
  ])('rejects an unknown format or version before returning data', (input) => {
    expect(() => parseBackup(JSON.stringify(input))).toThrow('BACKUP_INCOMPATIBLE');
  });

  test.each(['events', 'registrations', 'attendance', 'blockedPhones']) (
    'rejects a backup missing the required %s array',
    (field) => {
      const data = { ...dataFixture() } as Record<string, unknown>;
      delete data[field];

      expect(() => parseBackup(JSON.stringify({
        format: 'partyplanner-backup',
        version: 1,
        createdAt,
        data,
      }))).toThrow('BACKUP_INVALID');
    },
  );

  test('normalizes validated restore data into canonical order', () => {
    const envelope = parseBackup(JSON.stringify({
      format: 'partyplanner-backup',
      version: 1,
      createdAt,
      data: dataFixture(),
    }));

    expect(envelope.data.events.map((event) => event.id)).toEqual(['event-1', 'event-2']);
    expect(envelope.data.registrations.map((registration) => registration.id)).toEqual([
      'registration-1',
      'registration-2',
    ]);
    expect(envelope.data.blockedPhones[0]).toEqual({
      phoneE164: '+33699999999',
      explanation: null,
      sourceEventId: 'event-1',
      blockedAt: '2026-08-18T09:00:00.000Z',
    });
  });

  test('preserves a valid arrival time and rejects malformed times', () => {
    const valid = dataFixture();
    valid.registrations[0].arrivalTime = '19:45';

    const envelope = parseBackup(JSON.stringify({
      format: 'partyplanner-backup',
      version: 1,
      createdAt,
      data: valid,
    }));
    expect(envelope.data.registrations.find((item) => item.id === 'registration-2')?.arrivalTime)
      .toBe('19:45');

    valid.registrations[0].arrivalTime = '25:70';
    expect(() => parseBackup(JSON.stringify({
      format: 'partyplanner-backup',
      version: 1,
      createdAt,
      data: valid,
    }))).toThrow('BACKUP_INVALID');
  });

  test('leaves repository data unchanged when restore validation fails', async () => {
    const repository = new TestRepository({ events: [makeEvent()] });
    const before = await repository.exportBackupData();
    const invalid = JSON.stringify({
      format: 'partyplanner-backup',
      version: 1,
      createdAt,
      data: { ...dataFixture(), registrations: [{ id: 12 }] },
    });

    await expect(restoreBackup(repository, invalid)).rejects.toThrow('BACKUP_INVALID');
    await expect(repository.exportBackupData()).resolves.toEqual(before);
  });
});
