import nodemailer, { type Transporter } from "nodemailer";

export type EmailProvider = "resend" | "smtp" | "dev-preview";

export interface EmailSendResult {
  ok: boolean;
  provider: EmailProvider;
  error?: string;
}

export interface EmailDeliverySummary {
  sentCount: number;
  previewCount: number;
  failedCount: number;
  provider: EmailProvider;
  firstError?: string;
}

const globalForMail = globalThis as unknown as {
  smtpTransporter?: Transporter;
  smtpKey?: string;
};

function isLocalhostUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return (
      parsed.hostname === "localhost" ||
      parsed.hostname === "127.0.0.1" ||
      parsed.hostname === "0.0.0.0" ||
      parsed.hostname.endsWith(".local")
    );
  } catch {
    return rawUrl.includes("localhost") || rawUrl.includes("127.0.0.1");
  }
}

function resolveRequestOrigin(request?: Request): string | null {
  if (!request) return null;
  const forwardedHost = request.headers
    .get("x-forwarded-host")
    ?.split(",")[0]
    ?.trim();
  const host = forwardedHost || request.headers.get("host")?.trim();
  if (!host) return null;

  const isLocalHost =
    host.startsWith("localhost") ||
    host.startsWith("127.0.0.1") ||
    host.startsWith("0.0.0.0");
  const proto =
    request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() ||
    (isLocalHost ? "http" : "https");

  return `${proto}://${host}`.replace(/\/+$/, "");
}

/**
 * Resolves the public origin used inside transactional email links.
 * Prefers explicit HTTPS public URLs over localhost so invitation links don't trigger phishing/spam filters.
 */
export function getAppBaseUrl(request?: Request): string {
  const explicitEmailUrl = process.env.EMAIL_APP_URL?.trim();
  if (explicitEmailUrl) {
    return explicitEmailUrl.replace(/\/+$/, "");
  }

  const configured =
    process.env.AUTH_URL?.trim() ||
    process.env.NEXTAUTH_URL?.trim() ||
    process.env.NEXT_PUBLIC_APP_URL?.trim();

  if (configured && !isLocalhostUrl(configured)) {
    return configured.replace(/\/+$/, "");
  }

  const requestOrigin = resolveRequestOrigin(request);
  if (requestOrigin && !isLocalhostUrl(requestOrigin)) {
    return requestOrigin;
  }

  const vercelProdHost = process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
  if (vercelProdHost) {
    return `https://${vercelProdHost.replace(/^https?:\/\//, "").replace(/\/+$/, "")}`;
  }

  const vercelHost = process.env.VERCEL_URL?.trim();
  if (vercelHost) {
    return `https://${vercelHost.replace(/^https?:\/\//, "").replace(/\/+$/, "")}`;
  }

  if (configured) {
    return configured.replace(/\/+$/, "");
  }

  if (requestOrigin) {
    return requestOrigin;
  }

  return "http://localhost:3000";
}

