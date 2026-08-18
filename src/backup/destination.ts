export type BackupDestinationErrorCode =
  | 'PERMISSION_REVOKED'
  | 'PROVIDER_UNAVAILABLE'
  | 'WRITE_FAILED'
  | 'INVALID_URI';

export interface BackupDestinationError {
  code: BackupDestinationErrorCode;
  message: string;
}

export interface RecoveryFile {
  uri: string;
  name: string;
  modifiedAt: number;
}

export interface RestoreFile {
  uri: string;
  name: string;
}

export interface BackupDestination {
  chooseTree(): Promise<string | null>;
  listPersistedTreeUris(): Promise<string[]>;
  releaseTree(treeUri: string): Promise<void>;
  hasAccess(treeUri: string): Promise<boolean>;
  writeAtomic(treeUri: string, fileName: string, content: string): Promise<void>;
  listRecoveryFiles(treeUri: string): Promise<RecoveryFile[]>;
  listLatestFiles(treeUri: string): Promise<RecoveryFile[]>;
  deleteFile(treeUri: string, fileUri: string): Promise<void>;
  readFile(fileUri: string): Promise<string>;
  chooseRestoreFile(): Promise<RestoreFile | null>;
}

export function destinationError(
  code: BackupDestinationErrorCode,
  message: string,
): BackupDestinationError {
  return { code, message };
}

export function destinationErrorCode(error: unknown): BackupDestinationErrorCode {
  if (error && typeof error === 'object' && 'code' in error) {
    const code = String(error.code);
    if (['PERMISSION_REVOKED', 'PROVIDER_UNAVAILABLE', 'WRITE_FAILED', 'INVALID_URI'].includes(code)) {
      return code as BackupDestinationErrorCode;
    }
  }
  return 'WRITE_FAILED';
}
