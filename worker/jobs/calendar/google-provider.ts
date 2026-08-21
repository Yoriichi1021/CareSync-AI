import {
  CalendarDeleteInput,
  CalendarDeleteResult,
  CalendarEventInput,
  CalendarEventResult,
  CalendarProvider,
} from './types.js';

export class GoogleCalendarProvider implements CalendarProvider {
  name = 'google';
  private clientId = process.env.GOOGLE_CLIENT_ID || '';
  private clientSecret = process.env.GOOGLE_CLIENT_SECRET || '';

  async createEvent(input: CalendarEventInput): Promise<CalendarEventResult> {
    if (!input.accessToken && !input.refreshToken) {
      throw new Error('Google Calendar access token or refresh token is required.');
    }

    const token = input.accessToken || (await this.refreshAccessToken(input.refreshToken!));

    const eventPayload = {
      summary: `CareSync Appointment — Dr. ${input.doctorName}`,
      description: `Consultation for ${input.patientName} (${input.specialization}). Reference ID: ${input.appointmentId}`,
      start: {
        dateTime: input.startsAt.toISOString(),
      },
      end: {
        dateTime: input.endsAt.toISOString(),
      },
      status: 'confirmed',
    };

    const res = await fetch('https://www.googleapis.com/calendar/v3/calendars/primary/events', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(eventPayload),
    });

    if (!res.ok) {
      const errBody = await res.text().catch(() => '');
      throw new Error(`Google Calendar API error (${res.status}): ${errBody.slice(0, 200)}`);
    }

    const data: any = await res.json();
    return {
      success: true,
      externalEventId: data.id,
      provider: this.name,
      eventUrl: data.htmlLink,
    };
  }

  async deleteEvent(input: CalendarDeleteInput): Promise<CalendarDeleteResult> {
    if (!input.accessToken && !input.refreshToken) {
      throw new Error('Google Calendar credentials required for deletion.');
    }

    const token = input.accessToken || (await this.refreshAccessToken(input.refreshToken!));

    const res = await fetch(
      `https://www.googleapis.com/calendar/v3/calendars/primary/events/${encodeURIComponent(input.externalEventId)}`,
      {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${token}`,
        },
      }
    );

    if (!res.ok && res.status !== 404 && res.status !== 410) {
      const errBody = await res.text().catch(() => '');
      throw new Error(`Google Calendar delete error (${res.status}): ${errBody.slice(0, 200)}`);
    }

    return {
      success: true,
      provider: this.name,
    };
  }

  private async refreshAccessToken(refreshToken: string): Promise<string> {
    if (!this.clientId || !this.clientSecret) {
      throw new Error('GOOGLE_CLIENT_ID or GOOGLE_CLIENT_SECRET is missing.');
    }

    const res = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: this.clientId,
        client_secret: this.clientSecret,
        refresh_token: refreshToken,
        grant_type: 'refresh_token',
      }).toString(),
    });

    if (!res.ok) {
      throw new Error('Failed to refresh Google OAuth access token.');
    }

    const data: any = await res.json();
    return data.access_token;
  }
}
