import { randomUUID } from 'expo-crypto';
import { AppState } from 'react-native';
import {
  createContext,
  use,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type PropsWithChildren,
} from 'react';

import { openPartyPlannerDatabase } from '@/db/client';
import { migrateDatabase } from '@/db/migrations';
import {
  createPartyPlannerRepository,
  type PartyPlannerRepository,
} from '@/db/repositories';
import type {
  AppSettings,
  EventRecord,
  RegistrationRecord,
  UpdateSettingsInput,
} from '@/domain/types';
import { fr } from '@/copy/fr';
import {
  BackupService,
  createBackupAwareRepository,
  type BackupServiceStatus,
} from '@/backup/backupService';
import type { BackupDestination } from '@/backup/destination';
import type { RestoreSummary } from '@/backup/format';
import { documentTreeDestination } from '../../modules/partyplanner-document-tree';
import { registerBackupBackgroundTask } from '@/backup/backgroundTask';
import { createGoogleAuthorization, type GoogleAuthorization } from '@/auth/googleAuthorization';
import { createDriveAppDataClient } from '@/backup/driveAppData';
import { createCloudBackupDestination } from '@/backup/cloudDestination';
import { GoogleBackupService } from '@/backup/googleBackupService';
import { recoverAfterSignIn, type RecoveryResult } from '@/backup/recovery';

type ServiceStatus = 'loading' | 'ready' | 'error';

export interface AppServices {
  status: ServiceStatus;
  error: unknown;
  repository: PartyPlannerRepository | null;
  settings: AppSettings | null;
  onboardingComplete: boolean;
  now(): string;
  createId(): string;
  retryInitialization(): void;
  completeOnboarding(input: { defaultCountry: string; contactLookupEnabled: boolean }): Promise<void>;
  updateSettings(input: UpdateSettingsInput): Promise<AppSettings>;
  backupStatus: BackupServiceStatus;
  chooseBackupFolder(): Promise<boolean>;
  disableBackup(): Promise<void>;
  backupNow(): Promise<void>;
  retryBackup(): Promise<void>;
  restoreBackup(): Promise<RestoreSummary | null>;
  connectGoogleBackup(): Promise<RecoveryResult>;
  disconnectGoogleBackup(): Promise<void>;
  deleteGoogleBackup(): Promise<void>;
}

export interface UpcomingEventSummary {
  event: EventRecord;
  registrations: RegistrationRecord[];
  expectedPeople: number;
  checkedInPeople: number;
}

export type UpcomingEventsState =
  | { status: 'loading'; data: UpcomingEventSummary[]; error: null }
  | { status: 'ready'; data: UpcomingEventSummary[]; error: null }
  | { status: 'error'; data: UpcomingEventSummary[]; error: unknown };

interface AppServicesProviderProps extends PropsWithChildren {
  initialize?: () => Promise<PartyPlannerRepository>;
  now?: () => string;
  createId?: () => string;
  backupDestination?: BackupDestination;
  googleAuthorization?: GoogleAuthorization;
  driveFetch?: typeof fetch;
}

const AppServicesContext = createContext<AppServices | null>(null);

let refreshVersion = 0;
const refreshListeners = new Set<() => void>();

export function refreshAppData(): void {
  refreshVersion += 1;
  for (const listener of refreshListeners) listener();
}

function subscribeToRefresh(listener: () => void): () => void {
  refreshListeners.add(listener);
  return () => refreshListeners.delete(listener);
}

function getRefreshVersion(): number {
  return refreshVersion;
}

async function initializeRepository(): Promise<PartyPlannerRepository> {
  const database = await openPartyPlannerDatabase();
  await migrateDatabase(database);
  return createPartyPlannerRepository(database);
}

function hasCompletedOnboarding(settings: AppSettings | null): boolean {
  return Boolean(settings?.invitationMessageTemplate.trim());
}

