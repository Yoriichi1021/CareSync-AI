'use client';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useAuth } from '../../lib/auth-context';
import { apiRequest, DoctorProfile, Appointment, AppointmentSlot } from '../../lib/api';
import { StatusBadge, AiStatusBadge } from '../common/Badge';
import { Alert } from '../common/Alert';
import { Modal } from '../common/Modal';
import { LoadingSpinner } from '../common/LoadingSpinner';
import { EmptyState } from '../common/EmptyState';

export function PatientDashboard() {
  const { user } = useAuth();
  const [tab, setTab] = useState<'book' | 'appointments'>('book');
  
  const [doctors, setDoctors] = useState<DoctorProfile[]>([]);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [loading, setLoading] = useState(true);
  const [alert, setAlert] = useState<{ type: 'info' | 'success' | 'warning' | 'error'; message: string } | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [specializationFilter, setSpecializationFilter] = useState('');

  const [selectedDoctor, setSelectedDoctor] = useState<DoctorProfile | null>(null);
  const [bookingDate, setBookingDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    return d.toISOString().slice(0, 10);
  });
  const [slots, setSlots] = useState<AppointmentSlot[]>([]);
  const [slotsLoading, setSlotsLoading] = useState(false);

  const [heldSlot, setHeldSlot] = useState<{ startsAt: string; expiresAt: number } | null>(null);
  const [secondsRemaining, setSecondsRemaining] = useState<number>(0);
  const [symptoms, setSymptoms] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [confirmedAppointment, setConfirmedAppointment] = useState<Appointment | null>(null);

  const [activeAppointment, setActiveAppointment] = useState<Appointment | null>(null);
  const [cancelTargetId, setCancelTargetId] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState(false);

  const timerRef = useRef<NodeJS.Timeout | null>(null);

  const fetchDoctors = useCallback(async () => {
    try {
      const queryParams = new URLSearchParams();
      if (searchQuery.trim()) queryParams.set('q', searchQuery.trim());
      if (specializationFilter.trim()) queryParams.set('specialization', specializationFilter.trim());
      const query = queryParams.toString() ? `?${queryParams.toString()}` : '';
      const data = await apiRequest<{ doctors: DoctorProfile[] }>(`/doctors${query}`);
      setDoctors(data.doctors || []);
    } catch (err: any) {
      setAlert({ type: 'error', message: err.message || 'Failed to load doctors' });
    }
  }, [searchQuery, specializationFilter]);

  const fetchAppointments = useCallback(async () => {
    try {
      const data = await apiRequest<{ appointments: Appointment[] }>('/appointments');
      setAppointments(data.appointments || []);
    } catch (err: any) {
      setAlert({ type: 'error', message: err.message || 'Failed to load appointments' });
    }
  }, []);

  const loadInitialData = useCallback(async () => {
    setLoading(true);
    await Promise.all([fetchDoctors(), fetchAppointments()]);
    setLoading(false);
  }, [fetchDoctors, fetchAppointments]);

  useEffect(() => {
    loadInitialData();
  }, [loadInitialData]);

  const loadSlots = useCallback(async () => {
    if (!selectedDoctor || !bookingDate) return;
    setSlotsLoading(true);
    setHeldSlot(null);
    setSecondsRemaining(0);
    try {
      const data = await apiRequest<{ slots: AppointmentSlot[] }>(
        `/doctors/${selectedDoctor.id}/slots?date=${bookingDate}`
      );
      setSlots(data.slots || []);
    } catch (err: any) {
      setAlert({ type: 'error', message: err.message || 'Unable to load slots for selected date' });
      setSlots([]);
    } finally {
      setSlotsLoading(false);
    }
  }, [selectedDoctor, bookingDate]);

  useEffect(() => {
    if (selectedDoctor && bookingDate) {
      loadSlots();
    }
  }, [selectedDoctor, bookingDate, loadSlots]);

  useEffect(() => {
    if (!heldSlot) {
      if (timerRef.current) clearInterval(timerRef.current);
      setSecondsRemaining(0);
      return;
    }

    const updateTimer = () => {
      const diff = Math.max(0, Math.floor((heldSlot.expiresAt - Date.now()) / 1000));
      setSecondsRemaining(diff);
      if (diff <= 0) {
        if (timerRef.current) clearInterval(timerRef.current);
        setHeldSlot(null);
        setAlert({ type: 'warning', message: 'Your slot hold has expired. Please select a slot again.' });
        loadSlots();
      }
    };

    updateTimer();
    timerRef.current = setInterval(updateTimer, 1000);

    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [heldSlot, loadSlots]);

  const handleHoldSlot = async (slot: AppointmentSlot) => {
    if (!selectedDoctor || !slot.available) return;
    try {
      const result = await apiRequest<{ holdExpiresInSeconds: number; startsAt: string }>(
        '/appointments/hold',
        {
          method: 'POST',
          body: JSON.stringify({ doctorId: selectedDoctor.id, startsAt: slot.startsAt }),
        }
      );
      const expiry = Date.now() + (result.holdExpiresInSeconds || 300) * 1000;
      setHeldSlot({ startsAt: slot.startsAt, expiresAt: expiry });
      setAlert({ type: 'success', message: 'Slot reserved for 5 minutes. Please describe your symptoms and confirm.' });
    } catch (err: any) {
      setAlert({ type: 'error', message: err.message || 'This slot is no longer available.' });
      loadSlots();
    }
  };

  const handleConfirmBooking = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDoctor || !heldSlot || !symptoms.trim()) return;

    setSubmitting(true);
    try {
      const idempotencyKey = crypto.randomUUID();
      const data = await apiRequest<{ appointment: Appointment }>('/appointments', {
        method: 'POST',
        body: JSON.stringify({
          doctorId: selectedDoctor.id,
          startsAt: heldSlot.startsAt,
          symptoms: symptoms.trim(),
          idempotencyKey,
        }),
      });

      setConfirmedAppointment(data.appointment);
      setHeldSlot(null);
      setSymptoms('');
      setAlert({ type: 'success', message: 'Appointment confirmed successfully!' });
      await fetchAppointments();
      await loadSlots();
    } catch (err: any) {
      setAlert({ type: 'error', message: err.message || 'Unable to confirm appointment.' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancelAppointment = async () => {
    if (!cancelTargetId) return;
    setCancelling(true);
    try {
      await apiRequest(`/appointments/${cancelTargetId}/cancel`, { method: 'POST' });
      setAlert({ type: 'success', message: 'Appointment cancelled successfully.' });
      setCancelTargetId(null);
      setActiveAppointment(null);
      await fetchAppointments();
      if (selectedDoctor) await loadSlots();
    } catch (err: any) {
      setAlert({ type: 'error', message: err.message || 'Unable to cancel appointment.' });
    } finally {
      setCancelling(false);
    }
  };

  const upcomingAppointments = appointments.filter(
    (a) => a.status === 'CONFIRMED' && new Date(a.startsAt) >= new Date()
  );

  const formatTimeRemaining = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      {/* Welcome Banner */}
      <div className="bg-gradient-to-r from-teal-800 to-teal-900 rounded-2xl p-6 sm:p-8 text-white shadow-md mb-8">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">
              Welcome back, {user?.fullName}
            </h1>
            <p className="text-teal-100 text-sm mt-1">
              CareSync AI Patient Portal — Book consultations and coordinate your care.
            </p>
          </div>
          <button
            onClick={() => {
              setTab('book');
              setSelectedDoctor(null);
              setConfirmedAppointment(null);
            }}
            className="self-start sm:self-auto bg-white text-teal-900 hover:bg-teal-50 font-semibold px-5 py-2.5 rounded-xl shadow-xs transition text-sm cursor-pointer"
          >
            + Book Appointment
          </button>
        </div>

        {/* Quick Stats Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 mt-6 pt-6 border-t border-teal-700/60">
          <div>
            <span className="text-xs uppercase tracking-wider text-teal-200">Total Bookings</span>
            <p className="text-2xl font-bold mt-0.5">{appointments.length}</p>
          </div>
          <div>
            <span className="text-xs uppercase tracking-wider text-teal-200">Upcoming Visits</span>
            <p className="text-2xl font-bold mt-0.5">{upcomingAppointments.length}</p>
          </div>
          <div className="col-span-2 sm:col-span-1">
            <span className="text-xs uppercase tracking-wider text-teal-200">Next Scheduled</span>
            <p className="text-sm font-medium mt-1 truncate">
              {upcomingAppointments[0]
                ? new Date(upcomingAppointments[0].startsAt).toLocaleDateString(undefined, {
                    month: 'short',
                    day: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit',
                  })
                : 'No upcoming visits'}
            </p>
          </div>
        </div>
      </div>

      {alert && <Alert type={alert.type} message={alert.message} onClose={() => setAlert(null)} />}

      {/* Tabs */}
      <div className="flex border-b border-slate-200 mb-6 gap-6">
        <button
          onClick={() => setTab('book')}
          className={`pb-3 text-sm font-semibold transition cursor-pointer border-b-2 ${
            tab === 'book'
              ? 'border-teal-700 text-teal-800'
              : 'border-transparent text-slate-500 hover:text-slate-900'
          }`}
        >
          Find & Book Doctor
        </button>
        <button
          onClick={() => setTab('appointments')}
          className={`pb-3 text-sm font-semibold transition cursor-pointer border-b-2 relative ${
            tab === 'appointments'
              ? 'border-teal-700 text-teal-800'
              : 'border-transparent text-slate-500 hover:text-slate-900'
          }`}
        >
          My Appointments ({appointments.length})
        </button>
      </div>

      {/* TAB 1: BOOKING FLOW */}
      {tab === 'book' && (
        <div>
          {confirmedAppointment ? (
            <div className="bg-white p-8 rounded-2xl border border-emerald-200 shadow-sm text-center max-w-lg mx-auto">
              <div className="w-12 h-12 bg-emerald-100 text-emerald-800 rounded-full flex items-center justify-center mx-auto text-xl font-bold mb-4">
                ✓
              </div>
              <h2 className="text-xl font-bold text-slate-900">Appointment Confirmed!</h2>
              <p className="text-sm text-slate-500 mt-1">
                Your appointment has been secured in the system.
              </p>

              <div className="bg-slate-50 p-4 rounded-xl text-left my-6 text-sm space-y-2 border border-slate-200">
                <div className="flex justify-between">
                  <span className="text-slate-500">Doctor:</span>
                  <span className="font-semibold text-slate-800">
                    {confirmedAppointment.doctor?.fullName || selectedDoctor?.fullName}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Specialization:</span>
                  <span className="text-slate-800">
                    {confirmedAppointment.doctor?.specialization || selectedDoctor?.specialization}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Date & Time:</span>
                  <span className="font-semibold text-teal-800">
                    {new Date(confirmedAppointment.startsAt).toLocaleString(undefined, {
                      dateStyle: 'medium',
                      timeStyle: 'short',
                    })}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Status:</span>
                  <StatusBadge status={confirmedAppointment.status} />
                </div>
                <div className="pt-2 border-t border-slate-200">
                  <span className="text-xs text-slate-500 block mb-1">Symptoms Summary:</span>
                  <p className="text-slate-700 italic text-xs bg-white p-2 rounded border border-slate-200">
                    {confirmedAppointment.symptoms}
                  </p>
                </div>
              </div>

              <div className="flex gap-3 justify-center">
                <button
                  onClick={() => {
                    setConfirmedAppointment(null);
                    setSelectedDoctor(null);
                    setTab('appointments');
                  }}
                  className="px-5 py-2.5 bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold rounded-xl transition cursor-pointer"
                >
                  View My Appointments
                </button>
                <button
                  onClick={() => {
                    setConfirmedAppointment(null);
                    setSelectedDoctor(null);
                  }}
                  className="px-5 py-2.5 border border-slate-300 hover:border-slate-400 text-slate-700 text-sm font-semibold rounded-xl transition cursor-pointer"
                >
                  Book Another Visit
                </button>
              </div>
            </div>
          ) : !selectedDoctor ? (
            <div>
              {/* Filter controls */}
              <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs mb-6 flex flex-col sm:flex-row gap-3">
                <div className="flex-1">
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Search Doctor</label>
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search by doctor name..."
                    className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm focus:outline-hidden focus:ring-2 focus:ring-teal-600"
                  />
                </div>
                <div className="w-full sm:w-64">
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Specialization</label>
                  <input
                    type="text"
                    value={specializationFilter}
                    onChange={(e) => setSpecializationFilter(e.target.value)}
                    placeholder="e.g. Cardiology, General"
                    className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm focus:outline-hidden focus:ring-2 focus:ring-teal-600"
                  />
                </div>
                <div className="flex items-end gap-2">
                  <button
                    onClick={fetchDoctors}
                    className="px-4 py-2 bg-teal-700 hover:bg-teal-800 text-white rounded-lg text-sm font-medium transition cursor-pointer"
                  >
                    Filter
                  </button>
                  {(searchQuery || specializationFilter) && (
                    <button
                      onClick={() => {
                        setSearchQuery('');
                        setSpecializationFilter('');
                      }}
                      className="px-3 py-2 border border-slate-300 hover:border-slate-400 text-slate-600 rounded-lg text-sm transition cursor-pointer"
                    >
                      Clear
                    </button>
                  )}
                </div>
              </div>

              {/* Doctor Directory Grid */}
              {loading ? (
                <LoadingSpinner message="Loading verified doctors..." />
              ) : doctors.length === 0 ? (
                <EmptyState
                  title="No doctors found"
                  description="Try clearing your filters to view all available medical specialists."
                  actionText="Reset Filters"
                  onAction={() => {
                    setSearchQuery('');
                    setSpecializationFilter('');
                  }}
                />
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                  {doctors.map((doc) => (
                    <div
                      key={doc.id}
                      className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs hover:shadow-md transition flex flex-col justify-between"
                    >
                      <div>
                        <div className="flex items-start justify-between">
                          <div>
                            <h3 className="font-bold text-base text-slate-900">{doc.fullName}</h3>
                            <span className="inline-block mt-0.5 text-xs font-semibold text-teal-800 bg-teal-50 px-2 py-0.5 rounded-md border border-teal-100">
                              {doc.specialization}
                            </span>
                          </div>
                          <span className="text-xs text-slate-500 font-medium bg-slate-100 px-2 py-1 rounded">
                            {doc.slotDurationMinutes} min slot
                          </span>
                        </div>
                        <p className="text-sm text-slate-600 mt-3 line-clamp-3">
                          {doc.bio || 'General practice care and health consultations.'}
                        </p>
                      </div>

                      <button
                        onClick={() => setSelectedDoctor(doc)}
                        className="mt-5 w-full py-2.5 bg-teal-700 hover:bg-teal-800 text-white font-medium text-sm rounded-lg transition cursor-pointer"
                      >
                        Select & View Slots →
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            /* Selected Doctor Slot Selection & Booking */
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 sm:p-8">
              <div className="flex items-center justify-between pb-6 border-b border-slate-200">
                <div>
                  <button
                    onClick={() => {
                      setSelectedDoctor(null);
                      setHeldSlot(null);
                    }}
                    className="text-xs font-medium text-teal-700 hover:underline mb-1 inline-flex items-center cursor-pointer"
                  >
                    ← Back to Doctor Directory
                  </button>
                  <h2 className="text-2xl font-bold text-slate-900">{selectedDoctor.fullName}</h2>
                  <p className="text-sm text-slate-500">{selectedDoctor.specialization} • {selectedDoctor.slotDurationMinutes}-minute consultations</p>
                </div>
              </div>

              {/* Date selection & slot list */}
              <div className="mt-6">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
                  <div className="flex items-center gap-3">
                    <label className="text-sm font-semibold text-slate-700">Select Date:</label>
                    <input
                      type="date"
                      min={new Date().toISOString().slice(0, 10)}
                      value={bookingDate}
                      onChange={(e) => setBookingDate(e.target.value)}
                      className="px-3.5 py-2 border border-slate-300 rounded-lg text-sm text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-teal-600 font-medium"
                    />
                  </div>
                  <span className="text-xs text-slate-500">
                    Slots generated deterministically from doctor working hours.
                  </span>
                </div>

                {/* Slots Grid */}
                {slotsLoading ? (
                  <LoadingSpinner message="Calculating available slots..." />
                ) : slots.length === 0 ? (
                  <EmptyState
                    title="No slots available"
                    description="The doctor has no available booking slots on this date (may be a non-working day or leave day). Please select another date."
                  />
                ) : (
                  <div>
                    <h3 className="text-sm font-semibold text-slate-800 mb-2">Available Consultation Slots:</h3>
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2.5">
                      {slots.map((slot) => {
                        const isHeld = heldSlot?.startsAt === slot.startsAt;
                        const timeStr = new Date(slot.startsAt).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        });
                        return (
                          <button
                            key={slot.startsAt}
                            disabled={!slot.available || isHeld}
                            onClick={() => handleHoldSlot(slot)}
                            className={`p-3 rounded-lg text-center text-sm font-medium border transition cursor-pointer ${
                              isHeld
                                ? 'bg-amber-100 border-amber-300 text-amber-900 font-bold'
                                : slot.available
                                ? 'bg-white border-teal-200 text-teal-900 hover:bg-teal-50 hover:border-teal-400'
                                : 'bg-slate-100 border-slate-200 text-slate-400 cursor-not-allowed'
                            }`}
                          >
                            <div>{timeStr}</div>
                            <span className="text-[10px] block mt-0.5">
                              {isHeld ? 'Held by you' : slot.available ? 'Available' : 'Occupied'}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              {/* REDIS HOLD & SYMPTOM INTAKE FORM */}
              {heldSlot && (
                <div className="mt-8 pt-8 border-t border-slate-200">
                  {/* Countdown Banner */}
                  <div
                    className={`p-4 rounded-xl border flex items-center justify-between mb-6 ${
                      secondsRemaining < 60
                        ? 'bg-rose-50 border-rose-200 text-rose-900 animate-pulse'
                        : 'bg-amber-50 border-amber-200 text-amber-900'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <span className="text-xl">⏱</span>
                      <div>
                        <span className="font-bold text-sm">
                          Slot reserved for {formatTimeRemaining(secondsRemaining)}
                        </span>
                        <p className="text-xs opacity-80 mt-0.5">
                          Hold is locked atomically in Redis. Submit symptoms to confirm.
                        </p>
                      </div>
                    </div>
                    <span className="font-mono text-lg font-bold">
                      {formatTimeRemaining(secondsRemaining)}
                    </span>
                  </div>

                  <form onSubmit={handleConfirmBooking} className="space-y-4">
                    <div>
                      <div className="flex justify-between items-center mb-1.5">
                        <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider">
                          Symptom Intake & Consultation Context
                        </label>
                        <span className="text-xs text-slate-400 font-mono">
                          {symptoms.length} / 4000 characters
                        </span>
                      </div>
                      <textarea
                        required
                        rows={4}
                        maxLength={4000}
                        value={symptoms}
                        onChange={(e) => setSymptoms(e.target.value)}
                        placeholder="Please describe your symptoms, reason for consultation, duration, and any relevant health history..."
                        className="w-full p-3.5 rounded-xl border border-slate-300 text-slate-900 text-sm focus:outline-hidden focus:ring-2 focus:ring-teal-600"
                      />
                      <p className="text-xs text-slate-500 mt-1.5">
                        Your symptoms will be available to the assigned healthcare professional for appointment context.
                      </p>
                    </div>

                    <div className="flex items-center justify-end gap-3 pt-2">
                      <button
                        type="button"
                        onClick={() => {
                          setHeldSlot(null);
                          loadSlots();
                        }}
                        className="px-4 py-2.5 border border-slate-300 text-slate-600 hover:text-slate-900 rounded-lg text-sm font-medium transition cursor-pointer"
                      >
                        Release Hold
                      </button>
                      <button
                        type="submit"
                        disabled={submitting || !symptoms.trim() || secondsRemaining <= 0}
                        className="px-6 py-2.5 bg-teal-700 hover:bg-teal-800 disabled:opacity-50 text-white rounded-lg text-sm font-bold shadow-xs transition cursor-pointer"
                      >
                        {submitting ? 'Confirming Appointment...' : 'Confirm Appointment'}
                      </button>
                    </div>
                  </form>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: PATIENT APPOINTMENTS LIST */}
      {tab === 'appointments' && (
        <div>
          {loading ? (
            <LoadingSpinner message="Loading your appointments..." />
          ) : appointments.length === 0 ? (
            <EmptyState
              title="No appointments scheduled"
              description="You have not booked any medical consultations yet."
              actionText="Find a Doctor to Book"
              onAction={() => setTab('book')}
            />
          ) : (
            <div className="space-y-4">
              {appointments.map((appt) => {
                const apptDate = new Date(appt.startsAt);
                const isPast = apptDate < new Date();
                return (
                  <div
                    key={appt.id}
                    className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs hover:border-slate-300 transition flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                  >
                    <div className="flex items-start gap-4">
                      <div className="w-12 h-12 rounded-xl bg-teal-50 border border-teal-100 text-teal-800 flex flex-col items-center justify-center font-bold">
                        <span className="text-xs uppercase">{apptDate.toLocaleDateString([], { month: 'short' })}</span>
                        <span className="text-base leading-none">{apptDate.getDate()}</span>
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <h3 className="font-bold text-slate-900 text-base">
                            {appt.doctor?.fullName || 'Assigned Doctor'}
                          </h3>
                          <StatusBadge status={appt.status} />
                          <AiStatusBadge status={appt.preVisitStatus} />
                        </div>
                        <p className="text-xs text-slate-500 mt-0.5">
                          {appt.doctor?.specialization} •{' '}
                          {apptDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} –{' '}
                          {new Date(appt.endsAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </p>
                        <p className="text-xs text-slate-600 mt-2 line-clamp-1 italic">
                          Symptoms: &quot;{appt.symptoms}&quot;
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 self-end sm:self-center">
                      <button
                        onClick={() => setActiveAppointment(appt)}
                        className="px-3.5 py-1.5 border border-slate-300 hover:border-slate-400 text-slate-700 text-xs font-semibold rounded-lg transition cursor-pointer"
                      >
                        View Details
                      </button>
                      {appt.status === 'CONFIRMED' && !isPast && (
                        <button
                          onClick={() => setCancelTargetId(appt.id)}
                          className="px-3.5 py-1.5 border border-rose-200 text-rose-700 hover:bg-rose-50 text-xs font-semibold rounded-lg transition cursor-pointer"
                        >
                          Cancel
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* APPOINTMENT DETAILS MODAL */}
      <Modal
        isOpen={!!activeAppointment}
        onClose={() => setActiveAppointment(null)}
        title="Appointment Consultation Details"
        footer={
          activeAppointment?.status === 'CONFIRMED' ? (
            <button
              onClick={() => {
                setCancelTargetId(activeAppointment.id);
                setActiveAppointment(null);
              }}
              className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-xs font-semibold cursor-pointer"
            >
              Cancel This Appointment
            </button>
          ) : undefined
        }
      >
        {activeAppointment && (
          <div className="space-y-4 text-sm">
            <div className="flex justify-between pb-3 border-b border-slate-100">
              <span className="text-slate-500">Status:</span>
              <StatusBadge status={activeAppointment.status} />
            </div>
            <div className="flex justify-between items-center pb-3 border-b border-slate-100">
              <span className="text-slate-500">Intake AI Preparation:</span>
              <AiStatusBadge status={activeAppointment.preVisitStatus} />
            </div>
            <div className="flex justify-between pb-3 border-b border-slate-100">
              <span className="text-slate-500">Doctor:</span>
              <span className="font-semibold text-slate-900">{activeAppointment.doctor?.fullName}</span>
            </div>
            <div className="flex justify-between pb-3 border-b border-slate-100">
              <span className="text-slate-500">Specialization:</span>
              <span className="text-slate-800">{activeAppointment.doctor?.specialization}</span>
            </div>
            <div className="flex justify-between pb-3 border-b border-slate-100">
              <span className="text-slate-500">Consultation Time:</span>
              <span className="font-semibold text-teal-800">
                {new Date(activeAppointment.startsAt).toLocaleString(undefined, {
                  dateStyle: 'full',
                  timeStyle: 'short',
                })}
              </span>
            </div>
            <div>
              <span className="text-slate-500 font-medium block mb-1">Submitted Symptoms:</span>
              <div className="p-3 bg-slate-50 rounded-lg border border-slate-200 text-slate-800 text-xs leading-relaxed whitespace-pre-wrap">
                {activeAppointment.symptoms}
              </div>
            </div>
            <div className="text-[11px] text-slate-400">
              Appointment ID: {activeAppointment.id}
            </div>
          </div>
        )}
      </Modal>

      {/* CANCELLATION CONFIRMATION DIALOG */}
      <Modal
        isOpen={!!cancelTargetId}
        onClose={() => setCancelTargetId(null)}
        title="Confirm Appointment Cancellation"
        footer={
          <>
            <button
              onClick={() => setCancelTargetId(null)}
              className="px-4 py-2 border border-slate-300 text-slate-700 text-xs font-semibold rounded-lg cursor-pointer"
            >
              Keep Appointment
            </button>
            <button
              disabled={cancelling}
              onClick={handleCancelAppointment}
              className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold rounded-lg transition disabled:opacity-50 cursor-pointer"
            >
              {cancelling ? 'Cancelling...' : 'Yes, Cancel Appointment'}
            </button>
          </>
        }
      >
        <p className="text-sm text-slate-600">
          Are you sure you want to cancel this appointment? The reserved slot will be released immediately and made available for other patients to book.
        </p>
      </Modal>
    </div>
  );
}
