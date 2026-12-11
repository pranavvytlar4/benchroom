export interface SendInviteEmailInput {
  to: string;
  organizationName: string;
  roleName: string;
  joinUrl: string;
  invitedByName: string;
}

export interface EmailSendResult {
  ok: boolean;
  provider: "resend" | "dev-preview";
  error?: string;
}

/**
 * Sends an organization invite email via Resend when RESEND_API_KEY is configured,
 * or returns a structured dev-preview result in local development.
 */
export async function sendInviteEmail(
  input: SendInviteEmailInput
): Promise<EmailSendResult> {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const from = process.env.EMAIL_FROM?.trim() || "Benchroom <noreply@benchroom.local>";

  if (!apiKey) {
    console.info(
      `[Email Dev Preview] To: ${input.to} | Org: ${input.organizationName} | Role: ${input.roleName} | Join: ${input.joinUrl}`
    );
    return { ok: true, provider: "dev-preview" };
  }

  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from,
        to: [input.to],
        subject: `You're invited to join ${input.organizationName} on Benchroom`,
        html: `
          <div style="font-family:sans-serif;max-width:560px;margin:0 auto;padding:24px">
            <h2>Join ${input.organizationName}</h2>
            <p>${input.invitedByName} invited you as <strong>${input.roleName}</strong> on Benchroom.</p>
            <p style="margin:24px 0">
              <a href="${input.joinUrl}" style="background:#4f46e5;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:600">
                Accept Invitation
              </a>
            </p>
            <p style="font-size:12px;color:#64748b">Only the invited Google account (${input.to}) can accept this link.</p>
          </div>
        `,
      }),
    });

    if (!res.ok) {
      const text = await res.text();
      return { ok: false, provider: "resend", error: text.slice(0, 200) };
    }

    return { ok: true, provider: "resend" };
  } catch (err) {
    return {
      ok: false,
      provider: "resend",
      error: err instanceof Error ? err.message : "Failed to send email",
    };
  }
}
