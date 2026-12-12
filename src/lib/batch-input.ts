export interface ParsedDepartmentInput {
  code: string;
  name: string;
}

export interface ParsedYearInput {
  yearNumber: number;
  label: string;
}

export interface ParsedSubjectInput {
  name: string;
  code: string;
}

const SHORT_CODE_PATTERN = /^[A-Za-z0-9._-]{2,16}$/;

function splitDelimiters(raw: string): string[] {
  return raw
    .split(/[\r\n,;]+/)
    .map((part) => part.trim())
    .filter(Boolean);
}

/**
 * Parses one or more departments from comma/newline-separated items.
 * Accepts "CSM - AI & ML", "CSM: AI & ML", "CSM | AI & ML", or bare codes like "CSM, CSD, CSE".
 */
export function parseMultipleDepartments(raw: string): ParsedDepartmentInput[] {
  const seen = new Set<string>();
  const results: ParsedDepartmentInput[] = [];

  for (const item of splitDelimiters(raw)) {
    const match = item.match(/^(.+?)\s*(?:—|:|\||-\s|\s-)\s*(.+)$/);
    let code = item;
    let name = item;

    if (match) {
      code = match[1].trim();
      name = match[2].trim() || code;
    }

    const normalizedCode = code.replace(/\s+/g, "").toUpperCase().slice(0, 16);
    if (normalizedCode.length < 2 || seen.has(normalizedCode)) continue;
    seen.add(normalizedCode);

    results.push({
      code: normalizedCode,
      name: name.slice(0, 100),
    });
  }

  return results;
}

/**
 * Parses years from ranges ("1-4", "1 to 4") or lists ("1, 2, 3, 4", "1 year, 2 year").
 */
export function parseMultipleYears(raw: string): ParsedYearInput[] {
  const byNumber = new Map<number, string>();

  for (const item of splitDelimiters(raw)) {
    const rangeMatch = item.match(
      /^(\d)\s*(?:-|to|–)\s*(\d)(?:\s*years?)?$/i
    );
    if (rangeMatch) {
      const start = Math.max(1, Math.min(6, Number(rangeMatch[1])));
      const end = Math.max(1, Math.min(6, Number(rangeMatch[2])));
      const [lo, hi] = start <= end ? [start, end] : [end, start];
      for (let n = lo; n <= hi; n += 1) {
        if (!byNumber.has(n)) {
          byNumber.set(n, `${n} year`);
        }
      }
      continue;
    }

    const numMatch = item.match(
      /(?:^|[^0-9])([1-6])(?:st|nd|rd|th)?(?:$|[^0-9])/i
    );
    if (!numMatch) continue;
    const yearNumber = Number(numMatch[1]);
    const isBareNumber = /^\d+$/.test(item);
    const label = isBareNumber ? `${yearNumber} year` : item.slice(0, 32);

    if (!byNumber.has(yearNumber)) {
      byNumber.set(yearNumber, label);
    }
  }

  return [...byNumber.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([yearNumber, label]) => ({ yearNumber, label }));
}

/**
 * Parses comma- or newline-separated section names (uppercased and deduplicated).
 */
export function parseMultipleSections(raw: string): string[] {
  const seen = new Set<string>();
  const results: string[] = [];

  for (const item of splitDelimiters(raw)) {
    const normalized = item.toUpperCase().slice(0, 32);
    if (!normalized || seen.has(normalized)) continue;
    seen.add(normalized);
    results.push(normalized);
  }

  return results;
}

/**
 * Parses multiple subjects from lines/commas.
 * Supports "CS201: Data Structures", "CS201 - Data Structures", "Data Structures (CS201)", or "Data Structures".
 */
export function parseMultipleSubjects(raw: string): ParsedSubjectInput[] {
  const seen = new Set<string>();
  const results: ParsedSubjectInput[] = [];

  for (const item of splitDelimiters(raw)) {
    let name = item;
    let code = "";

    const prefixMatch = item.match(/^([A-Za-z0-9._-]{2,16})\s*(?::|\||-\s)\s*(.+)$/);
    if (prefixMatch && SHORT_CODE_PATTERN.test(prefixMatch[1])) {
      code = prefixMatch[1].toUpperCase();
      name = prefixMatch[2].trim();
    } else {
      const parenMatch = item.match(/^(.+?)\s*\(([A-Za-z0-9._-]{2,16})\)$/);
      if (parenMatch) {
        name = parenMatch[1].trim();
        code = parenMatch[2].toUpperCase();
      }
    }

    const cleanName = name.trim().slice(0, 120);
    if (cleanName.length < 2) continue;

    const dedupeKey = cleanName.toLowerCase();
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);

    results.push({ name: cleanName, code: code.slice(0, 32) });
  }

  return results;
}
