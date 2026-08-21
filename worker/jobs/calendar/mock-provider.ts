import {
  CalendarDeleteInput,
  CalendarDeleteResult,
  CalendarEventInput,
  CalendarEventResult,
  CalendarProvider,
} from './types.js';

export class MockCalendarProvider implements CalendarProvider {
  name = 'mock';

  async createEvent(input: CalendarEventInput): Promise<CalendarEventResult> {
    const externalEventId = `mock-cal-event-${input.appointmentId}`;
    console.log(
      `[MockCalendarProvider] Created event "${externalEventId}" for Dr. ${input.doctorName} (${input.startsAt.toISOString()} - ${input.endsAt.toISOString()})`
    );

    return {
      success: true,
      externalEventId,
      provider: this.name,
      eventUrl: `https://mock-calendar.local/events/${externalEventId}`,
    };
  }

  async deleteEvent(input: CalendarDeleteInput): Promise<CalendarDeleteResult> {
    console.log(`[MockCalendarProvider] Deleted event "${input.externalEventId}" for appointment ${input.appointmentId}`);
    return {
      success: true,
      provider: this.name,
    };
  }
}
