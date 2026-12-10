export function calculateHotelTotals(subtotal: number, taxRate: number, serviceFeeRate: number) {
  const base = Math.round(subtotal * 100) / 100;
  const tax = Math.round(base * (taxRate / 100) * 100) / 100;
  const serviceFee = Math.round(base * (serviceFeeRate / 100) * 100) / 100;
  return { subtotal: base, tax, serviceFee, total: Math.round((base + tax + serviceFee) * 100) / 100 };
}

/**
 * Price a stay. `rates` is one nightly rate for every night, or the rate of each night in order
 * (scheduled rate changes can make nights differ). The deposit is the first night.
 */
export function stayQuote(rates: number | number[], nights: number, settings: {tax_rate: string; service_fee_rate: string; check_in_time: string; cancellation_notice_hours: number}, arrival: string, seniorGuests = 0, guestCount = 1) {
  const nightly = Array.isArray(rates) ? rates : Array.from({ length: nights }, () => rates);
  if (nightly.length !== nights) throw new Error('Each night of the stay needs a rate.');
  const rate = nightly[0];
  const sameRate = nightly.every((value) => value === rate);
  const roomCharges = nightly.reduce((sum, value) => sum + Math.round(value * 100), 0) / 100;
  const totals = calculateHotelTotals(roomCharges, Number(settings.tax_rate), Number(settings.service_fee_rate));
  // Demo supports one uploaded senior card. Split a shared room evenly by guest.
  const eligibleShare = seniorGuests ? Math.round(totals.subtotal / guestCount * 100) / 100 : 0;
  const discount = Math.round(eligibleShare * 0.2 * 100) / 100;
  const vatExempt = seniorGuests ? Math.round(totals.tax / guestCount * 100) / 100 : 0;
  const tax = Math.max(0, Math.round((totals.tax - vatExempt) * 100) / 100);
  const total = Math.round((totals.subtotal + tax + totals.serviceFee - discount) * 100) / 100;
  const deposit = Math.min(total, Math.round((rate - (seniorGuests ? rate / guestCount * 0.2 : 0)) * 100) / 100);
  const cutoff = new Date(new Date(arrival + 'T' + settings.check_in_time + '+08:00').getTime() - Number(settings.cancellation_notice_hours) * 3600000).toISOString();
  const policyVersion = 'stay-v1';
  // A single rate keeps the original key format, so quotes made before this change still match.
  const key = [policyVersion, arrival, nights, sameRate ? rate : nightly.join('+'), settings.tax_rate, settings.service_fee_rate, cutoff, ...(seniorGuests ? ['senior', guestCount] : [])].join('|');
  return { ...totals, tax, total, discount, vatExempt, deposit, cutoff, policyVersion, key, nightlyRates: nightly };
}
