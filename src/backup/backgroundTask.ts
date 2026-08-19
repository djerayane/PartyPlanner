import {
  BackgroundTaskResult,
  registerTaskAsync,
} from 'expo-background-task';
import { isRunningInExpoGo } from 'expo';
import * as TaskManager from 'expo-task-manager';

import { openPartyPlannerDatabase } from '@/db/client';
import { migrateDatabase } from '@/db/migrations';
import { createPartyPlannerRepository } from '@/db/repositories';
import { documentTreeDestination } from '../../modules/partyplanner-document-tree';

import { BackupService } from './backupService';
import { createGoogleAuthorization } from '@/auth/googleAuthorization';
import { createDriveAppDataClient } from './driveAppData';
import { createCloudBackupDestination } from './cloudDestination';
import { GoogleBackupService } from './googleBackupService';

export const PARTYPLANNER_BACKUP_TASK = 'partyplanner-opportunistic-backup';

if (!TaskManager.isTaskDefined(PARTYPLANNER_BACKUP_TASK)) {
  TaskManager.defineTask(PARTYPLANNER_BACKUP_TASK, async () => {
    try {
      const database = await openPartyPlannerDatabase();
      await migrateDatabase(database);
      const repository = createPartyPlannerRepository(database);
      const settings = await repository.getSettings();
      if (
        settings.backupConnectionState === 'connected'
        && settings.backupInstallationId
        && ['pending', 'failed'].includes(settings.backupStatus)
      ) {
        const authorization = createGoogleAuthorization(
          process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID ?? '',
        );
        const service = new GoogleBackupService({
          repository,
          destination: createCloudBackupDestination(createDriveAppDataClient(
            () => authorization.getAccessToken(),
          )),
          installationId: settings.backupInstallationId,
        });
        await service.flush();
        return (await repository.getSettings()).backupStatus === 'failed'
          ? BackgroundTaskResult.Failed
          : BackgroundTaskResult.Success;
      }
      if (
        !settings.backupFolderUri
        || settings.backupFolderUri === 'google-drive-appdata'
        || !['pending', 'failed'].includes(settings.backupStatus)
      ) return BackgroundTaskResult.Success;

      const service = new BackupService({
        repository,
        destination: documentTreeDestination,
        initialStatus: {
          state: settings.backupStatus,
          lastSuccessfulAt: settings.lastSuccessfulBackupAt,
          errorCode: null,
        },
      });
      await service.flush();
      return service.getStatus().state === 'failed'
        ? BackgroundTaskResult.Failed
        : BackgroundTaskResult.Success;
    } catch {
      return BackgroundTaskResult.Failed;
    }
  });
}

export async function registerBackupBackgroundTask(): Promise<void> {
  // Android treats this as an inexact minimum and chooses the actual execution time.
  if (isRunningInExpoGo()) return;
  await registerTaskAsync(PARTYPLANNER_BACKUP_TASK, { minimumInterval: 15 });
}
