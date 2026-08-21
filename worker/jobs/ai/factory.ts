import { AIProvider } from './types.js';
import { MockAIProvider } from './mock-provider.js';
import { OpenAICompatibleProvider } from './openai-provider.js';

export function getAIProvider(providerName?: string): AIProvider {
  const provider = (providerName || process.env.AI_PROVIDER || 'mock').toLowerCase();
  if (provider === 'openai') {
    return new OpenAICompatibleProvider();
  }
  return new MockAIProvider();
}
