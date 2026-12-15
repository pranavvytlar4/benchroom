import { z } from "zod";

export const SEMESTER_NUMBERS = [1, 2, 3, 4, 5, 6, 7, 8] as const;

export const semesterNumberSchema = z.coerce
  .number()
  .int()
  .min(1, "Semester must be between 1 and 12")
  .max(12, "Semester must be between 1 and 12");

export const USERNAME_REGEX = /^[a-zA-Z0-9_]{3,20}$/;

export function normalizeUsername(raw: string): string {
  return raw.trim().toLowerCase();
}

export function normalizeRollNumber(raw: string): string {
  return raw.trim().replace(/\s+/g, "").toUpperCase();
}

/**
 * Collapses duplicated display names emitted by Google Workspace directories
 * where both Given Name and Family Name contain the full student name
 * (e.g. "CHIKOTI SAI VISHAL CHIKOTI SAI VISHAL" -> "CHIKOTI SAI VISHAL").
 */
export function normalizeDisplayName(
  rawName: string,
  givenName?: string | null,
  familyName?: string | null
): string {
  const collapse = (value: string | null | undefined) =>
    (value ?? "").trim().replace(/\s+/g, " ");

  const given = collapse(givenName);
  const family = collapse(familyName);
  const full = collapse(rawName);

  if (given && family && given.toLowerCase() === family.toLowerCase()) {
    return given;
  }

  const candidate = full || collapse(`${given} ${family}`);
  if (!candidate) return "";

  const words = candidate.split(" ");
  if (words.length >= 2 && words.length % 2 === 0) {
    const mid = words.length / 2;
    const firstHalf = words.slice(0, mid).join(" ");
    const secondHalf = words.slice(mid).join(" ");
    if (firstHalf.toLowerCase() === secondHalf.toLowerCase()) {
      return firstHalf;
    }
  }

  return candidate;
}

export function slugifyOrgName(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
}

/**
 * Normalizes comma/space/semicolon-separated domain strings or arrays into clean
 * lowercase hostnames (strips leading `@`, email local-parts, schemes, and wildcards).
 */
