// Український номер у вигляді +380XXXXXXXXX; незнайомий формат лишаємо, як ввели
export function normalizePhoneUA(input) {
  const digits = (input || "").replace(/\D/g, "");
  if (digits.length === 9) return `+380${digits}`;
  if (digits.length === 10 && digits.startsWith("0")) return `+380${digits.slice(1)}`;
  if (digits.length === 12 && digits.startsWith("380")) return `+${digits}`;
  return (input || "").trim();
}
