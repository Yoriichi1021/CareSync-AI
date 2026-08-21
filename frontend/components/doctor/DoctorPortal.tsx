'use client';
import React, { useState, useEffect, useCallback } from 'react';
import { useAuth } from '../../lib/auth-context';
import { apiRequest, DoctorProfile, Appointment, LeaveDay, WorkingHour } from '../../lib/api';
import { StatusBadge } from '../common/Badge';
import { Alert } from '../common/Alert';
import { Modal } from '../common/Modal';
import { LoadingSpinner } from '../common/LoadingSpinner';
import { EmptyState } from '../common/EmptyState';

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export function DoctorPortal() {
  const { user } = useAuth();
  const [tab, setTab] = useState<'appointments' | 'schedule'>('appointments');
  
  const [profile, setProfile] = useState<DoctorProfile | null>(null);
  const [leaveDays, setLeaveDays] = useState<LeaveDay[]>([]);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [loading, setLoading] = useState(true);
  const [alert, setAlert] = useState<{ type: 'info' | 'success' | 'warning' | 'error'; message: string } | null>(null);

  const [dateFilter, setDateFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [activeAppointment, setActiveAppointment] = useState<Appointment | null>(null);

  const fetchDoctorData = useCallback(async () => {
    try {
      setLoading(true);
      const [doctorData, appointmentData] = await Promise.all([
        apiRequest<{ doctor: DoctorProfile; leaveDays: LeaveDay[] }>('/doctor/me'),
        apiRequest<{ appointments: Appointment[] }>('/appointments'),
      ]);
      setProfile(doctorData.doctor);
      setLeaveDays(doctorData.leaveDays || []);
      setAppointments(appointmentData.appointments || []);
    } catch (err: any) {
      setAlert({ type: 'error', message: err.message || 'Failed to load doctor dashboard data' });
    } finally {
      setLoading(false);
    }
  }, []);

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
      ) : (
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
            <div className="text-[11px] text-slate-400">
              Appointment ID: {activeAppointment.id}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