export function normalizeAllowedEmailDomains(
  raw: string | readonly string[] | null | undefined
): string[] {
  if (!raw) return [];
  const rawTokens = Array.isArray(raw)
    ? raw.flatMap((item) =>
        typeof item === "string" ? item.split(/[\s,;|]+/) : []
      )
    : typeof raw === "string"
      ? raw.split(/[\s,;|]+/)
      : [];

  const seen = new Set<string>();
  const normalized: string[] = [];

  for (const token of rawTokens) {
    let cleaned = token.trim().toLowerCase();
    if (!cleaned) continue;

    // Strip http(s):// and path/query suffixes if a URL was pasted
    cleaned = cleaned.replace(/^https?:\/\//, "").split(/[/?#]/)[0] ?? "";
    // Support both "@cmrtc.ac.in" and full email hints like "user@cmrtc.ac.in"
    if (cleaned.includes("@")) {
      cleaned = cleaned.slice(cleaned.lastIndexOf("@") + 1);
    }
    // Strip wildcard/dot prefixes like "*.cmrtc.ac.in" or ".cmrtc.ac.in"
    cleaned = cleaned.replace(/^\*+\.?/, "").replace(/^\.+|\.+$/g, "");

    if (!cleaned || cleaned === "*" || cleaned === "any" || cleaned === "all") {
      continue;
    }
    if (!cleaned.includes(".") || /\s/.test(cleaned)) {
      continue;
    }
    if (!seen.has(cleaned)) {
      seen.add(cleaned);
      normalized.push(cleaned);
    }
  }

  return normalized;
}

/**
 * Checks whether an email matches an organization's allowed email domains.
 * Empty list means any valid email domain is allowed.
 */
export function isEmailAllowedForOrg(
  email: string,
  allowedDomains: string | readonly string[] | null | undefined
): boolean {
  const normalizedDomains = normalizeAllowedEmailDomains(allowedDomains);
  if (!normalizedDomains.length) return true;
  const domain = email.trim().toLowerCase().split("@")[1]?.trim();
  if (!domain) return false;
  return normalizedDomains.some(
    (allowed) => domain === allowed || domain.endsWith(`.${allowed}`)
  );
}

export const optionalHttpUrlSchema = z
  .string()
  .trim()
  .refine(
    (value) => {
      if (!value) return true;
      try {
        const parsed = new URL(value);
        return parsed.protocol === "http:" || parsed.protocol === "https:";
      } catch {
        return false;
      }
    },
    { message: "Must be a valid http(s) URL" }
  );

const optionalUrlSchema = optionalHttpUrlSchema.optional().default("");

export const joinExistingOrgSchema = z
  .object({
    mode: z.literal("join"),
    name: z.string().trim().min(2, "Full name is required").max(80),
    username: z
      .string()
      .trim()
      .regex(
        USERNAME_REGEX,
        "Username must be 3-20 characters (letters, numbers, underscore)"
      ),
    accountType: z.enum(["STUDENT", "FACULTY"]),
    organizationId: z.string().trim().min(1, "Please select an organization"),
    sectionId: z.string().trim().optional().default(""),
    rollNumber: z.string().trim().max(32).optional().default(""),
    employeeId: z.string().trim().max(32).optional().default(""),
    bio: z.string().trim().max(300).optional().default(""),
    githubUrl: optionalUrlSchema,
    linkedinUrl: optionalUrlSchema,
  })
  .superRefine((data, ctx) => {
    if (data.accountType === "STUDENT") {
      if (!data.sectionId) {
        ctx.addIssue({
          code: "custom",
          path: ["sectionId"],
          message: "Students must choose a section",
        });
      }
      if (!normalizeRollNumber(data.rollNumber)) {
        ctx.addIssue({
          code: "custom",
          path: ["rollNumber"],
          message: "Roll number is required for students",
        });
      }
    }
  });

export const createOrgOnboardingSchema = z.object({
  mode: z.literal("create"),
  name: z.string().trim().min(2, "Full name is required").max(80),
  username: z
    .string()
    .trim()
    .regex(
      USERNAME_REGEX,
      "Username must be 3-20 characters (letters, numbers, underscore)"
    ),
  organizationName: z
    .string()
    .trim()
    .min(3, "College / organization name must be at least 3 characters")
    .max(100),
  regulationName: z.string().trim().min(2).max(64).default("R25"),
  departmentName: z.string().trim().min(2).max(80).default("Computer Science & Engineering"),
  departmentCode: z.string().trim().min(2).max(16).default("CSM"),
  batchName: z.string().trim().min(2).max(64).optional().default("2025 to 2029 batch"),
  yearNumber: z.coerce.number().int().min(1).max(6).default(1),
  yearLabel: z.string().trim().min(1).max(32).optional(),
  sectionName: z.string().trim().min(1).max(32).default("CSM-A"),
  allowedEmailDomains: z.string().trim().optional().default(""),
  bio: z.string().trim().max(300).optional().default(""),
  githubUrl: optionalUrlSchema,
  linkedinUrl: optionalUrlSchema,
});

export const onboardingPayloadSchema = z.discriminatedUnion("mode", [
  joinExistingOrgSchema,
  createOrgOnboardingSchema,
]);

export type OnboardingPayload = z.infer<typeof onboardingPayloadSchema>;

export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 128;

export const passwordSchema = z
  .string()
  .min(
    PASSWORD_MIN_LENGTH,
    `Password must be at least ${PASSWORD_MIN_LENGTH} characters.`
  )
  .max(
    PASSWORD_MAX_LENGTH,
    `Password cannot exceed ${PASSWORD_MAX_LENGTH} characters.`
  )
  .refine((val) => val.trim().length > 0, {
    message: "Password cannot be only spaces.",
  });

export function validatePasswordStrength(
  password: string
): { valid: true } | { valid: false; error: string } {
  const parsed = passwordSchema.safeParse(password);
  if (!parsed.success) {
    return {
      valid: false,
      error:
        parsed.error.issues[0]?.message ??
        `Password must be ${PASSWORD_MIN_LENGTH}-${PASSWORD_MAX_LENGTH} characters.`,
    };
  }
  return { valid: true };
}

export function normalizeEmailInput(email: string): string {
  return email.trim().toLowerCase();
}

export const otpCodeSchema = z
  .string()
  .trim()
  .regex(/^\d{6}$/, "Enter the 6-digit verification code sent to your email.");

export function maskEmailAddress(email: string): string {
  const [local = "", domain = ""] = email.trim().toLowerCase().split("@");
  if (!domain) return email;
  if (local.length <= 2) {
    return `${local[0] ?? "*"}***@${domain}`;
  }
  return `${local.slice(0, 2)}${"*".repeat(Math.min(4, Math.max(2, local.length - 2)))}@${domain}`;
}

/**
 * Ensures post-login redirect paths stay strictly relative to this site.
 */
export function sanitizeRedirectPath(
  raw: string | null | undefined,
  fallback = "/dashboard"
): string {
  const trimmed = raw?.trim() ?? "";
  if (!trimmed.startsWith("/") || trimmed.startsWith("//")) {
    return fallback;
  }
  return trimmed;
}
