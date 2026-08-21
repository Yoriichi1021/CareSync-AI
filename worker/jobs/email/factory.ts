import { EmailProvider } from './types.js';
import { MockEmailProvider } from './mock-provider.js';
import { ResendEmailProvider } from './resend-provider.js';

export function getEmailProvider(providerName?: string): EmailProvider {
  const provider = (providerName || process.env.EMAIL_PROVIDER || 'mock').toLowerCase();
  if (provider === 'resend') {
    return new ResendEmailProvider();
  }
  return new MockEmailProvider();
}
