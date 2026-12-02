/** Round to paise (2 decimals) without float drift. */
export function round2(x: number): number {
  return Math.round((x + Number.EPSILON) * 100) / 100;
}

/** Values within half a paisa are treated as equal. */
export const EPS = 0.005;

/** 2150 -> "2,150", 2142.3 -> "2,142.30" (Indian digit grouping). */
export function formatINR(x: number): string {
  const v = round2(x);
  const whole = Number.isInteger(v);
  return v.toLocaleString("en-IN", {
    minimumFractionDigits: whole ? 0 : 2,
    maximumFractionDigits: 2,
  });
}

/** "₹2,150" */
export function rupees(x: number): string {
  return `₹${formatINR(x)}`;
}

export function sum(xs: number[]): number {
  return round2(xs.reduce((a, b) => a + b, 0));
}
