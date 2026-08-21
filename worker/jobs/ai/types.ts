export interface ClinicalContextInput {
  appointmentId: string;
  patientName: string;
  symptoms: string;
  doctorSpecialization: string;
  startsAt: Date;
}

export interface ClinicalContextOutput {
  summary: string;
  reportedSymptoms: string[];
  durationContext: string;
  urgencyIndicators: 'LOW' | 'MEDIUM' | 'HIGH' | 'UNKNOWN';
  suggestedQuestionsForDoctor: string[];
  safetyNote: string;
  provider: string;
  model: string;
  generatedAt: string;
  processingStatus: 'COMPLETED' | 'FAILED';
}

export interface AIProvider {
  name: string;
  model: string;
  generateClinicalContext(input: ClinicalContextInput): Promise<ClinicalContextOutput>;
}
