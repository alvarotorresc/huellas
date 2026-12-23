/** Fills the `{placeholders}` of a text. A missing value is a programming error. */
export function formatText(template: string, params: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (_placeholder, key: string) => {
    const value = params[key];
    if (value === undefined) throw new Error(`Missing value for "{${key}}"`);
    return String(value);
  });
}
