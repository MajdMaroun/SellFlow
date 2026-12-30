/** Keeps digits and a leading +, converting Arabic digits, so one number is not saved twice. */
export const normalizePhone = (value: string) => value
  .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660))
  .replace(/^\s*00/, '+').replace(/(?!^\+)\D/g, '');

/** Quotes a CSV cell and stops spreadsheets from running it as a formula. */
export const csvCell = (value: unknown) => {
  const text = String(value ?? '');
  return `"${(/^[=+\-@\t\r]/.test(text) ? `'${text}` : text).replaceAll('"', '""')}"`;
};
