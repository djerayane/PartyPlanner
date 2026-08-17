import { evaluateRegistration } from '@/domain/registration';

describe('evaluateRegistration', () => {
  test('counts the primary guest plus additional guests', () => {
    expect(
      evaluateRegistration(
        { additionalGuests: 2 },
        { currentPeople: 10, capacity: null },
      ),
    ).toEqual({ kind: 'allowed', proposedPeople: 13 });
  });

  test('allows a registration that reaches capacity exactly', () => {
    expect(
      evaluateRegistration(
        { additionalGuests: 0 },
        { currentPeople: 49, capacity: 50 },
      ),
    ).toEqual({ kind: 'allowed', proposedPeople: 50 });
  });

  test('warns when the proposed people total exceeds capacity', () => {
    expect(
      evaluateRegistration(
        { additionalGuests: 2 },
        { currentPeople: 49, capacity: 50 },
      ),
    ).toEqual({ kind: 'capacity-warning', proposedPeople: 52, capacity: 50 });
  });

  test('allows an explicit capacity override without hiding the resulting total', () => {
    expect(
      evaluateRegistration(
        { additionalGuests: 2, capacityOverride: true },
        { currentPeople: 49, capacity: 50 },
      ),
    ).toEqual({ kind: 'allowed', proposedPeople: 52 });
  });

  test('requires an explicit override for a blocked phone and preserves its explanation', () => {
    const context = {
      currentPeople: 10,
      capacity: 50,
      blockedPhone: { explanation: 'Absence non signalée' },
    };

    expect(evaluateRegistration({ additionalGuests: 0 }, context)).toEqual({
      kind: 'block-warning',
      explanation: 'Absence non signalée',
    });
    expect(
      evaluateRegistration({ additionalGuests: 0, blockOverride: true }, context),
    ).toEqual({ kind: 'allowed', proposedPeople: 11 });
  });

  test('returns the existing registration before block and capacity warnings', () => {
    expect(
      evaluateRegistration(
        { additionalGuests: 2 },
        {
          currentPeople: 49,
          capacity: 50,
          existingRegistrationId: 'registration-existing',
          blockedPhone: { explanation: 'Absence non signalée' },
        },
      ),
    ).toEqual({
      kind: 'duplicate',
      registrationId: 'registration-existing',
    });
  });

  test.each([-1, 1.5])('rejects invalid additional guest count %p', (additionalGuests) => {
    expect(
      evaluateRegistration(
        { additionalGuests },
        { currentPeople: 0, capacity: null },
      ),
    ).toEqual({ kind: 'invalid-additional-guests' });
  });
});
