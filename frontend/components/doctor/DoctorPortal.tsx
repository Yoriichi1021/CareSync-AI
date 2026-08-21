'use client';
import React, { useState, useEffect, useCallback } from 'react';
import { useAuth } from '../../lib/auth-context';
import { apiRequest, DoctorProfile, Appointment, LeaveDay, WorkingHour } from '../../lib/api';
import { StatusBadge, AiStatusBadge } from '../common/Badge';
import { Alert } from '../common/Alert';
import { Modal } from '../common/Modal';
import { LoadingSpinner } from '../common/LoadingSpinner';
import { EmptyState } from '../common/EmptyState';

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export function DoctorPortal() {
  const { user } = useAuth();
  const [tab, setTab] = useState<'appointments' | 'schedule' | 'calendar'>('appointments');
  
  const [profile, setProfile] = useState<DoctorProfile | null>(null);
  const [leaveDays, setLeaveDays] = useState<LeaveDay[]>([]);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [calendarStatus, setCalendarStatus] = useState<{ connected: boolean; provider: string | null } | null>(null);
  const [calendarActionLoading, setCalendarActionLoading] = useState(false);
  const [loading, setLoading] = useState(true);
  const [alert, setAlert] = useState<{ type: 'info' | 'success' | 'warning' | 'error'; message: string } | null>(null);

  const [dateFilter, setDateFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [activeAppointment, setActiveAppointment] = useState<Appointment | null>(null);

  const fetchDoctorData = useCallback(async () => {
    try {
      setLoading(true);
      const [doctorData, appointmentData, calData] = await Promise.all([
        apiRequest<{ doctor: DoctorProfile; leaveDays: LeaveDay[] }>('/doctor/me'),
        apiRequest<{ appointments: Appointment[] }>('/appointments'),
        apiRequest<{ connected: boolean; provider: string | null }>('/calendar/status').catch(() => ({ connected: false, provider: null })),
      ]);
      setProfile(doctorData.doctor);
      setLeaveDays(doctorData.leaveDays || []);
      setAppointments(appointmentData.appointments || []);
      setCalendarStatus(calData);
    } catch (err: any) {
      setAlert({ type: 'error', message: err.message || 'Failed to load doctor dashboard data' });
    } finally {
      setLoading(false);
    }
  }, []);

  const handleConnectMockCalendar = async () => {
    try {
      setCalendarActionLoading(true);
      await apiRequest('/calendar/connect-mock', { method: 'POST' });
      setAlert({ type: 'success', message: 'Mock Google Calendar connected successfully for demonstrations.' });
      setCalendarStatus({ connected: true, provider: 'mock' });
    } catch (err: any) {
      setAlert({ type: 'error', message: err.message || 'Failed to connect mock calendar' });
    } finally {
      setCalendarActionLoading(false);
    }
  };

  const handleConnectGoogleCalendar = async () => {
    try {
      setCalendarActionLoading(true);
      const data = await apiRequest<{ url: string }>('/calendar/oauth/url');
      if (data.url) {
        window.location.href = data.url;
      }
    } catch (err: any) {
      setAlert({ type: 'error', message: err.message || 'Failed to initiate Google OAuth flow' });
      setCalendarActionLoading(false);
    }
  };

  const handleDisconnectCalendar = async () => {
    try {
      setCalendarActionLoading(true);
      await apiRequest('/calendar/disconnect', { method: 'POST' });
      setAlert({ type: 'info', message: 'Calendar synchronization disconnected.' });
      setCalendarStatus({ connected: false, provider: null });
    } catch (err: any) {
      setAlert({ type: 'error', message: err.message || 'Failed to disconnect calendar' });
    } finally {
      setCalendarActionLoading(false);
    }
  };

  useEffect(() => {
    fetchDoctorData();
  }, [fetchDoctorData]);

  const todayStr = new Date().toISOString().slice(0, 10);
  const todaysAppointments = appointments.filter(
    (a) => a.startsAt.startsWith(todayStr) && a.status === 'CONFIRMED'
  );
  const upcomingAppointments = appointments.filter(
    (a) => a.status === 'CONFIRMED' && new Date(a.startsAt) >= new Date()
  );

  const filteredAppointments = appointments.filter((appt) => {
    if (dateFilter && !appt.startsAt.startsWith(dateFilter)) return false;
    if (statusFilter !== 'ALL' && appt.status !== statusFilter) return false;
    return true;
  });

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      {/* Header Banner */}
      <div className="bg-gradient-to-r from-sky-800 to-sky-950 rounded-2xl p-6 sm:p-8 text-white shadow-md mb-8">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">
              Dr. {user?.fullName}
            </h1>
            <p className="text-sky-100 text-sm mt-1">
              {profile?.specialization || 'Clinical Specialist'} • {profile?.slotDurationMinutes || 30}-min consultations
            </p>
          </div>
          <div className="bg-sky-900/60 border border-sky-700/60 rounded-xl px-4 py-2 text-xs">
            <span className="text-sky-200 uppercase tracking-wider block font-semibold">Doctor Portal</span>
            <span className="text-white font-medium">{user?.email}</span>
          </div>
        </div>

        {/* Stats */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mt-6 pt-6 border-t border-sky-700/60">
          <div>
            <span className="text-xs uppercase tracking-wider text-sky-200">Today&apos;s Consults</span>
            <p className="text-2xl font-bold mt-0.5">{todaysAppointments.length}</p>
          </div>
          <div>
            <span className="text-xs uppercase tracking-wider text-sky-200">Upcoming Visits</span>
            <p className="text-2xl font-bold mt-0.5">{upcomingAppointments.length}</p>
          </div>
          <div>
            <span className="text-xs uppercase tracking-wider text-sky-200">Total Consultations</span>
            <p className="text-2xl font-bold mt-0.5">{appointments.length}</p>
          </div>
          <div>
            <span className="text-xs uppercase tracking-wider text-sky-200">Scheduled Leaves</span>
            <p className="text-2xl font-bold mt-0.5">{leaveDays.length}</p>
          </div>
        </div>
      </div>

      {alert && <Alert type={alert.type} message={alert.message} onClose={() => setAlert(null)} />}

      {/* Tabs */}
      <div className="flex border-b border-slate-200 mb-6 gap-6">
        <button
          onClick={() => setTab('appointments')}
          className={`pb-3 text-sm font-semibold transition cursor-pointer border-b-2 ${
            tab === 'appointments'
              ? 'border-sky-700 text-sky-800'
              : 'border-transparent text-slate-500 hover:text-slate-900'
          }`}
        >
          My Patient Consultations ({appointments.length})
        </button>
        <button
          onClick={() => setTab('schedule')}
          className={`pb-3 text-sm font-semibold transition cursor-pointer border-b-2 ${
            tab === 'schedule'
              ? 'border-sky-700 text-sky-800'
              : 'border-transparent text-slate-500 hover:text-slate-900'
          }`}
        >
          Working Hours & Leave Schedule
        </button>
        <button
          onClick={() => setTab('calendar')}
          className={`pb-3 text-sm font-semibold transition cursor-pointer border-b-2 flex items-center gap-1.5 ${
            tab === 'calendar'
              ? 'border-sky-700 text-sky-800'
              : 'border-transparent text-slate-500 hover:text-slate-900'
          }`}
        >
          <span>📅</span> Calendar Sync {calendarStatus?.connected ? '(Connected)' : ''}
        </button>
      </div>

      {loading ? (
        <LoadingSpinner message="Loading doctor dashboard..." />
      ) : tab === 'appointments' ? (
        <div>
          {/* Filters */}
          <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs mb-6 flex flex-col sm:flex-row gap-4 items-center justify-between">
            <div className="flex items-center gap-3 w-full sm:w-auto">
              <label className="text-xs font-semibold text-slate-600">Date Filter:</label>
              <input
                type="date"
                value={dateFilter}
                onChange={(e) => setDateFilter(e.target.value)}
                className="px-3 py-1.5 border border-slate-300 rounded-lg text-sm"
              />
              {dateFilter && (
                <button
                  onClick={() => setDateFilter('')}
                  className="text-xs text-sky-700 hover:underline cursor-pointer"
                >
                  Clear Date
                </button>
              )}
            </div>

            <div className="flex items-center gap-2 w-full sm:w-auto">
              <label className="text-xs font-semibold text-slate-600">Status:</label>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="px-3 py-1.5 border border-slate-300 rounded-lg text-sm"
              >
                <option value="ALL">All Statuses</option>
                <option value="CONFIRMED">Confirmed</option>
                <option value="COMPLETED">Completed</option>
                <option value="CANCELLED">Cancelled</option>
              </select>
            </div>
          </div>

          {/* Appointments List */}
          {filteredAppointments.length === 0 ? (
            <EmptyState
              title="No consultations found"
              description="There are no patient appointments matching your current filters."
            />
          ) : (
            <div className="space-y-4">
              {filteredAppointments.map((appt) => {
                const apptDate = new Date(appt.startsAt);
                return (
                  <div
                    key={appt.id}
                    className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs hover:border-slate-300 transition flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                  >
                    <div className="flex items-start gap-4">
                      <div className="w-12 h-12 rounded-xl bg-sky-50 border border-sky-100 text-sky-800 flex flex-col items-center justify-center font-bold">
                        <span className="text-xs uppercase">{apptDate.toLocaleDateString([], { month: 'short' })}</span>
                        <span className="text-base leading-none">{apptDate.getDate()}</span>
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <h3 className="font-bold text-slate-900 text-base">
                            Patient: {appt.patient?.fullName || 'Anonymous Patient'}
                          </h3>
                          <StatusBadge status={appt.status} />
                          <AiStatusBadge status={appt.preVisitStatus} />
                        </div>
                        <p className="text-xs text-slate-500 mt-0.5">
                          {appt.patient?.email} •{' '}
                          {apptDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} –{' '}
                          {new Date(appt.endsAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </p>
                        <p className="text-xs text-slate-600 mt-2 line-clamp-1 italic bg-slate-50 px-2 py-1 rounded border border-slate-100">
                          Intake Context: &quot;{appt.symptoms}&quot;
                        </p>
                      </div>
                    </div>

                    <button
                      onClick={() => setActiveAppointment(appt)}
                      className="px-4 py-2 border border-slate-300 hover:border-slate-400 text-slate-700 text-xs font-semibold rounded-lg transition self-end sm:self-center cursor-pointer"
                    >
                      View Intake Details
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : tab === 'schedule' ? (
        /* SCHEDULE TAB */
        <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
          {/* Working Hours */}
          <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs">
            <h2 className="text-lg font-bold text-slate-900 mb-4 flex items-center justify-between">
              <span>Configured Working Hours</span>
              <span className="text-xs font-medium text-slate-500 bg-slate-100 px-2.5 py-1 rounded-md">
                Admin Managed
              </span>
            </h2>
            <div className="divide-y divide-slate-100">
              {WEEKDAYS.map((dayName, idx) => {
                const wh = profile?.workingHours?.find((w: WorkingHour) => w.weekday === idx);
                return (
                  <div key={dayName} className="py-3 flex items-center justify-between text-sm">
                    <span className="font-medium text-slate-700">{dayName}</span>
                    {wh ? (
                      <span className="font-mono text-sky-800 bg-sky-50 px-2 py-0.5 rounded border border-sky-100 font-semibold text-xs">
                        {wh.startTime} – {wh.endTime}
                      </span>
                    ) : (
                      <span className="text-slate-400 text-xs">Off / Non-working</span>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Leave Days */}
          <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs">
            <h2 className="text-lg font-bold text-slate-900 mb-4 flex items-center justify-between">
              <span>Scheduled Leave Dates</span>
              <span className="text-xs font-medium text-slate-500 bg-slate-100 px-2.5 py-1 rounded-md">
                {leaveDays.length} Days
              </span>
            </h2>
            {leaveDays.length === 0 ? (
              <p className="text-sm text-slate-500 py-6 text-center">No leave days currently scheduled.</p>
            ) : (
              <div className="space-y-2">
                {leaveDays.map((leave) => (
                  <div
                    key={leave.leaveDate}
                    className="p-3 rounded-lg border border-amber-200 bg-amber-50/50 flex items-center justify-between text-sm"
                  >
                    <div>
                      <span className="font-semibold text-slate-800">
                        {new Date(leave.leaveDate).toLocaleDateString(undefined, {
                          dateStyle: 'medium',
                        })}
                      </span>
                      {leave.reason && (
                        <p className="text-xs text-slate-500 mt-0.5 italic">{leave.reason}</p>
                      )}
                    </div>
                    <span className="text-[10px] uppercase font-bold text-amber-800 bg-amber-100 px-2 py-0.5 rounded">
                      Leave Day
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : (
        /* CALENDAR TAB */
        <div className="max-w-2xl bg-white rounded-2xl border border-slate-200 p-6 sm:p-8 shadow-xs">
          <div className="flex items-start justify-between gap-4 mb-6">
            <div>
              <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                <span>📅</span> Google Calendar Synchronization
              </h2>
              <p className="text-xs text-slate-500 mt-1">
                Synchronize confirmed CareSync consultations to your personal or clinical calendar in real-time.
              </p>
            </div>
            {calendarStatus?.connected ? (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800 border border-emerald-200">
                <span className="w-2 h-2 rounded-full bg-emerald-600"></span> Connected ({calendarStatus.provider})
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-slate-100 text-slate-600 border border-slate-200">
                <span className="w-2 h-2 rounded-full bg-slate-400"></span> Not Connected
              </span>
            )}
          </div>

          <div className="bg-slate-50 rounded-xl p-5 border border-slate-200 space-y-4 mb-6">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">How Synchronization Works</h3>
            <ul className="text-xs text-slate-600 space-y-2 list-disc pl-4">
              <li>Appointments are synchronized <strong>asynchronously</strong> via background queue (never blocks booking).</li>
              <li>Cancelled appointments are automatically marked as cancelled or removed from your calendar.</li>
              <li><strong>Privacy Guarantee:</strong> Symptoms, diagnosis notes, and AI clinical context are <em>never</em> sent to external calendar payloads.</li>
              <li>Tokens are encrypted at rest using industry-standard authenticated encryption (AES-256-GCM).</li>
            </ul>
          </div>

          <div className="flex flex-wrap gap-4 items-center">
            {calendarStatus?.connected ? (
              <button
                onClick={handleDisconnectCalendar}
                disabled={calendarActionLoading}
                className="px-4 py-2 bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100 text-xs font-semibold rounded-lg transition cursor-pointer disabled:opacity-50"
              >
                {calendarActionLoading ? 'Disconnecting...' : 'Disconnect Calendar'}
              </button>
            ) : (
              <>
                <button
                  onClick={handleConnectMockCalendar}
                  disabled={calendarActionLoading}
                  className="px-4 py-2 bg-sky-800 hover:bg-sky-900 text-white text-xs font-semibold rounded-lg transition shadow-xs cursor-pointer disabled:opacity-50 flex items-center gap-2"
                >
                  <span>⚡</span> {calendarActionLoading ? 'Connecting...' : 'Connect Mock Calendar (Offline Demo)'}
                </button>
                <button
                  onClick={handleConnectGoogleCalendar}
                  disabled={calendarActionLoading}
                  className="px-4 py-2 bg-white hover:bg-slate-50 text-slate-800 border border-slate-300 text-xs font-semibold rounded-lg transition cursor-pointer disabled:opacity-50 flex items-center gap-2"
                >
                  <svg className="w-4 h-4" viewBox="0 0 24 24">
                    <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
                    <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
                    <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"/>
                    <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"/>
                  </svg>
                  Connect Real Google Calendar
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {/* APPOINTMENT DETAILS MODAL */}
      <Modal
        isOpen={!!activeAppointment}
        onClose={() => setActiveAppointment(null)}
        title="Patient Consultation Details"
      >
        {activeAppointment && (
          <div className="space-y-4 text-sm">
            <div className="flex justify-between pb-3 border-b border-slate-100">
              <span className="text-slate-500">Status:</span>
              <StatusBadge status={activeAppointment.status} />
            </div>
            <div className="flex justify-between pb-3 border-b border-slate-100">
              <span className="text-slate-500">Calendar Sync:</span>
              {activeAppointment.calendarEventId ? (
                <span className="text-xs font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-100">
                  Synced ({activeAppointment.calendarEventId})
                </span>
              ) : (
                <span className="text-xs text-slate-400">Not Synced</span>
              )}
            </div>
            <div className="flex justify-between pb-3 border-b border-slate-100">
              <span className="text-slate-500">Patient Name:</span>
              <span className="font-semibold text-slate-900">{activeAppointment.patient?.fullName}</span>
            </div>
            <div className="flex justify-between pb-3 border-b border-slate-100">
              <span className="text-slate-500">Patient Email:</span>
              <span className="text-slate-800">{activeAppointment.patient?.email}</span>
            </div>
            <div className="flex justify-between pb-3 border-b border-slate-100">
              <span className="text-slate-500">Scheduled Time:</span>
              <span className="font-semibold text-sky-800">
                {new Date(activeAppointment.startsAt).toLocaleString(undefined, {
                  dateStyle: 'full',
                  timeStyle: 'short',
                })}
              </span>
            </div>
            <div>
              <span className="text-slate-500 font-medium block mb-1">Patient-Submitted Symptoms:</span>
              <div className="p-3.5 bg-slate-50 rounded-lg border border-slate-200 text-slate-800 text-xs leading-relaxed whitespace-pre-wrap font-sans">
                {activeAppointment.symptoms}
              </div>
            </div>

            {/* AI CLINICAL CONTEXT SECTION */}
            <div className="pt-3 border-t border-slate-200">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-bold text-sky-900 uppercase tracking-wider flex items-center gap-1.5">
                  <span>✨</span> AI-Generated Clinical Context
                </span>
                <AiStatusBadge status={activeAppointment.preVisitStatus} />
              </div>

              {activeAppointment.preVisitStatus === 'SUCCEEDED' && activeAppointment.preVisitSummary ? (
                <div className="space-y-3 bg-sky-50/60 rounded-xl p-4 border border-sky-100 text-xs">
                  <div>
                    <span className="font-bold text-slate-700 block mb-1">Intake Summary:</span>
                    <p className="text-slate-800 leading-relaxed bg-white/80 p-2.5 rounded-lg border border-sky-100">
                      {activeAppointment.preVisitSummary.summary}
                    </p>
                  </div>

                  {activeAppointment.preVisitSummary.reportedSymptoms && (
                    <div>
                      <span className="font-bold text-slate-700 block mb-1">Reported Symptoms:</span>
                      <div className="flex flex-wrap gap-1.5">
                        {activeAppointment.preVisitSummary.reportedSymptoms.map((s, idx) => (
                          <span
                            key={idx}
                            className="bg-white text-sky-800 border border-sky-200 px-2 py-0.5 rounded-md font-medium text-[11px]"
                          >
                            {s}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  {activeAppointment.preVisitSummary.durationContext && (
                    <div>
                      <span className="font-bold text-slate-700">Duration Context: </span>
                      <span className="text-slate-800">{activeAppointment.preVisitSummary.durationContext}</span>
                    </div>
                  )}

                  {activeAppointment.preVisitSummary.urgencyIndicators && (
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-slate-700">Urgency Assessment:</span>
                      <span
                        className={`px-2 py-0.5 rounded font-semibold text-[10px] uppercase ${
                          activeAppointment.preVisitSummary.urgencyIndicators === 'HIGH'
                            ? 'bg-rose-100 text-rose-800 border border-rose-200'
                            : activeAppointment.preVisitSummary.urgencyIndicators === 'MEDIUM'
                            ? 'bg-amber-100 text-amber-800 border border-amber-200'
                            : 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                        }`}
                      >
                        {activeAppointment.preVisitSummary.urgencyIndicators} Priority Context
                      </span>
                    </div>
                  )}

                  {activeAppointment.preVisitSummary.suggestedQuestionsForDoctor && (
                    <div>
                      <span className="font-bold text-slate-700 block mb-1">
                        Suggested Clinician Review Questions:
                      </span>
                      <ul className="list-disc pl-4 space-y-1 text-slate-800">
                        {activeAppointment.preVisitSummary.suggestedQuestionsForDoctor.map((q, idx) => (
                          <li key={idx}>{q}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {/* SAFETY DISCLAIMER */}
                  <div className="bg-amber-50/80 border border-amber-200 rounded-lg p-2.5 text-[11px] text-amber-900 leading-tight flex items-start gap-2">
                    <span>⚠️</span>
                    <span>
                      <strong>Clinical Notice:</strong> AI-generated information is provided solely for clinician intake review and does not constitute a medical diagnosis or treatment recommendation.
                    </span>
                  </div>

                  <div className="text-[10px] text-slate-400 flex items-center justify-between pt-1 border-t border-sky-100/80">
                    <span>Provider: {activeAppointment.preVisitSummary.provider || 'mock'} ({activeAppointment.preVisitSummary.model || 'v1'})</span>
                    {activeAppointment.preVisitSummary.generatedAt && (
                      <span>Generated: {new Date(activeAppointment.preVisitSummary.generatedAt).toLocaleTimeString()}</span>
                    )}
                  </div>
                </div>
              ) : activeAppointment.preVisitStatus === 'PENDING' ? (
                <div className="p-3.5 bg-amber-50/60 border border-amber-200 rounded-xl text-xs text-amber-800 flex items-center gap-2">
                  <span className="animate-spin text-sm">⏳</span>
                  <span>AI clinical context is currently processing in the background queue...</span>
                </div>
              ) : (
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-500">
                  AI clinical context summary is not available for this appointment.
                </div>
              )}
            </div>

            <div className="text-[11px] text-slate-400">
              Appointment ID: {activeAppointment.id}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
