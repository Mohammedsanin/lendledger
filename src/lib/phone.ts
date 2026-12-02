/** "98765 43210" | "+91-98765-43210" | "098765..." → "+919876543210" */
export function normalizePhone(raw: string): string {
  const d = raw.replace(/\D/g, "");
  const ten = d.length === 12 && d.startsWith("91") ? d.slice(2) : d.length === 11 && d.startsWith("0") ? d.slice(1) : d;
  if (!/^[6-9]\d{9}$/.test(ten)) throw new Error("Enter a valid 10-digit Indian mobile number");
  return `+91${ten}`;
}
