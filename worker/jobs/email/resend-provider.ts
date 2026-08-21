import { EmailMessage, EmailProvider, EmailResult } from './types.js';

export class ResendEmailProvider implements EmailProvider {
  name = 'resend';
  private apiKey = process.env.RESEND_API_KEY || '';
  private fromAddress = process.env.RESEND_FROM_EMAIL || 'notifications@caresync.test';

  async sendEmail(message: EmailMessage): Promise<EmailResult> {
    if (!this.apiKey) {
      throw new Error('RESEND_API_KEY is not configured for Resend email provider.');
    }

    const payload = {
      from: this.fromAddress,
      to: [message.to],
      subject: message.subject,
      text: message.bodyText,
      html: message.bodyHtml,
    };

    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify(payload),
    });

    if (!response.ok) {
      const errText = await response.text().catch(() => '');
      throw new Error(`Resend API error (${response.status}): ${errText.slice(0, 200)}`);
    }

    const data: any = await response.json();
    return {
      success: true,
      provider: this.name,
      messageId: data.id || 'resend-sent',
      timestamp: new Date().toISOString(),
    };
  }
}