export function AppServicesProvider({
  children,
  initialize = initializeRepository,
  now = () => new Date().toISOString(),
  createId = randomUUID,
  backupDestination = documentTreeDestination,
  googleAuthorization,
  driveFetch,
}: AppServicesProviderProps) {
  const [initializer] = useState(() => initialize);
  const [clock] = useState(() => now);
  const [idFactory] = useState(() => createId);
  const repositoryPromiseRef = useRef<Promise<PartyPlannerRepository> | null>(null);
  const repositoryRef = useRef<PartyPlannerRepository | null>(null);
  const backupServiceRef = useRef<BackupService | null>(null);
  const googleBackupServiceRef = useRef<GoogleBackupService | null>(null);
  const googleAuthorizationRef = useRef<GoogleAuthorization | null>(null);
  const settingsRef = useRef<AppSettings | null>(null);
  const requestRef = useRef(0);
  const mountedRef = useRef(true);
  const [attempt, setAttempt] = useState(0);
  const [status, setStatus] = useState<ServiceStatus>('loading');
  const [error, setError] = useState<unknown>(null);
  const [repository, setRepository] = useState<PartyPlannerRepository | null>(null);
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [backupStatus, setBackupStatus] = useState<BackupServiceStatus>({
    state: 'disabled',
    lastSuccessfulAt: null,
    errorCode: null,
  });

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      backupServiceRef.current?.dispose();
    };
  }, []);

  useEffect(() => {
    let active = true;
    const request = ++requestRef.current;

    const load = async () => {
      try {
        if (!repositoryPromiseRef.current) {
          repositoryPromiseRef.current = initializer()
            .catch((initializationError: unknown) => {
              repositoryPromiseRef.current = null;
              throw initializationError;
            });
        }
        const baseRepository = await repositoryPromiseRef.current;
        const loadedSettings = await baseRepository.getSettings();
        if (!active || request !== requestRef.current) return;
        const service = new BackupService({
          repository: baseRepository,
          destination: backupDestination,
          now: clock,
          initialStatus: {
            state: loadedSettings.backupStatus,
            lastSuccessfulAt: loadedSettings.lastSuccessfulBackupAt,
            errorCode: null,
          },
          onStatusChange: (nextStatus) => {
            if (!mountedRef.current) return;
            setBackupStatus(nextStatus);
            setSettings((current) => current ? {
              ...current,
              backupStatus: nextStatus.state,
              lastSuccessfulBackupAt: nextStatus.lastSuccessfulAt,
            } : current);
            if (settingsRef.current) {
              settingsRef.current = {
                ...settingsRef.current,
                backupStatus: nextStatus.state,
                lastSuccessfulBackupAt: nextStatus.lastSuccessfulAt,
              };
            }
          },
          onSettingsChange: (nextSettings) => {
            settingsRef.current = nextSettings;
            if (mountedRef.current) setSettings(nextSettings);
          },
        });
        backupServiceRef.current = service;
        void service.reconcilePersistedGrants().catch(() => undefined);
        const backupAwareRepository = createBackupAwareRepository(
          baseRepository,
          (pendingAlreadyRecorded) => {
            if (settingsRef.current?.backupConnectionState === 'connected') {
              googleBackupServiceRef.current?.schedule();
            } else {
              service.schedule(pendingAlreadyRecorded);
            }
          },
        );
        repositoryRef.current = backupAwareRepository;
        const webClientId = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID ?? '';
        const configuredAuthorization = googleAuthorization
          ?? (webClientId.trim() ? createGoogleAuthorization(webClientId) : null);
        if (loadedSettings.backupConnectionState === 'connected' && configuredAuthorization) {
          googleAuthorizationRef.current = configuredAuthorization;
          googleBackupServiceRef.current = new GoogleBackupService({
            repository: backupAwareRepository,
            destination: createCloudBackupDestination(createDriveAppDataClient(
              () => configuredAuthorization.getAccessToken(),
              driveFetch,
            )),
            installationId: loadedSettings.backupInstallationId ?? undefined,
            now: clock,
          });
        }
        setRepository(backupAwareRepository);
        setSettings(loadedSettings);
        settingsRef.current = loadedSettings;
        setBackupStatus(service.getStatus());
        setStatus('ready');
        if (loadedSettings.backupConnectionState === 'connected' || loadedSettings.backupFolderUri) {
          void registerBackupBackgroundTask().catch(() => undefined);
        }
      } catch (loadError) {
        if (!active || request !== requestRef.current) return;
        setError(loadError);
        setStatus('error');
      }
    };
    void load();

    return () => {
      active = false;
    };
  }, [attempt, backupDestination, clock, driveFetch, googleAuthorization, initializer]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'background' || nextState === 'inactive') {
        if (settingsRef.current?.backupConnectionState === 'connected') {
          void googleBackupServiceRef.current?.flush();
        } else {
          void backupServiceRef.current?.flush();
        }
      }
    });
    return () => subscription.remove();
  }, []);

  const retryInitialization = useCallback(() => {
    setStatus('loading');
    setError(null);
    setAttempt((current) => current + 1);
  }, []);

  const updateSettings = useCallback(async (input: UpdateSettingsInput) => {
    const activeRepository = repositoryRef.current;
    if (!activeRepository) throw new Error('Services unavailable');
    const updatedSettings = await activeRepository.updateSettings(input);
    settingsRef.current = updatedSettings;
    if (mountedRef.current) setSettings(updatedSettings);
    refreshAppData();
    return updatedSettings;
  }, []);

  const completeOnboarding = useCallback(async ({
    defaultCountry,
    contactLookupEnabled,
  }: { defaultCountry: string; contactLookupEnabled: boolean }) => {
    await updateSettings({
      defaultCountry,
      contactLookupEnabled,
      invitationMessageTemplate: fr.onboarding.defaultInvitationTemplate,
      blockExplanationMessageTemplate: fr.onboarding.defaultBlockExplanationTemplate,
    });
  }, [updateSettings]);

  const chooseBackupFolder = useCallback(async () => {
    const service = backupServiceRef.current;
    if (!service) throw new Error('Services unavailable');
    const chosen = await service.chooseFolder();
    if (chosen) void registerBackupBackgroundTask().catch(() => undefined);
    return chosen;
  }, []);

  const backupNow = useCallback(async () => {
    if (settingsRef.current?.backupConnectionState === 'connected') {
      if (!googleBackupServiceRef.current) throw new Error('Google backup unavailable');
      await googleBackupServiceRef.current.flush();
      const next = await repositoryRef.current!.getSettings();
      settingsRef.current = next;
      if (mountedRef.current) setSettings(next);
      return;
    }
    const service = backupServiceRef.current;
    if (!service) throw new Error('Services unavailable');
    await service.flush();
  }, []);

  const disableBackup = useCallback(async () => {
    const service = backupServiceRef.current;
    if (!service) throw new Error('Services unavailable');
    await service.disableFolder();
  }, []);

  const retryBackup = useCallback(async () => {
    if (settingsRef.current?.backupConnectionState === 'connected') {
      await backupNow();
      return;
    }
    const service = backupServiceRef.current;
    if (!service) throw new Error('Services unavailable');
    await service.retry();
  }, [backupNow]);

  const restoreSelectedBackup = useCallback(async () => {
    const service = backupServiceRef.current;
    if (!service) throw new Error('Services unavailable');
    const result = await service.restore();
    if (result) refreshAppData();
    return result;
  }, []);

  const connectGoogleBackup = useCallback(async (): Promise<RecoveryResult> => {
    const activeRepository = repositoryRef.current;
    if (!activeRepository) throw new Error('Services unavailable');
    const authorization = googleAuthorization ?? createGoogleAuthorization(
      process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID ?? '',
    );
    const account = await authorization.signIn();
    googleAuthorizationRef.current = authorization;
    const client = createDriveAppDataClient(
      () => authorization.getAccessToken(),
      driveFetch,
    );
    const destination = createCloudBackupDestination(client);
    const recovery = await recoverAfterSignIn(activeRepository, destination);
    if (recovery.kind === 'local_conflict') {
      await updateSettings({
        backupAccountEmail: account.email,
        backupConnectionState: 'conflict',
        backupStatus: 'failed',
      });
      return recovery;
    }
    const service = new GoogleBackupService({
      repository: activeRepository,
      destination,
      now: clock,
    });
    googleBackupServiceRef.current = service;
    await service.connect(account);
    await service.flush();
    const next = await activeRepository.getSettings();
    settingsRef.current = next;
    if (mountedRef.current) setSettings(next);
    refreshAppData();
    void registerBackupBackgroundTask().catch(() => undefined);
    return recovery;
  }, [clock, driveFetch, googleAuthorization, updateSettings]);

  const disconnectGoogleBackup = useCallback(async () => {
    const activeRepository = repositoryRef.current;
    if (!activeRepository) throw new Error('Services unavailable');
    if (googleBackupServiceRef.current) {
      await googleBackupServiceRef.current.disconnect();
    } else {
      await activeRepository.updateSettings({
        backupAccountEmail: null,
        backupConnectionState: 'disabled',
        backupFolderUri: null,
        backupInstallationId: null,
        backupRemoteFileId: null,
        backupRemoteRevision: null,
        backupStatus: 'disabled',
      });
    }
    await googleAuthorizationRef.current?.signOut();
    googleBackupServiceRef.current = null;
    googleAuthorizationRef.current = null;
    const next = await activeRepository.getSettings();
    settingsRef.current = next;
    if (mountedRef.current) setSettings(next);
  }, []);

  const deleteGoogleBackup = useCallback(async () => {
    if (!googleBackupServiceRef.current) throw new Error('Google backup unavailable');
    await googleBackupServiceRef.current.deleteCloudBackup();
    const next = await repositoryRef.current!.getSettings();
    settingsRef.current = next;
    if (mountedRef.current) setSettings(next);
  }, []);

  const value = useMemo<AppServices>(() => ({
    status,
    error,
    repository,
    settings,
    onboardingComplete: hasCompletedOnboarding(settings),
    now: clock,
    createId: idFactory,
    retryInitialization,
    completeOnboarding,
    updateSettings,
    backupStatus,
    chooseBackupFolder,
    disableBackup,
    backupNow,
    retryBackup,
    restoreBackup: restoreSelectedBackup,
    connectGoogleBackup,
    disconnectGoogleBackup,
    deleteGoogleBackup,
  }), [backupNow, backupStatus, chooseBackupFolder, clock, completeOnboarding, connectGoogleBackup, deleteGoogleBackup, disableBackup, disconnectGoogleBackup, error, idFactory, repository, restoreSelectedBackup, retryBackup, retryInitialization, settings, status, updateSettings]);

  return <AppServicesContext.Provider value={value}>{children}</AppServicesContext.Provider>;
}

