import { CalendarProvider } from './types.js';
import { MockCalendarProvider } from './mock-provider.js';
import { GoogleCalendarProvider } from './google-provider.js';

export function getCalendarProvider(providerName?: string): CalendarProvider {
  const provider = (providerName || process.env.CALENDAR_PROVIDER || 'mock').toLowerCase();
  if (provider === 'google') {
    return new GoogleCalendarProvider();
  }
  return new MockCalendarProvider();
}
