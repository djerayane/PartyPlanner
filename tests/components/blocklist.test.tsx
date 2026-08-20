import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { act } from 'react';
import { Alert, TextInput } from 'react-native';

import BlockedPhonesScreen from '../../app/settings/blocked';
import MessageSettingsScreen from '../../app/settings/messages';
import {
  createExpoContactDirectory,
  type ContactDirectory,
} from '@/contacts/contactDirectory';
import { fr } from '@/copy/fr';
import { AppServicesProvider } from '@/state/appServices';

import { completedSettings, TestRepository } from './test-repository';

let focusCallback: (() => void | (() => void)) | null = null;

jest.mock('expo-router', () => ({
  useFocusEffect: (effect: () => void | (() => void)) => {
    const React = require('react');
    focusCallback = effect;
    React.useEffect(effect, [effect]);
  },
}));

jest.mock('@/contacts/contactDirectory', () => ({
  ...jest.requireActual('@/contacts/contactDirectory'),
  createExpoContactDirectory: jest.fn(),
}));

beforeEach(() => {
  focusCallback = null;
  jest.spyOn(Alert, 'alert').mockReset();
});

function makeDirectory(name: string | null): ContactDirectory {
  return {
    getPermission: async () => 'granted',
    refresh: jest.fn(),
    requestAccess: async () => 'granted',
    resolveByPhone: jest.fn(async () => name),
  };
}

function field(view: ReturnType<typeof render>, label: string) {
  const input = view.UNSAFE_getAllByType(TextInput).find(
    (candidate) => candidate.props.accessibilityLabel === label,
  );
  if (!input) throw new Error(`Missing labeled field: ${label}`);
  return input;
}

function pressAlertAction(label: string) {
  const actions = jest.mocked(Alert.alert).mock.calls.at(-1)?.[2];
  const action = actions?.find((candidate) => candidate.text === label);
  if (!action?.onPress) throw new Error(`Missing alert action: ${label}`);
  action.onPress();
}

test('shows the current contact while edits preserve phone identity and block metadata', async () => {
  const repository = new TestRepository({
    settings: { ...completedSettings, contactLookupEnabled: true },
  });
  repository.blocks.push({
    phoneE164: '+33612345678',
    explanation: 'Absence non signalée',
    sourceEventId: 'event-1',
    blockedAt: '2026-09-12T23:00:00.000Z',
  });
  jest.mocked(createExpoContactDirectory).mockReturnValue(makeDirectory('Camille renommée'));
  const view = render(
    <AppServicesProvider initialize={async () => repository}>
      <BlockedPhonesScreen />
    </AppServicesProvider>,
  );

  expect(await view.findByText('Camille renommée')).toBeTruthy();
  expect(view.getByText('06 12 34 56 78')).toBeTruthy();
  expect(view.getByText('Absence non signalée')).toBeTruthy();
  fireEvent.press(view.getByRole('button', { name: "Modifier l'explication de Camille renommée" }));
  repository.blocks[0] = {
    ...repository.blocks[0],
    sourceEventId: 'newer-event',
    blockedAt: '2026-10-01T10:00:00.000Z',
  };
  fireEvent.changeText(
    field(view, 'Explication pour 06 12 34 56 78'),
    'Nouvelle explication',
  );
  fireEvent.press(view.getByRole('button', { name: 'Enregistrer les modifications' }));

  await waitFor(() => expect(repository.blocks[0]).toEqual({
    phoneE164: '+33612345678',
    explanation: 'Nouvelle explication',
    sourceEventId: 'newer-event',
    blockedAt: '2026-10-01T10:00:00.000Z',
  }));
});

test('retries a failed blocklist load without presenting a false empty state', async () => {
  const repository = new TestRepository();
  repository.blocks.push({
    blockedAt: '2026-09-12T23:00:00.000Z',
    explanation: null,
    phoneE164: '+33612345678',
    sourceEventId: null,
  });
  const listBlocks = repository.listBlocks.bind(repository);
  let unavailable = true;
  repository.listBlocks = async () => {
    if (unavailable) throw new Error('database unavailable');
    return listBlocks();
  };
  jest.mocked(createExpoContactDirectory).mockReturnValue(makeDirectory(null));
  const view = render(
    <AppServicesProvider initialize={async () => repository}>
      <BlockedPhonesScreen />
    </AppServicesProvider>,
  );

  expect(await view.findByRole('alert')).toHaveTextContent(
    /Impossible de charger les numéros bloqués\./,
  );
  expect(view.queryByText('Aucun numéro bloqué.')).toBeNull();
  unavailable = false;
  fireEvent.press(view.getByRole('button', { name: 'Réessayer' }));

  expect(await view.findByRole('button', { name: 'Débloquer 06 12 34 56 78' })).toBeTruthy();
});

