// Plain code (no imports), so it can be tested on its own.

/** Blanks out what could identify someone, in any text Sentry would send. */
export function scrub(text: string): string {
  return text
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, "[email]")
    .replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, "[id]")
    // Phone numbers: 9 to 14 digits, maybe with spaces or dashes. Dates (8 digits) stay.
    .replace(/(?<![\w-])\+?\d(?:[\s-]?\d){8,13}(?![\w-])/g, "[number]");
}
