export function formatINR(amount: number, showDecimals = true): string {
  const num = Number(amount || 0);
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: showDecimals ? 2 : 0,
    maximumFractionDigits: showDecimals ? 2 : 0,
  }).format(num);
}

export function formatQty(qty: number, unit: string): string {
  const n = Number(qty || 0);
  const weightUnits = ['KG', 'Litre'];
  if (weightUnits.includes(unit)) {
    return `${Number.isInteger(n) ? n : n.toFixed(3).replace(/\.?0+$/, '')} ${unit}`;
  }
  return `${Number.isInteger(n) ? n : n.toFixed(2).replace(/\.?0+$/, '')} ${unit}`;
}

export function todayISO(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function currentTimeStr(): string {
  const now = new Date();
  return now.toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

export function formatDateDisplay(isoDate: string): string {
  if (!isoDate) return '-';
  const parsed = new Date(isoDate.includes('T') ? isoDate : `${isoDate}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return isoDate;
  return parsed.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function formatDateTimeDisplay(isoString: string): string {
  if (!isoString) return '-';
  const parsed = new Date(isoString);
  if (Number.isNaN(parsed.getTime())) return isoString;
  return parsed.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

export function numberToIndianWords(num: number): string {
  const n = Math.floor(Math.abs(Number(num) || 0));
  if (n === 0) return 'Zero Rupees Only';
  const a = [
    '', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten',
    'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen',
  ];
  const b = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

  const inWords = (v: number): string => {
    if (v < 20) return a[v];
    if (v < 100) return b[Math.floor(v / 10)] + (v % 10 ? ' ' + a[v % 10] : '');
    if (v < 1000) return a[Math.floor(v / 100)] + ' Hundred' + (v % 100 ? ' ' + inWords(v % 100) : '');
    if (v < 100000) return inWords(Math.floor(v / 1000)) + ' Thousand' + (v % 1000 ? ' ' + inWords(v % 1000) : '');
    if (v < 10000000) return inWords(Math.floor(v / 100000)) + ' Lakh' + (v % 100000 ? ' ' + inWords(v % 100000) : '');
    return inWords(Math.floor(v / 10000000)) + ' Crore' + (v % 10000000 ? ' ' + inWords(v % 10000000) : '');
  };

  return `${inWords(n)} Rupees Only`;
}

export function isValidGstin(gstin: string): boolean {
  if (!gstin) return true;
  return /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/.test(gstin.trim().toUpperCase());
}

export const INDIAN_STATES = [
  { name: 'Rajasthan', code: '08' },
  { name: 'Maharashtra', code: '27' },
  { name: 'Gujarat', code: '24' },
  { name: 'Delhi', code: '07' },
  { name: 'Karnataka', code: '29' },
  { name: 'Tamil Nadu', code: '33' },
  { name: 'Uttar Pradesh', code: '09' },
  { name: 'Madhya Pradesh', code: '23' },
  { name: 'Punjab', code: '03' },
  { name: 'Haryana', code: '06' },
  { name: 'West Bengal', code: '19' },
  { name: 'Telangana', code: '36' },
  { name: 'Andhra Pradesh', code: '37' },
  { name: 'Kerala', code: '32' },
  { name: 'Bihar', code: '10' },
  { name: 'Odisha', code: '21' },
];

export const PRODUCT_UNITS = ['KG', 'Gram', 'Piece', 'Litre', 'ML', 'Packet', 'Box', 'Dozen', 'Tin', 'Jar'];

export const GST_RATES = [0, 5, 12, 18, 28];