export function getActiveEmailProvider(): EmailProvider {
  if (process.env.RESEND_API_KEY?.trim()) {
    return "resend";
  }
  if (process.env.SMTP_USER?.trim() && process.env.SMTP_PASS?.trim()) {
    return "smtp";
  }
  return "dev-preview";
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function extractEmailAddress(raw: string): string {
  const match = raw.match(/<([^>]+)>/);
  return (match ? match[1] : raw).trim().toLowerCase();
}

function getSmtpTransporter(): {
  transporter: Transporter;
  fromAddress: string;
  envelopeFrom: string;
  replyToAddress: string;
} {
  const user = process.env.SMTP_USER!.trim();
  const host = process.env.SMTP_HOST?.trim() || "smtp.gmail.com";
  const isGmailHost = host.toLowerCase().includes("gmail.com");
  const rawPass = process.env.SMTP_PASS!.trim();
  const pass = isGmailHost ? rawPass.replace(/\s+/g, "") : rawPass;
  const port = Number(process.env.SMTP_PORT?.trim() || "465");
  const secure = process.env.SMTP_SECURE
    ? process.env.SMTP_SECURE.trim().toLowerCase() === "true"
    : port === 465;

  const key = `${host}:${port}:${secure ? "1" : "0"}:${user}:${pass}:pool-v2`;
  if (!globalForMail.smtpTransporter || globalForMail.smtpKey !== key) {
    globalForMail.smtpTransporter = nodemailer.createTransport({
      host,
      port,
      secure,
      pool: true,
      maxConnections: isGmailHost ? 1 : 3,
      maxMessages: 100,
      ...(isGmailHost ? { rateDelta: 1000, rateLimit: 3 } : {}),
      auth: { user, pass },
    });
    globalForMail.smtpKey = key;
  }

  const configuredFrom = process.env.EMAIL_FROM?.trim();
  let fromAddress = `Benchroom <${user}>`;
  if (configuredFrom) {
    // Gmail SMTP rejects or flags messages whose From address differs from the authenticated mailbox.
    const sameAddress = extractEmailAddress(configuredFrom) === user.toLowerCase();
    if (!isGmailHost || sameAddress) {
      fromAddress = configuredFrom;
    } else {
      const displayMatch = configuredFrom.match(/^([^<]+)</);
      const displayName = displayMatch?.[1]?.trim() || "Benchroom";
      fromAddress = `${displayName} <${user}>`;
    }
  }

  const replyToAddress =
    process.env.EMAIL_REPLY_TO?.trim() || fromAddress;

  return {
    transporter: globalForMail.smtpTransporter,
    fromAddress,
    envelopeFrom: user,
    replyToAddress,
  };
}

function wrapEmailDocumentHtml(params: {
  title: string;
  preheader: string;
  innerHtml: string;
}): string {
  return `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${escapeHtml(params.title)}</title>
  </head>
  <body style="margin:0;padding:0;background-color:#f1f5f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0f172a;">
    <div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">${escapeHtml(params.preheader)}</div>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#f1f5f9;padding:24px 12px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border:1px solid #e2e8f0;border-radius:16px;">
            <tr>
              <td style="padding:28px 24px;">
                <div style="font-size:12px;font-weight:700;letter-spacing:0.06em;color:#4f46e5;text-transform:uppercase;margin-bottom:10px;">Benchroom</div>
                ${params.innerHtml}
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;
}

function renderBrandedEmailHtml(params: {
  title: string;
  preheader: string;
  heading: string;
  bodyHtml: string;
  ctaLabel: string;
  ctaUrl: string;
  footerNote: string;
}): string {
  const safeUrl = escapeHtml(params.ctaUrl);
  return wrapEmailDocumentHtml({
    title: params.title,
    preheader: params.preheader,
    innerHtml: `
      <h1 style="margin:0 0 12px;font-size:20px;line-height:1.3;color:#0f172a;">${escapeHtml(params.heading)}</h1>
      <div style="font-size:14px;line-height:1.6;color:#334155;">${params.bodyHtml}</div>
      <p style="margin:24px 0;">
        <a href="${safeUrl}" style="display:inline-block;background:#4f46e5;color:#ffffff;padding:12px 22px;border-radius:999px;text-decoration:none;font-size:14px;font-weight:600;">
          ${escapeHtml(params.ctaLabel)}
        </a>
      </p>
      <p style="margin:0 0 8px;font-size:12px;line-height:1.5;color:#64748b;">${escapeHtml(params.footerNote)}</p>
      <p style="margin:0;font-size:11px;line-height:1.5;color:#94a3b8;word-break:break-all;">
        If the button above does not open, paste this address in your browser:<br />
        <a href="${safeUrl}" style="color:#4f46e5;text-decoration:underline;">${safeUrl}</a>
      </p>
    `,
  });
}

async function sendTransactionalEmail(params: {
  to: string;
  subject: string;
  html: string;
  text: string;
}): Promise<EmailSendResult> {
  const provider = getActiveEmailProvider();

  if (provider === "resend") {
    const apiKey = process.env.RESEND_API_KEY!.trim();
    const from =
      process.env.EMAIL_FROM?.trim() || "Benchroom <onboarding@resend.dev>";
    const replyTo = process.env.EMAIL_REPLY_TO?.trim();
    try {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from,
          to: [params.to],
          ...(replyTo ? { reply_to: replyTo } : {}),
          subject: params.subject,
          html: params.html,
          text: params.text,
        }),
      });

      if (!res.ok) {
        const text = await res.text();
        return { ok: false, provider: "resend", error: text.slice(0, 220) };
      }

      return { ok: true, provider: "resend" };
    } catch (err) {
      return {
        ok: false,
        provider: "resend",
        error: err instanceof Error ? err.message : "Failed to send email via Resend",
      };
    }
  }

  if (provider === "smtp") {
    try {
      const { transporter, fromAddress, envelopeFrom, replyToAddress } =
        getSmtpTransporter();
      await transporter.sendMail({
        from: fromAddress,
        replyTo: replyToAddress,
        envelope: {
          from: envelopeFrom,
          to: params.to,
        },
        to: params.to,
        subject: params.subject,
        html: params.html,
        text: params.text,
      });
      return { ok: true, provider: "smtp" };
    } catch (err) {
      return {
        ok: false,
        provider: "smtp",
        error: err instanceof Error ? err.message : "Failed to send email via SMTP",
      };
    }
  }

  console.info(`[Email Dev Preview] To: ${params.to} | Subject: ${params.subject} | ${params.text}`);
  return { ok: true, provider: "dev-preview" };
}

export function summarizeEmailDeliveries(
  results: EmailSendResult[]
): EmailDeliverySummary {
  const firstFailed = results.find((r) => !r.ok);
  const activeProvider =
    results.find((r) => r.provider !== "dev-preview")?.provider ??
    getActiveEmailProvider();

  return {
    sentCount: results.filter((r) => r.ok && r.provider !== "dev-preview").length,
    previewCount: results.filter((r) => r.ok && r.provider === "dev-preview").length,
    failedCount: results.filter((r) => !r.ok).length,
    provider: activeProvider,
    ...(firstFailed?.error ? { firstError: firstFailed.error } : {}),
  };
}

function getConciseOrgName(organizationName: string): string {
  const idx = organizationName.indexOf(" (");
  return idx > 0 ? organizationName.slice(0, idx).trim() : organizationName.trim();
}

export interface SendInviteEmailInput {
  to: string;
  organizationName: string;
  roleName: string;
  joinUrl: string;
  invitedByName: string;
  customMessage?: string;
}

export async function sendInviteEmail(
  input: SendInviteEmailInput
): Promise<EmailSendResult> {
  const shortOrgName = getConciseOrgName(input.organizationName);
  const note = input.customMessage?.trim();
  const noteHtml = note
    ? `<p style="margin:12px 0;padding:12px 14px;border-left:3px solid #4f46e5;background:#f8fafc;color:#1e293b;border-radius:6px">${escapeHtml(note)}</p>`
    : "";
  const noteText = note ? `\n\nMessage from ${input.invitedByName}:\n${note}` : "";

  const subject = `You're invited to join ${shortOrgName} on Benchroom`;

  return sendTransactionalEmail({
    to: input.to,
    subject,
    html: renderBrandedEmailHtml({
      title: subject,
      preheader: `${input.invitedByName} invited you as ${input.roleName} in ${shortOrgName}.`,
      heading: `Join ${input.organizationName}`,
      bodyHtml: `<p><strong>${escapeHtml(input.invitedByName)}</strong> invited you as <strong>${escapeHtml(input.roleName)}</strong> in <strong>${escapeHtml(input.organizationName)}</strong> on Benchroom.</p>${noteHtml}`,
      ctaLabel: "Accept Invitation",
      ctaUrl: input.joinUrl,
      footerNote: `Open the invite with ${input.to} to continue with Google or create your login password.`,
    }),
    text: [
      `${input.invitedByName} invited you as ${input.roleName} to join ${input.organizationName} on Benchroom.`,
      noteText ? noteText.trim() : null,
      `Accept your invitation here: ${input.joinUrl}`,
      `You can sign in with Google (${input.to}) or set an email & password directly from the invite link.`,
    ]
      .filter(Boolean)
      .join("\n\n"),
  });
}

export interface SendSectionAddedEmailInput {
  to: string;
  studentName?: string | null;
  organizationName: string;
  sectionPath: string;
  openUrl: string;
  addedByName: string;
}

export async function sendSectionAddedEmail(
  input: SendSectionAddedEmailInput
): Promise<EmailSendResult> {
  const greeting = input.studentName?.trim() ? `Hi ${input.studentName.trim()}, ` : "";
  const shortOrgName = getConciseOrgName(input.organizationName);
  const subject = `Added to ${input.sectionPath} · ${shortOrgName}`;

  return sendTransactionalEmail({
    to: input.to,
    subject,
    html: renderBrandedEmailHtml({
      title: subject,
      preheader: `${input.addedByName} added you to ${input.sectionPath}.`,
      heading: `You were added to ${input.sectionPath}`,
      bodyHtml: `<p>${escapeHtml(greeting)}<strong>${escapeHtml(input.addedByName)}</strong> added your account (${escapeHtml(input.to)}) to <strong>${escapeHtml(input.sectionPath)}</strong> in <strong>${escapeHtml(input.organizationName)}</strong>.</p>`,
      ctaLabel: "Open Section Subjects",
      ctaUrl: input.openUrl,
      footerNote: `Sign in to Benchroom anytime using ${input.to}.`,
    }),
    text: [
      `${greeting}${input.addedByName} added you to ${input.sectionPath} in ${input.organizationName} on Benchroom.`,
      `Open section subjects: ${input.openUrl}`,
    ].join("\n\n"),
  });
}

export interface SendTeamInviteEmailInput {
  to: string;
  recipientName?: string | null;
  organizationName: string;
  projectTitle: string;
  projectDomain: string;
  inviterName: string;
  acceptUrl: string;
}

export async function sendTeamInviteEmail(
  input: SendTeamInviteEmailInput
): Promise<EmailSendResult> {
  const greeting = input.recipientName?.trim()
    ? `Hi ${input.recipientName.trim()}, `
    : "";
  const subject = `Team invite: ${input.projectTitle} on Benchroom`;

  return sendTransactionalEmail({
    to: input.to,
    subject,
    html: renderBrandedEmailHtml({
      title: subject,
      preheader: `${input.inviterName} invited you to join ${input.projectTitle}.`,
      heading: `Project team invite: ${input.projectTitle}`,
      bodyHtml: `<p>${escapeHtml(greeting)}<strong>${escapeHtml(input.inviterName)}</strong> invited you to join the project team <strong>${escapeHtml(input.projectTitle)}</strong> (${escapeHtml(input.projectDomain)}) in ${escapeHtml(input.organizationName)}.</p>`,
      ctaLabel: "Review & Accept Invite",
      ctaUrl: input.acceptUrl,
      footerNote: "Sign in to Benchroom to review and accept this project team invitation.",
    }),
    text: [
      `${greeting}${input.inviterName} invited you to join the project "${input.projectTitle}" (${input.projectDomain}) in ${input.organizationName}.`,
      `Review and accept invite: ${input.acceptUrl}`,
    ].join("\n\n"),
  });
}

export type PasswordOtpEmailPurpose =
  | "REGISTER"
  | "SET_PASSWORD"
  | "RESET_PASSWORD"
  | "JOIN_INVITE";

export interface SendPasswordOtpEmailInput {
  to: string;
  code: string;
  purpose: PasswordOtpEmailPurpose;
  expiresMinutes: number;
}

const OTP_EMAIL_COPY: Record<
  PasswordOtpEmailPurpose,
  { subject: string; heading: string; description: string }
> = {
  REGISTER: {
    subject: "Your Benchroom verification code",
    heading: "Verify your email to create your password",
    description:
      "Enter this 6-digit verification code to finish creating your Benchroom account and login password.",
  },
  SET_PASSWORD: {
    subject: "Verify your Benchroom password setup",
    heading: "Confirm your login password change",
    description:
      "Enter this 6-digit verification code to set or update the email and password login on your Benchroom account.",
  },
  RESET_PASSWORD: {
    subject: "Reset your Benchroom password",
    heading: "Password reset verification code",
    description:
      "Enter this 6-digit verification code on the Forgot Password screen to choose a new Benchroom login password.",
  },
  JOIN_INVITE: {
    subject: "Your Benchroom invite verification code",
    heading: "Verify your email to join and set a password",
    description:
      "Enter this 6-digit verification code to verify your email address, set your password, and join your organization.",
  },
};

export async function sendPasswordOtpEmail(
  input: SendPasswordOtpEmailInput
): Promise<EmailSendResult> {
  const copy = OTP_EMAIL_COPY[input.purpose];
  const safeCode = escapeHtml(input.code);

  return sendTransactionalEmail({
    to: input.to,
    subject: copy.subject,
    html: wrapEmailDocumentHtml({
      title: copy.subject,
      preheader: `Your Benchroom verification code is ${input.code}. Valid for ${input.expiresMinutes} minutes.`,
      innerHtml: `
        <h1 style="margin:0 0 12px;font-size:20px;line-height:1.3;color:#0f172a;">${escapeHtml(copy.heading)}</h1>
        <p style="margin:0 0 16px;font-size:14px;line-height:1.6;color:#334155;">${escapeHtml(copy.description)}</p>
        <div style="margin:20px 0;padding:16px 20px;background:#f8fafc;border:1px solid #cbd5e1;border-radius:12px;text-align:center;">
          <span style="font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;font-size:30px;font-weight:700;letter-spacing:8px;color:#0f172a;">${safeCode}</span>
        </div>
        <p style="margin:0 0 8px;font-size:12px;line-height:1.5;color:#64748b;">
          This code expires in ${input.expiresMinutes} minutes. Never share it with anyone.
        </p>
        <p style="margin:0;font-size:12px;line-height:1.5;color:#94a3b8;">
          If you did not request this for ${escapeHtml(input.to)}, you can safely ignore this email.
        </p>
      `,
    }),
    text: [
      copy.heading,
      copy.description,
      `Verification code: ${input.code}`,
      `This code expires in ${input.expiresMinutes} minutes.`,
      `If you did not request this for ${input.to}, you can safely ignore this message.`,
    ].join("\n\n"),
  });
}
