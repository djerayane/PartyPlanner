import { CameraView, useCameraPermissions } from 'expo-camera';
import { useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { AppButton } from '@/components/AppButton';
import {
  CheckInResult,
  type PresentedCheckInResult,
} from '@/components/CheckInResult';
import { AppTextField } from '@/components/AppTextField';
import { Screen } from '@/components/Screen';
import {
  checkInByNumber,
  checkInByQr,
  type CheckInOptions,
} from '@/domain/checkIn';
import { useAppServices } from '@/state/appServices';
import { useAppTheme } from '@/theme/tokens';

type Lookup = { kind: 'number'; value: number } | { kind: 'qr'; value: string };

function firstParam(value: string | string[] | undefined): string {
  return Array.isArray(value) ? value[0] ?? '' : value ?? '';
}

export default function CheckInScreen() {
  const params = useLocalSearchParams<{
    eventId: string | string[];
    mode?: string | string[];
  }>();
  const eventId = firstParam(params.eventId);
  const initialMode = firstParam(params.mode) === 'number' ? 'number' : 'qr';
  const services = useAppServices();
  const theme = useAppTheme();
  const [cameraPermission, requestCameraPermission] = useCameraPermissions();
  const [mode, setMode] = useState<'number' | 'qr'>(initialMode);
  const [cameraDenied, setCameraDenied] = useState(false);
  const [entryNumber, setEntryNumber] = useState('');
  const [numberError, setNumberError] = useState<string | null>(null);
  const [result, setResult] = useState<PresentedCheckInResult | null>(null);
  const [lastLookup, setLastLookup] = useState<Lookup | null>(null);
  const [processing, setProcessing] = useState(false);
  const actionLockedRef = useRef(false);
  const resultGenerationRef = useRef(0);
  const scannerLockedRef = useRef(false);

  const beginAction = (): number | null => {
    if (actionLockedRef.current) return null;
    actionLockedRef.current = true;
    resultGenerationRef.current += 1;
    setProcessing(true);
    return resultGenerationRef.current;
  };

  const finishAction = (generation: number) => {
    if (generation !== resultGenerationRef.current) return;
    actionLockedRef.current = false;
    setProcessing(false);
  };

  const runLookup = async (
    lookup: Lookup,
    generation: number,
    options: CheckInOptions,
  ) => {
    if (!services.repository) {
      finishAction(generation);
      return;
    }
    setLastLookup(lookup);
    try {
      const deps = { now: services.now, repository: services.repository };
      const nextResult = lookup.kind === 'qr'
        ? await checkInByQr(lookup.value, deps, { ...options, expectedEventId: eventId })
        : await checkInByNumber(eventId, lookup.value, deps, options);
      if (generation !== resultGenerationRef.current) return;
      setResult(nextResult);
      if (nextResult.kind === 'invalid-qr') setMode('number');
    } catch {
      if (generation === resultGenerationRef.current) {
        setResult({ kind: 'failure' });
      }
    } finally {
      finishAction(generation);
    }
  };

  const startLookup = (lookup: Lookup, options: CheckInOptions = {}): boolean => {
    if (!services.repository) return false;
    const generation = beginAction();
    if (generation === null) return false;
    void runLookup(lookup, generation, options);
    return true;
  };

  const runImmediateAction = (action: () => void) => {
    const generation = beginAction();
    if (generation === null) return;
    action();
    finishAction(generation);
  };

  const handleBarcode = ({ data }: { data: string }) => {
    if (scannerLockedRef.current || actionLockedRef.current) return;
    if (startLookup({ kind: 'qr', value: data })) {
      scannerLockedRef.current = true;
    }
  };

  const resetScanner = () => {
    runImmediateAction(() => {
      scannerLockedRef.current = false;
      setLastLookup(null);
      setResult(null);
    });
  };

  const openNumberEntry = () => {
    runImmediateAction(() => {
      setMode('number');
      setCameraDenied(false);
      setResult(null);
      setLastLookup(null);
    });
  };

  const submitNumber = () => {
    const trimmed = entryNumber.trim();
    const parsed = Number(trimmed);
    if (!/^\d+$/.test(trimmed) || !Number.isSafeInteger(parsed) || parsed <= 0) {
      setNumberError('Saisissez un numéro d’entrée valide.');
      return;
    }
    setNumberError(null);
    startLookup({ kind: 'number', value: parsed });
  };

  const requestCamera = async () => {
    const nextPermission = await requestCameraPermission();
    if (!nextPermission.granted) {
      setCameraDenied(true);
      setResult({ kind: 'camera-denied' });
      setMode('number');
    }
  };

  const overrideBlock = () => {
    if (lastLookup) startLookup(lastLookup, { blockOverride: true });
  };

  if (services.status === 'loading') {
    return <Screen><Text style={{ color: theme.text }}>Chargement en cours</Text></Screen>;
  }

  if (services.status === 'error' || !services.repository) {
    return (
      <Screen style={styles.centered}>
        <CheckInResult
          actionDisabled={processing}
          actionLabel="Réessayer"
          onAction={() => setResult(null)}
          result={{ kind: 'failure' }}
        />
      </Screen>
    );
  }

  if (mode === 'number') {
    return (
      <Screen scroll style={styles.content}>
        <Text accessibilityRole="header" selectable style={[styles.heading, { color: theme.text }]}>Saisir un numéro</Text>
        {result ? (
          <CheckInResult
            actionDisabled={processing}
            actionLabel={result.kind === 'blocked' ? 'Autoriser l’entrée' : undefined}
            onAction={result.kind === 'blocked' ? overrideBlock : undefined}
            result={result}
            unknownKind="number"
          />
        ) : null}
        <AppTextField
          autoFocus={cameraDenied}
          keyboardType="number-pad"
          label="Numéro d’entrée"
          onChangeText={setEntryNumber}
          value={entryNumber}
        />
        {numberError ? (
          <Text accessibilityRole="alert" selectable style={{ color: theme.danger }}>
            {numberError}
          </Text>
        ) : null}
        <AppButton
          disabled={processing}
          label="Valider le numéro"
          onPress={submitNumber}
        />
      </Screen>
    );
  }

  if (!cameraPermission?.granted) {
    return (
      <Screen style={styles.centered}>
        {cameraDenied || result?.kind === 'camera-denied' ? (
          <CheckInResult
            actionDisabled={processing}
            actionLabel="Saisir un numéro"
            onAction={openNumberEntry}
            result={{ kind: 'camera-denied' }}
          />
        ) : (
          <View style={styles.permissionPanel}>
            <Text accessibilityRole="header" selectable style={[styles.heading, { color: theme.text }]}>Scanner un QR</Text>
            <Text selectable style={{ color: theme.text, lineHeight: 22 }}>
              Autorisez la caméra uniquement lorsque vous êtes prêt à scanner l’invitation.
            </Text>
            <AppButton label="Autoriser la caméra" onPress={() => void requestCamera()} />
            <AppButton label="Saisir un numéro" onPress={openNumberEntry} />
          </View>
        )}
      </Screen>
    );
  }

  return (
    <Screen style={styles.cameraScreen}>
      {result ? (
        <>
          <CheckInResult
            actionDisabled={processing}
            actionLabel={result.kind === 'blocked'
              ? 'Autoriser l’entrée'
              : result.kind === 'unknown' || result.kind === 'invalid-qr' || result.kind === 'failure'
                ? 'Saisir un numéro'
                : 'Scanner un autre QR'}
            onAction={result.kind === 'blocked'
              ? overrideBlock
              : result.kind === 'unknown' || result.kind === 'invalid-qr' || result.kind === 'failure'
                ? openNumberEntry
                : resetScanner}
            result={result}
            unknownKind="qr"
          />
          {result.kind === 'blocked' ? (
            <>
              <AppButton
                disabled={processing}
                label="Refuser et scanner un autre QR"
                onPress={resetScanner}
              />
              <AppButton
                disabled={processing}
                label="Saisir un numéro"
                onPress={openNumberEntry}
              />
            </>
          ) : null}
        </>
      ) : (
        <>
          <Text accessibilityRole="header" selectable style={[styles.heading, { color: theme.text }]}>Scanner un QR</Text>
          <CameraView
            barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
            onBarcodeScanned={handleBarcode}
            style={styles.camera}
          />
          <AppButton label="Saisir un numéro" onPress={openNumberEntry} />
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  camera: { flex: 1, minHeight: 280 },
  cameraScreen: { gap: 16 },
  centered: { justifyContent: 'center' },
  content: { gap: 16 },
  heading: { fontSize: 25, fontWeight: '800' },
  permissionPanel: { gap: 16 },
});
