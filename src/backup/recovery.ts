import type { CloudBackupDestination } from './cloudDestination';
import { restoreBackup, type RestoreSummary } from './format';
import type { PartyPlannerRepository } from '@/db/repositories';

export type RecoveryResult =
  | { kind: 'no_remote' }
  | { kind: 'restored'; summary: RestoreSummary; createdAt: string }
  | { kind: 'local_conflict'; createdAt: string };

export async function recoverAfterSignIn(
  repository: PartyPlannerRepository,
  destination: CloudBackupDestination,
): Promise<RecoveryResult> {
  const remote = await destination.getCurrent();
  if (!remote) return { kind: 'no_remote' };
  if (await repository.hasMeaningfulUserData()) {
    return { kind: 'local_conflict', createdAt: remote.createdAt };
  }
  const summary = await restoreBackup(repository, remote.content);
  return { kind: 'restored', summary, createdAt: remote.createdAt };
}
