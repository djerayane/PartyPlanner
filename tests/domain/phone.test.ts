import { normalizePhone } from '@/domain/phone';

describe('normalizePhone', () => {
  test('normalizes equivalent French local and international formats to one identity', () => {
    const local = normalizePhone('06 12 34 56 78', 'FR');
    const international = normalizePhone('+33 6 12 34 56 78', 'FR');

    expect(local).toEqual({
      kind: 'valid',
      e164: '+33612345678',
      display: '06 12 34 56 78',
    });
    expect(international).toEqual(local);
  });

  test('normalizes a valid international number independently of the default country', () => {
    expect(normalizePhone('+44 20 7946 0018', 'FR')).toEqual({
      kind: 'valid',
      e164: '+442079460018',
      display: '020 7946 0018',
    });
  });

  test.each(['', 'bonjour', '1234', '+33 6 12'])('rejects malformed phone %p', (input) => {
    expect(normalizePhone(input, 'FR')).toEqual({ kind: 'invalid' });
  });
});
