function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character]!);
}

export function printReceipt(title: string, rows: Array<[string, string]>) {
  const popup = window.open('', '_blank', 'width=720,height=800');
  if (!popup) return false;
  const body = rows.map(([label, value]) =>
    `<div><dt>${escapeHtml(label)}</dt><dd>${escapeHtml(value)}</dd></div>`,
  ).join('');
  popup.document.open();
  popup.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(title)}</title><style>body{font:16px/1.5 Arial,sans-serif;max-width:680px;margin:40px auto;color:#1e2d4a}h1{font-size:22px}h2{font-size:18px}dl div{display:flex;justify-content:space-between;gap:24px;border-bottom:1px solid #ddd;padding:8px 0}dt{font-weight:600}dd{margin:0;text-align:right}.notice{margin-top:30px;border:2px solid #1e2d4a;padding:14px;font-weight:700}</style></head><body><main><h1>La Illustrada Hotel</h1><h2>${escapeHtml(title)}</h2><dl>${body}</dl><p class="notice">Internal booking record. This is not a BIR sales invoice or official receipt and is not valid for an input tax claim. Ask the property for its authorized invoice.</p></main></body></html>`);
  popup.document.close();
  popup.focus();
  popup.print();
  popup.onafterprint = () => popup.close();
  return true;
}
