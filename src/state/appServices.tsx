import { randomUUID } from 'expo-crypto';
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
  completeOnboarding(input: { defaultCountry: string }): Promise<void>;
  updateSettings(input: UpdateSettingsInput): Promise<AppSettings>;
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
}: AppServicesProviderProps) {
  const [initializer] = useState(() => initialize);
  const [clock] = useState(() => now);
  const [idFactory] = useState(() => createId);
  const repositoryPromiseRef = useRef<Promise<PartyPlannerRepository> | null>(null);
  const repositoryRef = useRef<PartyPlannerRepository | null>(null);
  const requestRef = useRef(0);
  const mountedRef = useRef(true);
  const [attempt, setAttempt] = useState(0);
  const [status, setStatus] = useState<ServiceStatus>('loading');
  const [error, setError] = useState<unknown>(null);
  const [repository, setRepository] = useState<PartyPlannerRepository | null>(null);
  const [settings, setSettings] = useState<AppSettings | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    const request = ++requestRef.current;

    const load = async () => {
      try {
        if (!repositoryPromiseRef.current) {
          repositoryPromiseRef.current = initializer()
            .then((createdRepository) => {
              repositoryRef.current = createdRepository;
              return createdRepository;
            })
            .catch((initializationError: unknown) => {
              repositoryPromiseRef.current = null;
              throw initializationError;
            });
        }
        const loadedRepository = await repositoryPromiseRef.current;
        const loadedSettings = await loadedRepository.getSettings();
        if (!active || request !== requestRef.current) return;
        setRepository(loadedRepository);
        setSettings(loadedSettings);
        setStatus('ready');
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
  }, [attempt, initializer]);

  const retryInitialization = useCallback(() => {
    setStatus('loading');
    setError(null);
    setAttempt((current) => current + 1);
  }, []);

  const updateSettings = useCallback(async (input: UpdateSettingsInput) => {
    const activeRepository = repositoryRef.current;
    if (!activeRepository) throw new Error('Services unavailable');
    const updatedSettings = await activeRepository.updateSettings(input);
    if (mountedRef.current) setSettings(updatedSettings);
    refreshAppData();
    return updatedSettings;
  }, []);

  const completeOnboarding = useCallback(async ({ defaultCountry }: { defaultCountry: string }) => {
    await updateSettings({
      defaultCountry,
      contactLookupEnabled: false,
      backupStatus: 'disabled',
      invitationMessageTemplate: fr.onboarding.defaultInvitationTemplate,
      blockExplanationMessageTemplate: fr.onboarding.defaultBlockExplanationTemplate,
    });
  }, [updateSettings]);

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
  }), [clock, completeOnboarding, error, idFactory, repository, retryInitialization, settings, status, updateSettings]);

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
