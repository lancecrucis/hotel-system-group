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
  popup.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(title)}</title></head><body><main><h1>La Illustrada Hotel</h1><h2>${escapeHtml(title)}</h2><dl>${body}</dl><p>Keep this receipt for your records.</p></main></body></html>`);
  popup.document.close();
  popup.focus();
  popup.print();
  popup.onafterprint = () => popup.close();
  return true;
}