export function useAppServices(): AppServices {
  const services = use(AppServicesContext);
  if (!services) throw new Error('useAppServices must be used inside AppServicesProvider');
  return services;
}

export function useUpcomingEvents(): UpcomingEventsState {
  const services = useAppServices();
  const revision = useSyncExternalStore(
    subscribeToRefresh,
    getRefreshVersion,
    getRefreshVersion,
  );
  const requestRef = useRef(0);
  const [result, setResult] = useState<{
    revision: number;
    state: UpcomingEventsState;
  }>({
    revision: -1,
    state: { status: 'loading', data: [], error: null },
  });

  useEffect(() => {
    if (services.status !== 'ready' || !services.repository) return;
    let active = true;
    const request = ++requestRef.current;
    const repository = services.repository;

    const load = async () => {
      try {
        const events = (await repository.listEvents()).filter(
          (event) => event.status === 'upcoming',
        );
        const data = await Promise.all(events.map(async (event) => {
          const registrations = await repository.listRegistrations(event.id);
          const attendance = await Promise.all(
            registrations.map((registration) => repository.getAttendance(registration.id)),
          );
          const expectedPeople = registrations.reduce(
            (total, registration) => total + registration.additionalGuests + 1,
            0,
          );
          const checkedInPeople = registrations.reduce(
            (total, registration, index) =>
              total + (attendance[index] ? registration.additionalGuests + 1 : 0),
            0,
          );
          return { event, registrations, expectedPeople, checkedInPeople };
        }));
        if (!active || request !== requestRef.current) return;
        setResult({
          revision,
          state: { status: 'ready', data, error: null },
        });
      } catch (loadError) {
        if (!active || request !== requestRef.current) return;
        setResult({
          revision,
          state: { status: 'error', data: [], error: loadError },
        });
      }
    };
    void load();

    return () => {
      active = false;
    };
  }, [revision, services.repository, services.status]);

  if (services.status === 'error') {
    return { status: 'error', data: [], error: services.error };
  }
  if (services.status !== 'ready') {
    return { status: 'loading', data: [], error: null };
  }
  if (result.revision !== revision) {
    return { status: 'loading', data: result.state.data, error: null };
  }
  return result.state;
}
