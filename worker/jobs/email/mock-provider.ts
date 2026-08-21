import { randomUUID } from 'node:crypto';
import { EmailMessage, EmailProvider, EmailResult } from './types.js';

export class MockEmailProvider implements EmailProvider {
  name = 'mock';

  async sendEmail(message: EmailMessage): Promise<EmailResult> {
    // Safe delivery log: does not log sensitive symptoms, passwords, or tokens
    console.log(
      `[MockEmailProvider] Delivered ${message.notificationType} to ${message.to} (Subject: "${message.subject}")`
    );

    return {
      success: true,
      provider: this.name,
      messageId: `mock-msg-${randomUUID()}`,
      timestamp: new Date().toISOString(),
    };
  }
}
