function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (char) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[char]));
}

function lines(values) {
  return values.filter(Boolean).map((value) => `<p>${escapeHtml(value)}</p>`).join('');
}

export function documentHtml({ business, title, meta = [], columns = [], rows = [], totals = [], note = '' }) {
  const contact = lines([
    business?.address,
    business?.phone,
    business?.email,
    business?.taxId ? `Tax ID ${business.taxId}` : '',
  ]);
  const facts = meta
    .filter(([, value]) => value !== undefined && value !== null && value !== '')
    .map(([label, value]) => `<p><span class="label">${escapeHtml(label)}</span><br>${escapeHtml(value)}</p>`)
    .join('');
  const table = columns.length
    ? `<table><thead><tr>${columns.map((column) => `<th class="${column.right ? 'right' : ''}">${escapeHtml(column.label)}</th>`).join('')}</tr></thead><tbody>${
      rows.length
        ? rows.map((row) => `<tr>${row.map((cell, index) => `<td class="${columns[index]?.right ? 'right' : ''}">${escapeHtml(cell)}</td>`).join('')}</tr>`).join('')
        : `<tr><td colspan="${columns.length}">No rows.</td></tr>`
    }</tbody></table>`
    : '';
  const summary = totals.length
    ? `<div class="totals">${totals.map(([label, value]) => `<div class="${/^grand total$/i.test(label) ? 'grand' : ''}"><span>${escapeHtml(label)}</span><span>${escapeHtml(value)}</span></div>`).join('')}</div>`
    : '';
  return `<header><div><p class="brand">DukaanOS</p><h1>${escapeHtml(business?.name || 'Workspace')}</h1><div class="contact">${contact}</div></div><p class="doc">${escapeHtml(title)}</p></header>${facts ? `<div class="meta">${facts}</div>` : ''}${table}${summary}${note ? `<p class="note">${escapeHtml(note)}</p>` : ''}`;
}

const PAPER = {
  a4: { size: 'A4', margin: '12mm', width: 'auto', font: '12px', header: 'row' },
  '80mm': { size: '80mm auto', margin: '2mm', width: '72mm', font: '11px', header: 'stack' },
  '58mm': { size: '58mm auto', margin: '1.5mm', width: '52mm', font: '10px', header: 'stack' },
};

export function printDocument({ title, html, paper = 'a4' }) {
  const layout = PAPER[paper] || PAPER.a4;
  const frame = document.createElement('iframe');
  frame.setAttribute('title', title);
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
  document.body.appendChild(frame);
  const doc = frame.contentDocument;
  doc.open();
  doc.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>${escapeHtml(title)}</title><style>
    @page { size: ${layout.size}; margin: ${layout.margin}; }
    html, body { margin: 0; padding: 0; background: #fff; }
    body { color: #0f172a; font: ${layout.font}/1.35 Inter, Arial, sans-serif; width: ${layout.width}; }
    header { display: flex; flex-direction: ${layout.header === 'stack' ? 'column' : 'row'}; justify-content: space-between; gap: 8px; border-bottom: 2px solid #0f172a; padding-bottom: 8px; }
    h1 { margin: 2px 0 0; font-size: ${layout.header === 'stack' ? '14px' : '20px'}; }
    .brand { margin: 0; font-size: 10px; letter-spacing: .08em; text-transform: uppercase; color: #047857; font-weight: 700; }
    .doc { margin: 0; font-size: ${layout.header === 'stack' ? '12px' : '14px'}; font-weight: 700; text-align: ${layout.header === 'stack' ? 'left' : 'right'}; }
    .contact p, .note { margin: 2px 0 0; color: #334155; }
    table { width: 100%; border-collapse: collapse; margin-top: 10px; }
    th, td { border-bottom: 1px solid #e2e8f0; padding: 4px 2px; text-align: left; vertical-align: top; }
    th { font-size: 9px; letter-spacing: .03em; text-transform: uppercase; color: #64748b; }
    .right { text-align: right; white-space: nowrap; }
    .meta { display: grid; grid-template-columns: ${layout.header === 'stack' ? '1fr' : '1fr 1fr'}; gap: 8px 16px; margin-top: 10px; }
    .meta p { margin: 0; }
    .label { color: #64748b; font-size: 9px; text-transform: uppercase; letter-spacing: .04em; }
    .totals { margin-left: auto; width: ${layout.header === 'stack' ? '100%' : '240px'}; margin-top: 10px; }
    .totals div { display: flex; justify-content: space-between; gap: 12px; padding: 2px 0; }
    .grand { font-size: ${layout.header === 'stack' ? '13px' : '15px'}; font-weight: 700; border-top: 1px solid #0f172a; margin-top: 4px; padding-top: 6px; }
    .note { margin-top: 12px; }
    tr, .totals div { break-inside: avoid; }
  </style></head><body>${html}</body></html>`);
  doc.close();
  const win = frame.contentWindow;
  const remove = () => frame.remove();
  win.onafterprint = remove;
  setTimeout(() => {
    win.focus();
    win.print();
  }, 150);
  setTimeout(remove, 60000);
}

export function recordedSplit(total, status) {
  const amount = Number(total) || 0;
  if (status === 'Paid') return { paid: amount, balance: 0 };
  if (status === 'Partial') {
    const balance = Math.round(amount * 0.5);
    return { paid: amount - balance, balance };
  }
  return { paid: 0, balance: amount };
}
