/**
 * Downloads a clean, Excel-friendly CSV file with UTF-8 BOM, CRLF line endings,
 * proper escaping, and optional summary footer rows.
 */
export function downloadFriendlyCSV({ filename, headers, rows, footerRows = [] }) {
  const escapeCell = (val) => {
    if (val === null || val === undefined) return '';
    const str = String(val);
    if (str.startsWith('="') && str.endsWith('"')) return str;
    if (/[",\r\n]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const lines = [];
  lines.push(headers.map(escapeCell).join(','));

  for (const row of rows) {
    lines.push(row.map(escapeCell).join(','));
  }

  if (footerRows.length > 0) {
    lines.push('');
    for (const fRow of footerRows) {
      lines.push(fRow.map(escapeCell).join(','));
    }
  }

  const csvContent = '\uFEFF' + lines.join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename.endsWith('.csv') ? filename : `${filename}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/** Keeps leading zeros (e.g., 0771234567) intact when opened in Excel. */
export function excelPhone(phone) {
  const clean = String(phone || '').trim();
  if (!clean) return '';
  return `="${clean.replace(/"/g, '')}"`;
}

/** Formats YYYY-MM-DD or Date into clean human-readable date (e.g., "26 Dec 2026"). */
export function prettyDate(val) {
  if (!val) return '';
  const d = new Date(val);
  if (isNaN(d.getTime())) return String(val);
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}

/** Formats timestamp into clean 12-hour time (e.g., "08:30 AM"). */
export function prettyTime(val) {
  if (!val) return '';
  const d = new Date(val);
  if (isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true });
}