test('requires confirmation before removing a phone block', async () => {
  const repository = new TestRepository();
  repository.blocks.push({
    phoneE164: '+33612345678',
    explanation: null,
    sourceEventId: null,
    blockedAt: '2026-09-12T23:00:00.000Z',
  });
  jest.mocked(createExpoContactDirectory).mockReturnValue(makeDirectory(null));
  const view = render(
    <AppServicesProvider initialize={async () => repository}>
      <BlockedPhonesScreen />
    </AppServicesProvider>,
  );

  const remove = await view.findByRole('button', { name: 'Débloquer 06 12 34 56 78' });
  fireEvent.press(remove);
  expect(Alert.alert).toHaveBeenCalledWith(
    'Débloquer ce numéro ?',
    expect.any(String),
    expect.any(Array),
  );
  expect(repository.blocks).toHaveLength(1);

  pressAlertAction('Débloquer');
  await waitFor(() => expect(repository.blocks).toHaveLength(0));
});

test('clears a removal error after the next removal attempt succeeds', async () => {
  const repository = new TestRepository();
  repository.blocks.push({
    phoneE164: '+33612345678',
    explanation: null,
    sourceEventId: null,
    blockedAt: '2026-09-12T23:00:00.000Z',
  });
  const removeBlock = repository.removeBlock.bind(repository);
  let removeAttempts = 0;
  repository.removeBlock = async (phoneE164) => {
    removeAttempts += 1;
    if (removeAttempts === 1) throw new Error('database unavailable');
    return removeBlock(phoneE164);
  };
  jest.mocked(createExpoContactDirectory).mockReturnValue(makeDirectory(null));
  const view = render(
    <AppServicesProvider initialize={async () => repository}>
      <BlockedPhonesScreen />
    </AppServicesProvider>,
  );

  fireEvent.press(await view.findByRole('button', { name: 'Débloquer 06 12 34 56 78' }));
  pressAlertAction('Débloquer');
  expect(await view.findByRole('alert')).toHaveTextContent(
    'Impossible de mettre à jour la liste.',
  );

  fireEvent.press(view.getByRole('button', { name: 'Débloquer 06 12 34 56 78' }));
  pressAlertAction('Débloquer');

  await waitFor(() => expect(view.queryByRole('alert')).toBeNull());
  expect(repository.blocks).toHaveLength(0);
});

test('refreshes a renamed contact whenever the blocklist regains focus', async () => {
  const repository = new TestRepository({
    settings: { ...completedSettings, contactLookupEnabled: true },
  });
  repository.blocks.push({
    phoneE164: '+33612345678',
    explanation: null,
    sourceEventId: null,
    blockedAt: '2026-09-12T23:00:00.000Z',
  });
  let contactName = 'Ancien nom';
  const directory = makeDirectory(null);
  directory.resolveByPhone = jest.fn(async () => contactName);
  jest.mocked(createExpoContactDirectory).mockReturnValue(directory);
  const view = render(
    <AppServicesProvider initialize={async () => repository}>
      <BlockedPhonesScreen />
    </AppServicesProvider>,
  );

  expect(await view.findByText('Ancien nom')).toBeTruthy();
  contactName = 'Nouveau nom';
  await act(async () => {
    focusCallback?.();
    await Promise.resolve();
  });

  expect(await view.findByText('Nouveau nom')).toBeTruthy();
  expect(view.queryByText('Ancien nom')).toBeNull();
  expect(directory.refresh).toHaveBeenCalledTimes(2);
});

