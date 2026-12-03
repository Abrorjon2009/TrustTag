// Currency and Phone Number formatters tailored for Uzbekistan market

export function formatPrice(amount: number | undefined | null, currency: string = 'so\'m'): string {
  if (amount === undefined || amount === null || isNaN(amount)) return `0 ${currency}`;
  // Standard space thousand separator, e.g. 1 250 000 so'm
  const formattedNumber = Math.round(amount)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  return `${formattedNumber} ${currency}`;
}

export function formatPhoneNumber(phone: string | undefined | null): string {
  if (!phone) return '';
  const digits = phone.replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('998')) {
    // +998 (90) 123-45-67
    return `+998 (${digits.slice(3, 5)}) ${digits.slice(5, 8)}-${digits.slice(8, 10)}-${digits.slice(10, 12)}`;
  }
  return phone;
}

export function formatUzbekDate(dateString: string | Date | undefined | null): string {
  if (!dateString) return '';
  const date = new Date(dateString);
  if (isNaN(date.getTime())) return '';
  return date.toLocaleDateString('uz-UZ', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}


/** Narrow no-break space (U+202F): groups digits without letting a line break split the number. */
const THIN_SPACE = ' ';

/** Groups an amount with thin spaces, e.g. 1 250 000 (no currency unit; Money renders that). */
export function formatUzs(amount: number | undefined | null): string {
  if (amount === undefined || amount === null || !Number.isFinite(amount)) return '0';
  const rounded = Math.round(amount);
  const sign = rounded < 0 ? '-' : '';
  return sign + Math.abs(rounded).toString().replace(/\B(?=(\d{3})+(?!\d))/g, THIN_SPACE);
}
