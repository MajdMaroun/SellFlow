import { test } from 'node:test';
import assert from 'node:assert/strict';
const { normalizePhone, csvCell } = await import('../../../dist/modules/customers/format.js');

test('phone numbers are normalized and CSV formulas neutralized', () => {
  assert.equal(normalizePhone('00961 70-123 456'), '+96170123456');
  assert.equal(normalizePhone('٧٠ ١٢٣ ٤٥٦'), '70123456');
  assert.equal(csvCell('=1+1'), `"'=1+1"`);
  assert.equal(csvCell('say "hi"'), '"say ""hi"""');
});
