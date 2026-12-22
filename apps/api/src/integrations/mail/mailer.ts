import nodemailer, { type Transporter } from "nodemailer";
import { BRAND } from "@mnalesh/validators";
import { env } from "../../config/env";
import { logger } from "../../common/logger";

export type MailMessage = { to: string; subject: string; text: string; html?: string };

export interface Mailer {
  send(message: MailMessage): Promise<void>;
}

/** SMTP when SMTP_HOST is set; otherwise messages are logged (development / tests). */
class SmtpMailer implements Mailer {
  private readonly transport: Transporter;
  constructor() {
    this.transport = nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_PORT === 465,
      auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined,
    });
  }
  async send(message: MailMessage) {
    await this.transport.sendMail({ from: env.MAIL_FROM, ...message });
  }
}

class LogMailer implements Mailer {
  async send(message: MailMessage) {
    logger.info({ to: message.to, subject: message.subject }, "Email (not sent: SMTP not configured)");
  }
}

export function createMailer(): Mailer {
  return env.SMTP_HOST ? new SmtpMailer() : new LogMailer();
}

/** Plain, brand-consistent transactional email layout. */
export function layoutEmail(title: string, paragraphs: string[], cta?: { label: string; url: string }) {
  const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const html = `<!doctype html><html><body style="margin:0;background:#FAFAF8;font-family:Arial,sans-serif;color:#1C1C1A">
<table width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 16px">
<table width="560" cellpadding="0" cellspacing="0" style="background:#fff;border:1px solid #E8E6E1;border-radius:14px">
<tr><td style="padding:24px 28px;border-bottom:1px solid #E8E6E1;font-size:20px;font-weight:700;color:#E8622A">${BRAND.name}</td></tr>
<tr><td style="padding:28px"><h1 style="margin:0 0 16px;font-size:20px">${esc(title)}</h1>
${paragraphs.map((p) => `<p style="margin:0 0 12px;line-height:1.6;color:#4A4843">${esc(p)}</p>`).join("")}
${cta ? `<p style="margin:24px 0 0"><a href="${esc(cta.url)}" style="background:#E8622A;color:#fff;text-decoration:none;padding:12px 20px;border-radius:10px;font-weight:600">${esc(cta.label)}</a></p>` : ""}
</td></tr><tr><td style="padding:16px 28px;font-size:12px;color:#9E9B95;border-top:1px solid #E8E6E1">${BRAND.name} · ${BRAND.tagline}</td></tr>
</table></td></tr></table></body></html>`;
  const text = [title, "", ...paragraphs, ...(cta ? ["", `${cta.label}: ${cta.url}`] : []), "", `— ${BRAND.name}`].join("\n");
  return { html, text };
}
