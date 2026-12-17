/**
 * Derive customer order date (YYYY-MM-DD) from an HKTV Mall order number.
 * Format: H + YYMMDD + sequence digits (e.g. "H261217510814" -> "2026-12-17").
 */
export const deriveOrderDateFromOrderNo = (
  orderNo: string | null | undefined,
): string | null => {
  if (!orderNo) return null;
  const match = orderNo.trim().match(/^H(\d{2})(\d{2})(\d{2})\d*$/i);
  if (!match) return null;

  const year = 2000 + Number.parseInt(match[1], 10);
  const month = Number.parseInt(match[2], 10);
  const day = Number.parseInt(match[3], 10);

  if (month < 1 || month > 12 || day < 1 || day > 31) return null;

  const check = new Date(Date.UTC(year, month - 1, day));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null;
  }

  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
};
