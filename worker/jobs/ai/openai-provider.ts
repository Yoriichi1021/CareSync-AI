import { AIProvider, ClinicalContextInput, ClinicalContextOutput } from './types.js';
import { CLINICAL_CONTEXT_SYSTEM_PROMPT_V1 } from './prompts/clinical-context-v1.js';
import { clinicalContextSchema } from './schema.js';

export class OpenAICompatibleProvider implements AIProvider {
  name = 'openai';
  model = process.env.OPENAI_MODEL || 'gpt-4o-mini';
  private apiKey = process.env.OPENAI_API_KEY || '';
  private baseUrl = process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1';

  async generateClinicalContext(input: ClinicalContextInput): Promise<ClinicalContextOutput> {
    if (!this.apiKey) {
      throw new Error('OPENAI_API_KEY is not configured for OpenAI provider.');
    }

    const promptPayload = {
      model: this.model,
      messages: [
        { role: 'system', content: CLINICAL_CONTEXT_SYSTEM_PROMPT_V1 },
        {
          role: 'user',
          content: JSON.stringify({
            patientName: input.patientName,
            doctorSpecialization: input.doctorSpecialization,
            reportedSymptoms: input.symptoms,
            appointmentTime: input.startsAt.toISOString(),
          }),
        },
      ],
      response_format: { type: 'json_object' },
      temperature: 0.2,
    };

    const response = await fetch(`${this.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify(promptPayload),
    });

    if (!response.ok) {
      const errBody = await response.text().catch(() => '');
      throw new Error(`OpenAI API error (${response.status}): ${errBody.slice(0, 200)}`);
    }

    const data: any = await response.json();
    const contentText = data.choices?.[0]?.message?.content;
    if (!contentText) {
      throw new Error('Empty response from OpenAI provider.');
    }

    const parsedJson = JSON.parse(contentText);
    const validated = clinicalContextSchema.parse({
      ...parsedJson,
      provider: this.name,
      model: this.model,
      generatedAt: new Date().toISOString(),
      processingStatus: 'COMPLETED',
    });

    return validated;
  }
}
