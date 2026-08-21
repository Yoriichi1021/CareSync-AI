export type NotificationType =
  | 'APPOINTMENT_CONFIRMED'
  | 'APPOINTMENT_CANCELLED'
  | 'APPOINTMENT_REMINDER';

export interface NotificationJobPayload {
  appointmentId: string;
  type: NotificationType;
}

export interface EmailMessage {
  to: string;
  recipientName: string;
  subject: string;
  bodyText: string;
  bodyHtml?: string;
  notificationType: NotificationType;
  appointmentId: string;
}

export interface EmailResult {
  success: boolean;
  provider: string;
  messageId?: string;
  error?: string;
  timestamp: string;
}

export interface EmailProvider {
  name: string;
  sendEmail(message: EmailMessage): Promise<EmailResult>;
}
