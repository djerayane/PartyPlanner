import type { PartyPlannerRepository } from '@/db/repositories';

export interface RegistrationDeps {
  now(): string;
  randomToken(): Promise<string>;
  repository: PartyPlannerRepository;
}

export interface RegistrationDraft {
  additionalGuests: number;
  blockOverride?: boolean;
  capacityOverride?: boolean;
}

export interface RegistrationContext {
  currentPeople: number;
  capacity: number | null;
  existingRegistrationId?: string | null;
  blockedPhone?: { explanation: string | null } | null;
}

export type RegistrationDecision =
  | { kind: 'allowed'; proposedPeople: number }
  | { kind: 'duplicate'; registrationId: string }
  | { kind: 'block-warning'; explanation: string | null }
  | { kind: 'capacity-warning'; proposedPeople: number; capacity: number }
  | { kind: 'invalid-additional-guests' };

export function evaluateRegistration(
  input: RegistrationDraft,
  context: RegistrationContext,
): RegistrationDecision {
  if (!Number.isInteger(input.additionalGuests) || input.additionalGuests < 0) {
    return { kind: 'invalid-additional-guests' };
  }

  if (context.existingRegistrationId) {
    return {
      kind: 'duplicate',
      registrationId: context.existingRegistrationId,
    };
  }

  if (context.blockedPhone && !input.blockOverride) {
    return {
      kind: 'block-warning',
      explanation: context.blockedPhone.explanation,
    };
  }

  const proposedPeople = context.currentPeople + input.additionalGuests + 1;
  if (
    context.capacity !== null &&
    proposedPeople > context.capacity &&
    !input.capacityOverride
  ) {
    return {
      kind: 'capacity-warning',
      proposedPeople,
      capacity: context.capacity,
    };
  }

  return { kind: 'allowed', proposedPeople };
}
