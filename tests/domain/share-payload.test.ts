import { parseSharePayload } from '@/sharing/sharePayload';

describe('parseSharePayload', () => {
  test('normalizes one French phone from shared text', () => {
    expect(parseSharePayload({
      mimeType: 'text/plain',
      text: 'Tu peux appeler le 06 12 34 56 78.',
    }, 'FR')).toEqual({
      mimeType: 'text/plain',
      text: 'Tu peux appeler le 06 12 34 56 78.',
      phones: ['+33612345678'],
    });
  });

  test('keeps several valid phones in first-seen order', () => {
    expect(parseSharePayload({
      mimeType: 'text/plain',
      text: 'Portable : 06 12 34 56 78, bureau : +33 1 42 68 53 00.',
    }, 'FR').phones).toEqual(['+33612345678', '+33142685300']);
  });

  test('returns no phone for text without a number', () => {
    expect(parseSharePayload({
      mimeType: 'text/plain',
      text: 'On se retrouve devant la salle à vingt heures.',
    }, 'FR').phones).toEqual([]);
  });

  test('deduplicates equivalent local and international formats', () => {
    expect(parseSharePayload({
      mimeType: 'text/plain',
      text: '06 12 34 56 78 ou +33 6 12 34 56 78',
    }, 'FR').phones).toEqual(['+33612345678']);
  });

  test('pairs a vCard FN name with its normalized TEL number', () => {
    expect(parseSharePayload({
      mimeType: 'text/x-vcard; charset=utf-8',
      text: [
        'BEGIN:VCARD',
        'VERSION:3.0',
        'FN:Camille Dupont',
        'TEL;TYPE=CELL:06 12 34 56 78',
        'END:VCARD',
      ].join('\r\n'),
    }, 'FR')).toEqual({
      mimeType: 'text/x-vcard; charset=utf-8',
      text: [
        'BEGIN:VCARD',
        'VERSION:3.0',
        'FN:Camille Dupont',
        'TEL;TYPE=CELL:06 12 34 56 78',
        'END:VCARD',
      ].join('\r\n'),
      contactName: 'Camille Dupont',
      phones: ['+33612345678'],
    });
  });

  test('does not infer sender identity from ordinary WhatsApp text', () => {
    const payload = parseSharePayload({
      mimeType: 'text/plain',
      text: 'Camille Dupont\nTéléphone : 06 12 34 56 78\nEnvoyé depuis WhatsApp',
    }, 'FR');

    expect(payload.phones).toEqual(['+33612345678']);
    expect(payload.contactName).toBeUndefined();
  });

  test('does not keep a vCard name when there is no valid TEL', () => {
    const payload = parseSharePayload({
      mimeType: 'text/vcard',
      text: 'BEGIN:VCARD\nFN:Camille Dupont\nTEL:1234\nEND:VCARD',
    }, 'FR');

    expect(payload.phones).toEqual([]);
    expect(payload.contactName).toBeUndefined();
  });

  test('does not pair an FN from one vCard with a TEL from another', () => {
    const payload = parseSharePayload({
      mimeType: 'text/x-vcard',
      text: [
        'BEGIN:VCARD',
        'FN:Alice Martin',
        'END:VCARD',
        'BEGIN:VCARD',
        'FN:Bob Durand',
        'TEL:06 12 34 56 78',
        'END:VCARD',
      ].join('\n'),
    }, 'FR');

    expect(payload.phones).toEqual(['+33612345678']);
    expect(payload.contactName).toBe('Bob Durand');
  });
});
