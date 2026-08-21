export type CalendarJobType = 'CALENDAR_CREATE' | 'CALENDAR_CANCEL' | 'CALENDAR_UPDATE';

export interface CalendarJobPayload {
  appointmentId: string;
  doctorId: string;
  type: CalendarJobType;
  externalEventId?: string;
}

export interface CalendarEventInput {
  appointmentId: string;
  doctorName: string;
  specialization: string;
  patientName: string;
  startsAt: Date;
  endsAt: Date;
  accessToken?: string;
  refreshToken?: string;
}

export interface CalendarEventResult {
  success: boolean;
  externalEventId: string;
  provider: string;
  eventUrl?: string;
}

export interface CalendarDeleteInput {
  appointmentId: string;
  externalEventId: string;
  accessToken?: string;
  refreshToken?: string;
}

export interface CalendarDeleteResult {
  success: boolean;
  provider: string;
}

export interface CalendarProvider {
  name: string;
  createEvent(input: CalendarEventInput): Promise<CalendarEventResult>;
  deleteEvent(input: CalendarDeleteInput): Promise<CalendarDeleteResult>;
}
