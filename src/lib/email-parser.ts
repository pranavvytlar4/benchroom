const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export interface ParsedEmailBatch {
  validEmails: string[];
  invalidEntries: string[];
  duplicateCount: number;
}

/**
 * Parses comma, space, semicolon, or newline/CSV-separated emails,
 * deduplicating and separating invalid addresses for preview before sending.
 */
export function parseBulkEmails(rawInput: string): ParsedEmailBatch {
  const tokens = rawInput
    .split(/[\s,;|\r\n]+/)
    .map((token) =>
      token.trim().replace(/^["'<]+|["'>]+$/g, "").toLowerCase()
    )
    .filter((token) => token.length > 0 && token !== "email");

  const seen = new Set<string>();
  const validEmails: string[] = [];
  const invalidEntries: string[] = [];
  let duplicateCount = 0;

  for (const token of tokens) {
    if (!EMAIL_REGEX.test(token)) {
      invalidEntries.push(token);
      continue;
    }
    if (seen.has(token)) {
      duplicateCount += 1;
      continue;
    }
    seen.add(token);
    validEmails.push(token);
  }

  return { validEmails, invalidEntries, duplicateCount };
}
