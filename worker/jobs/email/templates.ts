import { NotificationType } from './types.js';

export interface AppointmentEmailContext {
  patientName: string;
  doctorName: string;
  specialization: string;
  startsAt: Date;
  endsAt: Date;
  appointmentId: string;
  status: string;
}

export function buildEmailContent(
  type: NotificationType,
  context: AppointmentEmailContext
): { subject: string; bodyText: string; bodyHtml: string } {
  const formattedDate = new Date(context.startsAt).toLocaleDateString('en-US', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
  const formattedTime = new Date(context.startsAt).toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
  });

  if (type === 'APPOINTMENT_CONFIRMED') {
    const subject = `CareSync AI: Appointment Confirmed with ${context.doctorName}`;
    const bodyText = [
      `Hello ${context.patientName},`,
      '',
      `Your consultation with ${context.doctorName} (${context.specialization}) has been confirmed.`,
      '',
      `Date: ${formattedDate}`,
      `Time: ${formattedTime}`,
      `Status: ${context.status}`,
      `Appointment Reference: ${context.appointmentId}`,
      '',
      'Thank you for choosing CareSync AI.',
    ].join('\n');

    const bodyHtml = `<div style="font-family: sans-serif; max-width: 600px; margin: 0 auto; color: #1e293b;">
      <h2 style="color: #0f766e;">Appointment Confirmed</h2>
      <p>Hello <strong>${context.patientName}</strong>,</p>
      <p>Your consultation with <strong>${context.doctorName}</strong> (${context.specialization}) has been confirmed.</p>
      <div style="background-color: #f0fdfa; border: 1px solid #ccfbf1; padding: 16px; border-radius: 8px; margin: 16px 0;">
        <p style="margin: 4px 0;"><strong>Date:</strong> ${formattedDate}</p>
        <p style="margin: 4px 0;"><strong>Time:</strong> ${formattedTime}</p>
        <p style="margin: 4px 0;"><strong>Status:</strong> ${context.status}</p>
        <p style="margin: 4px 0; font-size: 12px; color: #64748b;"><strong>Reference:</strong> ${context.appointmentId}</p>
      </div>
      <p style="font-size: 12px; color: #94a3b8;">CareSync AI Healthcare Coordination Platform</p>
    </div>`;

    return { subject, bodyText, bodyHtml };
  }

  if (type === 'APPOINTMENT_CANCELLED') {
    const subject = `CareSync AI: Appointment Cancelled with ${context.doctorName}`;
    const bodyText = [
      `Hello ${context.patientName},`,
      '',
      `Your consultation with ${context.doctorName} scheduled for ${formattedDate} at ${formattedTime} has been cancelled.`,
      '',
      `Status: ${context.status}`,
      `Appointment Reference: ${context.appointmentId}`,
      '',
      'You may schedule a new consultation anytime through the CareSync AI portal.',
    ].join('\n');

    const bodyHtml = `<div style="font-family: sans-serif; max-width: 600px; margin: 0 auto; color: #1e293b;">
      <h2 style="color: #be123c;">Appointment Cancelled</h2>
      <p>Hello <strong>${context.patientName}</strong>,</p>
      <p>Your consultation with <strong>${context.doctorName}</strong> scheduled for <strong>${formattedDate} at ${formattedTime}</strong> has been cancelled.</p>
      <div style="background-color: #fff1f2; border: 1px solid #ffe4e6; padding: 16px; border-radius: 8px; margin: 16px 0;">
        <p style="margin: 4px 0;"><strong>Status:</strong> ${context.status}</p>
        <p style="margin: 4px 0; font-size: 12px; color: #64748b;"><strong>Reference:</strong> ${context.appointmentId}</p>
      </div>
      <p style="font-size: 12px; color: #94a3b8;">CareSync AI Healthcare Coordination Platform</p>
    </div>`;

    return { subject, bodyText, bodyHtml };
  }

  // APPOINTMENT_REMINDER
  const subject = `CareSync AI: Upcoming Appointment Reminder with ${context.doctorName}`;
  const bodyText = [
    `Hello ${context.patientName},`,
    '',
    `This is a reminder for your upcoming consultation with ${context.doctorName} (${context.specialization}).`,
    '',
    `Date: ${formattedDate}`,
    `Time: ${formattedTime}`,
    `Appointment Reference: ${context.appointmentId}`,
    '',
    'Please arrive a few minutes prior to your scheduled consultation time.',
  ].join('\n');

  const bodyHtml = `<div style="font-family: sans-serif; max-width: 600px; margin: 0 auto; color: #1e293b;">
    <h2 style="color: #0369a1;">Appointment Reminder</h2>
    <p>Hello <strong>${context.patientName}</strong>,</p>
    <p>This is a reminder for your upcoming consultation with <strong>${context.doctorName}</strong> (${context.specialization}).</p>
    <div style="background-color: #f0f9ff; border: 1px solid #e0f2fe; padding: 16px; border-radius: 8px; margin: 16px 0;">
      <p style="margin: 4px 0;"><strong>Date:</strong> ${formattedDate}</p>
      <p style="margin: 4px 0;"><strong>Time:</strong> ${formattedTime}</p>
      <p style="margin: 4px 0; font-size: 12px; color: #64748b;"><strong>Reference:</strong> ${context.appointmentId}</p>
    </div>
    <p style="font-size: 12px; color: #94a3b8;">CareSync AI Healthcare Coordination Platform</p>
  </div>`;

  return { subject, bodyText, bodyHtml };
}