test('validates invitation tokens and saves both French message templates', async () => {
  const repository = new TestRepository({
    settings: {
      ...completedSettings,
      invitationMessageTemplate:
        'Invitation {eventName}, entrée {entryNumber}, groupe de {partySize}.',
      blockExplanationMessageTemplate: 'Merci de contacter l’organisateur.',
    },
  });
  const view = render(
    <AppServicesProvider initialize={async () => repository}>
      <MessageSettingsScreen />
    </AppServicesProvider>,
  );

  const invitation = await waitFor(() => field(view, "Message d'invitation"));
  const explanation = field(view, 'Explication facultative de blocage');
  expect(invitation.props.multiline).toBe(true);
  expect(explanation.props.multiline).toBe(true);

  fireEvent.changeText(invitation, 'Invitation {eventName}');
  fireEvent.changeText(explanation, 'Texte de blocage personnalisé');
  fireEvent.press(view.getByRole('button', { name: 'Enregistrer les messages' }));
  expect(await view.findByText('Ajoutez le jeton {entryNumber}.')).toBeTruthy();
  expect(view.queryByText('Ajoutez le jeton {partySize}.')).toBeNull();
  expect(repository.settings.invitationMessageTemplate).toContain('{entryNumber}');

  fireEvent.changeText(
    invitation,
    'Bienvenue à {eventName}. Entrée {entryNumber}. Groupe de {partySize}.',
  );
  fireEvent.press(view.getByRole('button', { name: 'Enregistrer les messages' }));

  await waitFor(() => expect(repository.settings).toMatchObject({
    invitationMessageTemplate:
      'Bienvenue à {eventName}. Entrée {entryNumber}. Groupe de {partySize}.',
    blockExplanationMessageTemplate: 'Texte de blocage personnalisé',
  }));
  expect(await view.findByText('Messages enregistrés.')).toBeTruthy();

  view.rerender(
    <AppServicesProvider initialize={async () => repository}>
      <MessageSettingsScreen key="reopened" />
    </AppServicesProvider>,
  );
  expect((await waitFor(() => field(view, "Message d'invitation"))).props.value)
    .toBe('Bienvenue à {eventName}. Entrée {entryNumber}. Groupe de {partySize}.');
});

test('restores each editable message to its French default', async () => {
  const repository = new TestRepository({
    settings: {
      ...completedSettings,
      invitationMessageTemplate: 'Personnalisé {eventName} {entryNumber} {partySize}',
      blockExplanationMessageTemplate: 'Blocage personnalisé',
    },
  });
  const view = render(
    <AppServicesProvider initialize={async () => repository}>
      <MessageSettingsScreen />
    </AppServicesProvider>,
  );

  await waitFor(() => field(view, "Message d'invitation"));
  const restoreButtons = view.getAllByRole('button', {
    name: 'Rétablir le texte par défaut',
  });
  fireEvent.press(restoreButtons[0]);
  fireEvent.press(restoreButtons[1]);

  expect(field(view, "Message d'invitation").props.value)
    .toBe("Je t’ai ajouté à la liste. À l’entrée, montre-moi le QR code ou donne-moi ton numéro : {entryNumber}.");
  expect(field(view, 'Explication facultative de blocage').props.value)
    .toBe("Comme je te l’avais dit, je garde une trace des présences. Tu étais sur la liste, mais je n’ai eu ni ta présence ni un message pour me prévenir. Je mets donc ton numéro sur liste noire.\n\nBonne continuation");
});

test('accepts the personal default invitation without event or party-size tokens', async () => {
  const repository = new TestRepository({
    settings: {
      ...completedSettings,
      invitationMessageTemplate:
        "Je t’ai ajouté à la liste. À l’entrée, montre-moi le QR code ou donne-moi ton numéro : {entryNumber}.",
      blockExplanationMessageTemplate: fr.onboarding.defaultBlockExplanationTemplate,
    },
  });
  const view = render(
    <AppServicesProvider initialize={async () => repository}>
      <MessageSettingsScreen />
    </AppServicesProvider>,
  );

  await waitFor(() => field(view, "Message d'invitation"));
  fireEvent.press(view.getByRole('button', { name: 'Enregistrer les messages' }));

  expect(view.queryByText('Ajoutez le jeton {eventName}.')).toBeNull();
  expect(view.queryByText('Ajoutez le jeton {partySize}.')).toBeNull();
  expect(await view.findByText('Messages enregistrés.')).toBeTruthy();
});
