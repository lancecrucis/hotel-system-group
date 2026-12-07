export function calculateHotelTotals(subtotal: number, taxRate: number, serviceFeeRate: number) {
  const base = Math.round(subtotal * 100) / 100;
  const tax = Math.round(base * (taxRate / 100) * 100) / 100;
  const serviceFee = Math.round(base * (serviceFeeRate / 100) * 100) / 100;
  return { subtotal: base, tax, serviceFee, total: Math.round((base + tax + serviceFee) * 100) / 100 };
}

export function stayQuote(rate: number, nights: number, settings: {tax_rate: string; service_fee_rate: string; check_in_time: string; cancellation_notice_hours: number}, arrival: string) {
  const totals = calculateHotelTotals(rate * nights, Number(settings.tax_rate), Number(settings.service_fee_rate));
  const cutoff = new Date(new Date(arrival + 'T' + settings.check_in_time + '+08:00').getTime() - Number(settings.cancellation_notice_hours) * 3600000).toISOString();
  const policyVersion = 'stay-v1';
  const key = [policyVersion, arrival, nights, rate, settings.tax_rate, settings.service_fee_rate, cutoff].join('|');
  return { ...totals, deposit: rate, cutoff, policyVersion, key };
}
