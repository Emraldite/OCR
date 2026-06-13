const SCANS_KEY = 'ipad-serial-scans';
const CART_KEY = 'ipad-serial-cart';
const CSV_COLUMNS = ['serial', 'cart', 'timestamp', 'status', 'confidence', 'source', 'rawOcrText'];

export function getCart() {
  return localStorage.getItem(CART_KEY) || '';
}

export function setCart(value) {
  localStorage.setItem(CART_KEY, value);
}

export function getScans() {
  try {
    return JSON.parse(localStorage.getItem(SCANS_KEY)) || [];
  } catch (error) {
    console.warn('Saved scan data could not be read.', error);
    return [];
  }
}

export function addScan(scan) {
  const scans = getScans();
  scans.push(scan);
  localStorage.setItem(SCANS_KEY, JSON.stringify(scans));
}

export function deleteScansByIndexes(indexes) {
  const indexesToDelete = new Set(indexes);
  const scans = getScans().filter((_, index) => !indexesToDelete.has(index));
  localStorage.setItem(SCANS_KEY, JSON.stringify(scans));
}

export function exportScansCsv() {
  const rows = [CSV_COLUMNS, ...getScans().map((scan) => CSV_COLUMNS.map((column) => scan[column] ?? ''))];
  const csv = rows.map((row) => row.map(escapeCsvCell).join(',')).join('\r\n');
  return URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
}

function escapeCsvCell(value) {
  const text = String(value);
  if (!/[",\r\n]/.test(text)) return text;
  return `"${text.replace(/"/g, '""')}"`;
}
