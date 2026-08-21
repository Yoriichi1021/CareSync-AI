const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';

export interface ApiUser {
  id: string;
  fullName: string;
  email: string;
  role: 'ADMIN' | 'DOCTOR' | 'PATIENT';
}

export interface WorkingHour {
  id?: string;
  weekday: number;
  startTime: string;
  endTime: string;
}

export interface LeaveDay {
  id?: string;
  leaveDate: string;
  reason?: string | null;
}

export interface DoctorProfile {
  id: string;
  fullName: string;
  specialization: string;
  bio?: string | null;
  slotDurationMinutes: number;
  workingHours?: WorkingHour[];
  leaveDays?: LeaveDay[];
}

export interface AppointmentSlot {
  startsAt: string;
  endsAt: string;
  available: boolean;
}

export interface PreVisitSummary {
  summary: string;
  reportedSymptoms: string[];
  durationContext?: string;
  urgencyIndicators?: 'LOW' | 'MEDIUM' | 'HIGH' | 'UNKNOWN';
  suggestedQuestionsForDoctor?: string[];
  safetyNote?: string;
  provider?: string;
  model?: string;
  generatedAt?: string;
}

export interface CalendarStatus {
  connected: boolean;
  provider: 'mock' | 'google' | null;
  updatedAt?: string | null;
}

export interface Appointment {
  id: string;
  doctorId: string;
  patientId: string;
  startsAt: string;
  endsAt: string;
  status: 'CONFIRMED' | 'COMPLETED' | 'CANCELLED' | 'LEAVE_CANCELLED';
  symptoms: string;
  preVisitStatus?: 'NOT_REQUESTED' | 'PENDING' | 'SUCCEEDED' | 'FAILED';
  preVisitSummary?: PreVisitSummary | null;
  calendarEventId?: string | null;
  calendarEvent?: {
    status: string;
    provider: string;
  } | null;
  doctor?: {
    id: string;
    fullName: string;
    specialization: string;
  };
  patient?: {
    id: string;
    fullName: string;
    email: string;
  };
}

export class ApiError extends Error {
  code: string;
  status: number;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

export async function apiRequest<T = any>(path: string, options: RequestInit = {}): Promise<T> {
  const url = `${API_BASE}/api${path}`;
  const response = await fetch(url, {
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
    ...options,
  });

  if (response.status === 204) {
    return null as T;
  }

  let data: any;
  try {
    data = await response.json();
  } catch {
    data = null;
  }

  if (!response.ok) {
    const message = data?.error?.message || response.statusText || 'An unexpected error occurred';
    const code = data?.error?.code || 'UNKNOWN_ERROR';
    throw new ApiError(response.status, code, message);
  }

  return data as T;
}
