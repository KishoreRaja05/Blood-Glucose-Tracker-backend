const {
  VALID_SLOTS,
  validateReadingInput,
  isValidDateString,
  parsePositiveIntId,
} = require('../src/utils/validation');

describe('Reading validation helpers', () => {
  const TODAY = '2026-12-16';

  it('accepts valid boundary values and all 4 allowed slots', () => {
    for (const slot of VALID_SLOTS) {
      expect(
        validateReadingInput(
          { date: TODAY, slot, value: 40 },
          { today: TODAY }
        )
      ).toEqual({ date: TODAY, slot, value: 40 });
    }

    expect(
      validateReadingInput(
        { date: '2026-12-15', slot: 'After lunch', value: '600' },
        { today: TODAY }
      )
    ).toEqual({ date: '2026-12-15', slot: 'After lunch', value: 600 });
  });

  it('requires a glucose value with exact error message', () => {
    for (const value of [undefined, null, '', '   ']) {
      expect(() =>
        validateReadingInput(
          { date: TODAY, slot: 'Morning (fasting)', value },
          { today: TODAY }
        )
      ).toThrow('Please enter a glucose value.');
    }
  });

  it('requires whole number between 40 and 600 mg/dl', () => {
    for (const value of [39, 601, 120.5, 'abc', true, {}]) {
      expect(() =>
        validateReadingInput(
          { date: TODAY, slot: 'After breakfast', value },
          { today: TODAY }
        )
      ).toThrow('Value must be between 40 and 600 mg/dl.');
    }
  });

  it('rejects future dates with exact error message', () => {
    expect(() =>
      validateReadingInput(
        { date: '2026-12-17', slot: 'After dinner', value: 130 },
        { today: TODAY }
      )
    ).toThrow('Date cannot be in the future.');
  });

  it('rejects invalid calendar dates and invalid slots', () => {
    expect(isValidDateString('2026-02-30')).toBe(false);
    expect(isValidDateString('2024-02-29')).toBe(true);

    expect(() =>
      validateReadingInput(
        { date: '2026-02-30', slot: 'After lunch', value: 120 },
        { today: TODAY }
      )
    ).toThrow('Please enter a valid date.');

    expect(() =>
      validateReadingInput(
        { date: TODAY, slot: 'Midnight snack', value: 120 },
        { today: TODAY }
      )
    ).toThrow('Please select a valid time slot.');
  });

  it('validates positive integer IDs', () => {
    expect(parsePositiveIntId('42', 'reading ID')).toBe(42);
    expect(() => parsePositiveIntId('0', 'reading ID')).toThrow(
      'Invalid reading ID.'
    );
    expect(() => parsePositiveIntId('abc', 'reading ID')).toThrow(
      'Invalid reading ID.'
    );
  });
});
