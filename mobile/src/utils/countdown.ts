export const MINUTE = 60 * 1000;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;

interface CountdownLabels {
  trDays: string;
  trHours: string;
  trMinutes: string;
}

/**
 * Time left until `autoReleaseAt` as "2 kun 4 soat" / "3 soat 12 daq" / "8 daq".
 * Returns null once the moment has passed.
 */
export function formatTimeLeft(autoReleaseAt: string, now: number, t: CountdownLabels): string | null {
  const left = new Date(autoReleaseAt).getTime() - now;
  if (Number.isNaN(left) || left <= 0) return null;
  const d = Math.floor(left / DAY);
  const h = Math.floor((left % DAY) / HOUR);
  const m = Math.max(1, Math.floor((left % HOUR) / MINUTE));
  const part = (tpl: string, n: number) => tpl.replace('{n}', String(n));
  if (d > 0) return `${part(t.trDays, d)} ${part(t.trHours, h)}`;
  if (h > 0) return `${part(t.trHours, h)} ${part(t.trMinutes, m)}`;
  return part(t.trMinutes, m);
}
