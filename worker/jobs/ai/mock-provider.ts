import { AIProvider, ClinicalContextInput, ClinicalContextOutput } from './types.js';

export class MockAIProvider implements AIProvider {
  name = 'mock';
  model = 'mock-clinical-v1';

  async generateClinicalContext(input: ClinicalContextInput): Promise<ClinicalContextOutput> {
    const rawText = input.symptoms.trim();

    // Treat input strictly as untrusted data (prompt injection defense)
    // Extract reported symptom keywords safely
    const knownSymptoms = [
      'headache', 'fever', 'cough', 'fatigue', 'pain', 'nausea', 'dizziness',
      'shortness of breath', 'chest pain', 'sore throat', 'migraine', 'rash',
      'back pain', 'vomiting', 'insomnia', 'joint pain', 'stomach ache'
    ];

    const lower = rawText.toLowerCase();
    const matched = knownSymptoms.filter((s) => lower.includes(s));
    const reportedSymptoms = matched.length > 0
      ? matched
      : [rawText.slice(0, 80) || 'General health consultation'];

    // Extract duration context
    let durationContext = 'Not specified by patient';
    const durationMatch = rawText.match(/\b(\d+\s*(?:days?|weeks?|months?|hours?)|yesterday|today|recently|since\s+\w+)\b/i);
    if (durationMatch) {
      durationContext = `Patient reports symptom duration/onset: "${durationMatch[0]}"`;
    }

    // Urgency indicators
    let urgencyIndicators: 'LOW' | 'MEDIUM' | 'HIGH' | 'UNKNOWN' = 'LOW';
    if (lower.includes('chest pain') || lower.includes('shortness of breath') || lower.includes('severe')) {
      urgencyIndicators = 'HIGH';
    } else if (lower.includes('fever') || lower.includes('migraine') || lower.includes('vomiting')) {
      urgencyIndicators = 'MEDIUM';
    }

    const suggestedQuestionsForDoctor = [
      'When did the primary symptoms first emerge, and has the intensity changed?',
      'Are there any aggravating or relieving factors, or associated secondary symptoms?',
      'Is there any relevant medical, medication, or allergy history related to this presentation?'
    ];

    if (input.doctorSpecialization) {
      suggestedQuestionsForDoctor.push(
        `Are there specific clinical considerations relevant to ${input.doctorSpecialization} consultation?`
      );
    }

    const summary = `Patient ${input.patientName} scheduled a consultation with ${input.doctorSpecialization || 'general practice'}. Reported symptoms: ${reportedSymptoms.join(', ')}. Context notes: "${rawText.slice(0, 200)}".`;

    return {
      summary,
      reportedSymptoms,
      durationContext,
      urgencyIndicators,
      suggestedQuestionsForDoctor,
      safetyNote: 'AI-generated clinical context based solely on patient-reported intake. Not a medical diagnosis or treatment recommendation. Clinician review required.',
      provider: this.name,
      model: this.model,
      generatedAt: new Date().toISOString(),
      processingStatus: 'COMPLETED',
    };
  }
}
