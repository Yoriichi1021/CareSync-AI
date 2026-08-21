# Asynchronous AI Clinical-Context Pipeline

## Overview

CareSync AI implements an asynchronous, queue-backed AI clinical-context preparation pipeline.
The AI component assists the attending clinician by structuring, summarizing, and contextualizing patient-reported intake information prior to a consultation.

Patient Symptom Intake
        ↓
Appointment Creation (PostgreSQL Transaction)
        ↓ (Immediate HTTP 201 response)
BullMQ AI Job Enqueued ('ai-clinical-context')
        ↓
Redis 7 Queue
        ↓
BullMQ AI Worker
        ↓
AI Provider Abstraction (MockAIProvider [Offline] / OpenAICompatibleProvider)
        ↓
Zod Schema Validation (clinicalContextSchema)
        ↓
PostgreSQL Persistence (Appointment.preVisitSummary & JobLog)
        ↓
Doctor Consultation Review (DoctorPortal with Clinical Disclaimer)

## Architectural Decoupling

- Non-blocking Booking: AI processing is strictly decoupled from the appointment confirmation transaction.
- Independent Reliability: If the AI provider, queue, or worker is delayed, failing, or offline, the appointment remains CONFIRMED in PostgreSQL. AI failure will never cancel or roll back an appointment.

## Components & Modules

### 1. Provider Abstraction
- MockAIProvider (Default / Offline): Generates deterministic, structured clinical context completely offline without external keys.
- OpenAICompatibleProvider (Optional): Activated when AI_PROVIDER=openai and OPENAI_API_KEY is configured.

### 2. Prompt Design & Versioning
- System prompt is versioned (V1).
- Strict medical boundary: AI does not diagnose, prescribe, or make autonomous clinical decisions.

### 3. Prompt Injection Defense
- Patient symptoms are treated strictly as untrusted user data.
- Prompt injection attempts are parsed as symptom text without executing commands.

### 4. Structured Output Validation
- Validated via Zod: summary, reportedSymptoms, durationContext, urgencyIndicators, suggestedQuestionsForDoctor, safetyNote, provider, model, generatedAt.

### 5. BullMQ Queue Lifecycle & Idempotency
- Queue: ai-clinical-context
- Job ID: ai-appointment-<appointmentId>
- Payload: { appointmentId }
- Retry Policy: 3 attempts with exponential backoff.

### 6. Clinical Safety Boundary
- Clinical Notice: AI-generated information is provided solely for clinician intake review and does not constitute a medical diagnosis or treatment recommendation.