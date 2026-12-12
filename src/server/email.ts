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

export function getAppBaseUrl(): string {
  const configured =
    process.env.AUTH_URL?.trim() ||
    process.env.NEXTAUTH_URL?.trim() ||
    process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (configured) {
    return configured.replace(/\/+$/, "");
  }
  const vercelHost = process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
  if (vercelHost) {
    return `https://${vercelHost.replace(/^https?:\/\//, "").replace(/\/+$/, "")}`;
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

function getSmtpTransporter(): { transporter: Transporter; fromAddress: string } {
  const user = process.env.SMTP_USER!.trim();
  const host = process.env.SMTP_HOST?.trim() || "smtp.gmail.com";
  const rawPass = process.env.SMTP_PASS!.trim();
  const pass = host.includes("gmail.com") ? rawPass.replace(/\s+/g, "") : rawPass;
  const port = Number(process.env.SMTP_PORT?.trim() || "465");
  const secure = process.env.SMTP_SECURE
    ? process.env.SMTP_SECURE.trim().toLowerCase() === "true"
    : port === 465;

  const key = `${host}:${port}:${secure ? "1" : "0"}:${user}:${pass}:pool`;
  if (!globalForMail.smtpTransporter || globalForMail.smtpKey !== key) {
    globalForMail.smtpTransporter = nodemailer.createTransport({
      host,
      port,
      secure,
      pool: true,
      maxConnections: 3,
      maxMessages: 100,
      auth: { user, pass },
    });
    globalForMail.smtpKey = key;
  }

  const fromAddress = process.env.EMAIL_FROM?.trim() || `Benchroom <${user}>`;
  return { transporter: globalForMail.smtpTransporter, fromAddress };
}

function renderBrandedEmailHtml(params: {
  heading: string;
  bodyHtml: string;
  ctaLabel: string;
  ctaUrl: string;
  footerNote: string;
}): string {
  return `
    <div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;max-width:560px;margin:0 auto;padding:28px 24px;color:#0f172a;background:#ffffff;border:1px solid #e2e8f0;border-radius:16px">
      <div style="font-size:13px;font-weight:700;letter-spacing:0.04em;color:#4f46e5;text-transform:uppercase;margin-bottom:10px">Benchroom</div>
      <h2 style="margin:0 0 12px;font-size:20px;line-height:1.3;color:#0f172a">${escapeHtml(params.heading)}</h2>
      <div style="font-size:14px;line-height:1.6;color:#334155">${params.bodyHtml}</div>
      <p style="margin:24px 0">
        <a href="${escapeHtml(params.ctaUrl)}" style="display:inline-block;background:#4f46e5;color:#ffffff;padding:12px 22px;border-radius:999px;text-decoration:none;font-size:14px;font-weight:600">
          ${escapeHtml(params.ctaLabel)}
        </a>
      </p>
      <p style="margin:0;font-size:12px;line-height:1.5;color:#64748b">${escapeHtml(params.footerNote)}</p>
    </div>
  `;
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
      process.env.EMAIL_FROM?.trim() || "Benchroom <noreply@benchroom.local>";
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
      const { transporter, fromAddress } = getSmtpTransporter();
      await transporter.sendMail({
        from: fromAddress,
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
  const note = input.customMessage?.trim();
  const noteHtml = note
    ? `<p style="margin:12px 0;padding:12px 14px;border-left:3px solid #4f46e5;background:#f8fafc;color:#1e293b;border-radius:6px">${escapeHtml(note)}</p>`
    : "";
  const noteText = note ? `\n\nMessage: ${note}` : "";

  return sendTransactionalEmail({
    to: input.to,
    subject: `You're invited to join ${input.organizationName} on Benchroom`,
    html: renderBrandedEmailHtml({
      heading: `Join ${input.organizationName}`,
      bodyHtml: `<p><strong>${escapeHtml(input.invitedByName)}</strong> invited you as <strong>${escapeHtml(input.roleName)}</strong> on Benchroom.</p>${noteHtml}`,
      ctaLabel: "Accept Invitation",
      ctaUrl: input.joinUrl,
      footerNote: `Sign in with Google using ${input.to} to join immediately. Link: ${input.joinUrl}`,
    }),
    text: `${input.invitedByName} invited you as ${input.roleName} to join ${input.organizationName} on Benchroom: ${input.joinUrl}${noteText}`,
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
  return sendTransactionalEmail({
    to: input.to,
    subject: `Added to ${input.sectionPath} · ${input.organizationName}`,
    html: renderBrandedEmailHtml({
      heading: `You were added to ${input.sectionPath}`,
      bodyHtml: `<p>${escapeHtml(greeting)}<strong>${escapeHtml(input.addedByName)}</strong> added your account (${escapeHtml(input.to)}) to <strong>${escapeHtml(input.sectionPath)}</strong> in <strong>${escapeHtml(input.organizationName)}</strong>.</p>`,
      ctaLabel: "Open Section Subjects",
      ctaUrl: input.openUrl,
      footerNote: `Open Benchroom anytime with ${input.to}: ${input.openUrl}`,
    }),
    text: `${greeting}${input.addedByName} added you to ${input.sectionPath} in ${input.organizationName} on Benchroom: ${input.openUrl}`,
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
  return sendTransactionalEmail({
    to: input.to,
    subject: `Team invite: ${input.projectTitle} on Benchroom`,
    html: renderBrandedEmailHtml({
      heading: `Project team invite: ${input.projectTitle}`,
      bodyHtml: `<p>${escapeHtml(greeting)}<strong>${escapeHtml(input.inviterName)}</strong> invited you to join the project team <strong>${escapeHtml(input.projectTitle)}</strong> (${escapeHtml(input.projectDomain)}) in ${escapeHtml(input.organizationName)}.</p>`,
      ctaLabel: "Review & Accept Invite",
      ctaUrl: input.acceptUrl,
      footerNote: `Open the team invite on Benchroom: ${input.acceptUrl}`,
    }),
    text: `${greeting}${input.inviterName} invited you to join the project "${input.projectTitle}" (${input.projectDomain}) in ${input.organizationName}: ${input.acceptUrl}`,
  });
}
