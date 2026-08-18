import { requireOptionalNativeModule } from 'expo';

import {
  destinationError,
  type BackupDestination,
  type RecoveryFile,
  type RestoreFile,
} from '../../src/backup/destination';

export interface PartyPlannerDocumentTreeNativeModule {
  chooseTree(): Promise<string | null>;
  listPersistedTreeUris(): Promise<string[]>;
  releasePersistableUriPermission(treeUri: string): Promise<void>;
  hasAccess(treeUri: string): Promise<boolean>;
  writeAtomic(treeUri: string, fileName: string, content: string): Promise<void>;
  listRecoveryFiles(treeUri: string): Promise<RecoveryFile[]>;
  listLatestFiles(treeUri: string): Promise<RecoveryFile[]>;
  deleteFile(treeUri: string, fileUri: string): Promise<void>;
  readFile(fileUri: string): Promise<string>;
  chooseRestoreFile(): Promise<RestoreFile | null>;
}

const nativeModule = requireOptionalNativeModule<PartyPlannerDocumentTreeNativeModule>(
  'PartyPlannerDocumentTree',
);

export function createDocumentTreeDestination(
  native: PartyPlannerDocumentTreeNativeModule | null,
): BackupDestination {
  const required = (): PartyPlannerDocumentTreeNativeModule => {
    if (!native) {
      throw destinationError(
        'PROVIDER_UNAVAILABLE',
        'Le sélecteur de documents Android est indisponible.',
      );
    }
    return native;
  };
  return {
    chooseTree: async () => required().chooseTree(),
    listPersistedTreeUris: async () => required().listPersistedTreeUris(),
    releaseTree: async (treeUri) => required().releasePersistableUriPermission(treeUri),
    hasAccess: async (treeUri) => required().hasAccess(treeUri),
    writeAtomic: async (treeUri, fileName, content) =>
      required().writeAtomic(treeUri, fileName, content),
    listRecoveryFiles: async (treeUri) => required().listRecoveryFiles(treeUri),
    listLatestFiles: async (treeUri) => required().listLatestFiles(treeUri),
    deleteFile: async (treeUri, fileUri) => required().deleteFile(treeUri, fileUri),
    readFile: async (fileUri) => required().readFile(fileUri),
    chooseRestoreFile: async () => required().chooseRestoreFile(),
  };
}

export const documentTreeDestination = createDocumentTreeDestination(nativeModule);

export default nativeModule;
