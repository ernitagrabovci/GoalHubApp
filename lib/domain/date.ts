/**
 * Albanian date formatting shared by every screen. Pure functions — no React
 * Native imports — so they can also be unit-tested and reused outside the app.
 */

/** Short month names, January first. */
export const MONTHS_SHORT = [
  'Jan', 'Shk', 'Mar', 'Pri', 'Maj', 'Qer',
  'Kor', 'Gsh', 'Sht', 'Tet', 'Nën', 'Dhj',
];

/** Uppercase variant for compact date badges (match rows, cards). */
export const MONTHS_SHORT_UPPER = [
  'JAN', 'SHK', 'MAR', 'PRI', 'MAJ', 'QER',
  'KOR', 'GSH', 'SHT', 'TET', 'NËN', 'DHJ',
];

/** Full month names for pickers and filters, January first. */
export const MONTHS_FULL = [
  'Janar', 'Shkurt', 'Mars', 'Prill', 'Maj', 'Qershor',
  'Korrik', 'Gusht', 'Shtator', 'Tetor', 'Nëntor', 'Dhjetor',
];

export const pad2 = (n: number) => String(n).padStart(2, '0');

/** "AUG"/"aug" → "Aug"; an unknown value is returned unchanged. */
export function monthName(mon: string): string {
  if (!MONTHS_SHORT_UPPER.includes(mon.toUpperCase())) return mon;
  return mon.charAt(0).toUpperCase() + mon.slice(1).toLowerCase();
}

/** ISO timestamp → "18 Sht 2026, 16:00"; null or invalid → "—". */
export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return `${pad2(d.getDate())} ${MONTHS_SHORT[d.getMonth()]} ${d.getFullYear()}, ${pad2(
    d.getHours(),
  )}:${pad2(d.getMinutes())}`;
}

/** "18/08/2026" → "18 Sht 2026"; unparseable input is returned unchanged. */
export function formatSlashDate(value: string): string {
  const [day, month, year] = value.split('/');
  const mon = MONTHS_SHORT[Number(month) - 1];
  if (!day || !mon || !year) return value;
  return `${day} ${mon} ${year}`;
}

/** ISO date/timestamp → "12 Sht 2026"; null or invalid → "—". */
export function formatIsoDay(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return `${pad2(d.getDate())} ${MONTHS_SHORT[d.getMonth()]} ${d.getFullYear()}`;
}

/** ISO date/timestamp → "25 gusht 2026"; null or invalid → "—". */
export function formatLongDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return `${d.getDate()} ${MONTHS_FULL[d.getMonth()].toLowerCase()} ${d.getFullYear()}`;
}

/** ISO date/timestamp → "27/08/2026"; null or invalid → "—". */
export function formatNumericDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return `${pad2(d.getDate())}/${pad2(d.getMonth() + 1)}/${d.getFullYear()}`;
}

/** ISO timestamp → "16:05"; null or invalid → "—". */
export function formatTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}
