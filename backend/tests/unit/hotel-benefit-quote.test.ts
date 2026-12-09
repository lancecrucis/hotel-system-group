import assert from 'node:assert/strict';
import test from 'node:test';
import { stayQuote } from '../../src/modules/hotel-reservations/services/billing.js';

const settings = { tax_rate: '12', service_fee_rate: '10', check_in_time: '14:00:00', cancellation_notice_hours: 24 };

test('one senior receives only their share of a shared room discount and tax exemption', () => {
  const ordinary = stayQuote(3600, 2, settings, '2027-01-10');
  const senior = stayQuote(3600, 2, settings, '2027-01-10', 1, 2);
  assert.equal(ordinary.total, 8784);
  assert.equal(senior.discount, 720);
  assert.equal(senior.vatExempt, 432);
  assert.equal(senior.tax, 432);
  assert.equal(senior.total, 7632);
  assert.equal(senior.deposit, 3240);
  assert.notEqual(senior.key, ordinary.key);
});

test('a solo senior receives the full eligible room share', () => {
  const senior = stayQuote(3600, 2, settings, '2027-01-10', 1, 1);
  assert.equal(senior.discount, 1440);
  assert.equal(senior.vatExempt, 864);
  assert.equal(senior.total, 6480);
  assert.equal(senior.deposit, 2880);
});
