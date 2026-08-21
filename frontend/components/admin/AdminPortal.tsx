'use client';
import React, { useState, useEffect, useCallback } from 'react';
import { apiRequest, DoctorProfile, Appointment, LeaveDay, WorkingHour } from '../../lib/api';
import { StatusBadge } from '../common/Badge';
import { Alert } from '../common/Alert';
import { Modal } from '../common/Modal';
import { LoadingSpinner } from '../common/LoadingSpinner';
import { EmptyState } from '../common/EmptyState';

const WEEKDAYS = [
  { day: 1, name: 'Monday' },
  { day: 2, name: 'Tuesday' },
  { day: 3, name: 'Wednesday' },
  { day: 4, name: 'Thursday' },
  { day: 5, name: 'Friday' },
  { day: 6, name: 'Saturday' },
  { day: 0, name: 'Sunday' },
];

export function AdminPortal() {
  const [tab, setTab] = useState<'doctors' | 'create' | 'appointments'>('doctors');
  
  const [doctors, setDoctors] = useState<DoctorProfile[]>([]);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [loading, setLoading] = useState(true);
  const [alert, setAlert] = useState<{ type: 'info' | 'success' | 'warning' | 'error'; message: string } | null>(null);

  // Search
  const [searchFilter, setSearchFilter] = useState('');

  // Create Doctor Form state
  const [createForm, setCreateForm] = useState({
    fullName: '',
    email: '',
    password: '',
    specialization: '',
    bio: '',
    slotDurationMinutes: 30,
  });
  const [creating, setCreating] = useState(false);

  // Edit Doctor Modal state
  const [editDoctor, setEditDoctor] = useState<DoctorProfile | null>(null);
  const [editForm, setEditForm] = useState({
    fullName: '',
    specialization: '',
    bio: '',
    slotDurationMinutes: 30,
  });
  const [updating, setUpdating] = useState(false);

  // Working Hours Modal state
  const [hoursDoctor, setHoursDoctor] = useState<DoctorProfile | null>(null);
  const [scheduleState, setScheduleState] = useState<{ [weekday: number]: { enabled: boolean; startTime: string; endTime: string } }>({});
  const [savingHours, setSavingHours] = useState(false);

  // Leave Days Modal state
  const [leaveDoctor, setLeaveDoctor] = useState<DoctorProfile | null>(null);
  const [doctorLeaves, setDoctorLeaves] = useState<LeaveDay[]>([]);
  const [newLeaveDate, setNewLeaveDate] = useState('');
  const [newLeaveReason, setNewLeaveReason] = useState('');
  const [savingLeaves, setSavingLeaves] = useState(false);

  const fetchAdminData = useCallback(async () => {
    try {
      setLoading(true);
      const [doctorsData, appointmentsData] = await Promise.all([
        apiRequest<{ doctors: DoctorProfile[] }>('/admin/doctors'),
        apiRequest<{ appointments: Appointment[] }>('/appointments'),
      ]);
      setDoctors(doctorsData.doctors || []);
      setAppointments(appointmentsData.appointments || []);
    } catch (err: any) {
      setAlert({ type: 'error', message: err.message || 'Failed to load admin data' });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAdminData();
  }, [fetchAdminData]);

  // Create Doctor submit
  const handleCreateDoctor = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    try {
      await apiRequest('/admin/doctors', {
        method: 'POST',
        body: JSON.stringify({
          fullName: createForm.fullName.trim(),
          email: createForm.email.trim(),
          password: createForm.password,
          specialization: createForm.specialization.trim(),
          bio: createForm.bio.trim() || undefined,
          slotDurationMinutes: Number(createForm.slotDurationMinutes),
        }),
      });

      setAlert({ type: 'success', message: `Doctor ${createForm.fullName} created successfully!` });
      setCreateForm({
        fullName: '',
        email: '',
        password: '',
        specialization: '',
        bio: '',
        slotDurationMinutes: 30,
      });
      setTab('doctors');
      await fetchAdminData();
    } catch (err: any) {
      setAlert({ type: 'error', message: err.message || 'Failed to create doctor' });
    } finally {
      setCreating(false);
    }
  };

  // Open Edit Doctor modal
  const openEditModal = (doctor: DoctorProfile) => {
    setEditDoctor(doctor);
    setEditForm({
      fullName: doctor.fullName,
      specialization: doctor.specialization,
      bio: doctor.bio || '',
      slotDurationMinutes: doctor.slotDurationMinutes,
    });
  };

  const handleUpdateDoctor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editDoctor) return;
    setUpdating(true);
    try {
      await apiRequest(`/admin/doctors/${editDoctor.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          fullName: editForm.fullName.trim(),
          specialization: editForm.specialization.trim(),
          bio: editForm.bio.trim() || null,
          slotDurationMinutes: Number(editForm.slotDurationMinutes),
        }),
      });
      setAlert({ type: 'success', message: 'Doctor profile updated.' });
      setEditDoctor(null);
      await fetchAdminData();
    } catch (err: any) {
      setAlert({ type: 'error', message: err.message || 'Failed to update doctor' });
    } finally {
      setUpdating(false);
    }
  };

  // Open Working Hours modal
  const openHoursModal = (doctor: DoctorProfile) => {
    setHoursDoctor(doctor);
    const initial: { [weekday: number]: { enabled: boolean; startTime: string; endTime: string } } = {};
    for (const w of WEEKDAYS) {
      const existing = doctor.workingHours?.find((wh: WorkingHour) => wh.weekday === w.day);
      initial[w.day] = {
        enabled: !!existing,
        startTime: existing?.startTime || '09:00',
        endTime: existing?.endTime || '17:00',
      };
    }
    setScheduleState(initial);
  };

  const handleSaveWorkingHours = async () => {
    if (!hoursDoctor) return;
    setSavingHours(true);
    try {
      const workingHours: { weekday: number; startTime: string; endTime: string }[] = [];
      for (const w of WEEKDAYS) {
        const row = scheduleState[w.day];
        if (row && row.enabled) {
          if (row.startTime >= row.endTime) {
            throw new Error(`Start time must precede end time on ${w.name}.`);
          }
          workingHours.push({
            weekday: w.day,
            startTime: row.startTime,
            endTime: row.endTime,
          });
        }
      }

      if (workingHours.length === 0) {
        throw new Error('At least one working weekday must be enabled.');
      }

      await apiRequest(`/admin/doctors/${hoursDoctor.id}/working-hours`, {
        method: 'PUT',
        body: JSON.stringify({ workingHours }),
      });

      setAlert({ type: 'success', message: `Working hours updated for ${hoursDoctor.fullName}.` });
      setHoursDoctor(null);
      await fetchAdminData();
    } catch (err: any) {
      setAlert({ type: 'error', message: err.message || 'Failed to save working hours' });
    } finally {
      setSavingHours(false);
    }
  };

  // Open Leave Days modal
  const openLeaveModal = async (doctor: DoctorProfile) => {
    setLeaveDoctor(doctor);
    try {
      const fullDoc = await apiRequest<{ doctor: DoctorProfile }>(`/admin/doctors/${doctor.id}`);
      setDoctorLeaves(fullDoc.doctor.leaveDays || []);
    } catch {
      setDoctorLeaves([]);
    }
  };

  const handleAddLeaveDay = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!leaveDoctor || !newLeaveDate) return;
    setSavingLeaves(true);
    try {
      const updated = [
        ...doctorLeaves.filter((l) => l.leaveDate !== newLeaveDate),
        { leaveDate: newLeaveDate, reason: newLeaveReason.trim() || undefined },
      ];

      await apiRequest(`/admin/doctors/${leaveDoctor.id}/leave-days`, {
        method: 'PUT',
        body: JSON.stringify({ leaveDays: updated }),
      });

      setDoctorLeaves(updated);
      setNewLeaveDate('');
      setNewLeaveReason('');
      setAlert({ type: 'success', message: 'Leave day added successfully.' });
      await fetchAdminData();
    } catch (err: any) {
      setAlert({ type: 'error', message: err.message || 'Failed to update leave schedule' });
    } finally {
      setSavingLeaves(false);
    }
  };

  const handleRemoveLeaveDay = async (dateStr: string) => {
    if (!leaveDoctor) return;
    setSavingLeaves(true);
    try {
      const updated = doctorLeaves.filter((l) => l.leaveDate !== dateStr);
      await apiRequest(`/admin/doctors/${leaveDoctor.id}/leave-days`, {
        method: 'PUT',
        body: JSON.stringify({ leaveDays: updated }),
      });
      setDoctorLeaves(updated);
      setAlert({ type: 'success', message: 'Leave day removed.' });
      await fetchAdminData();
    } catch (err: any) {
      setAlert({ type: 'error', message: err.message || 'Failed to remove leave day' });
    } finally {
      setSavingLeaves(false);
    }
  };

  const filteredDoctors = doctors.filter(
    (d) =>
      d.fullName.toLowerCase().includes(searchFilter.toLowerCase()) ||
      d.specialization.toLowerCase().includes(searchFilter.toLowerCase())
  );

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      {/* Admin Banner */}
      <div className="bg-gradient-to-r from-purple-900 to-slate-900 rounded-2xl p-6 sm:p-8 text-white shadow-md mb-8">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">CareSync Administration</h1>
            <p className="text-purple-200 text-sm mt-1">
              Provider management, working hours configuration, leave schedules, and system audit logs.
            </p>
          </div>
          <button
            onClick={() => setTab('create')}
            className="self-start sm:self-auto bg-white text-purple-950 hover:bg-purple-50 font-semibold px-5 py-2.5 rounded-xl shadow-xs transition text-sm cursor-pointer"
          >
            + Create New Doctor
          </button>
        </div>

        {/* Stats */}
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 mt-6 pt-6 border-t border-purple-700/60">
          <div>
            <span className="text-xs uppercase tracking-wider text-purple-200">Registered Providers</span>
            <p className="text-2xl font-bold mt-0.5">{doctors.length}</p>
          </div>
          <div>
            <span className="text-xs uppercase tracking-wider text-purple-200">Total System Appointments</span>
            <p className="text-2xl font-bold mt-0.5">{appointments.length}</p>
          </div>
          <div className="col-span-2 sm:col-span-1">
            <span className="text-xs uppercase tracking-wider text-purple-200">Active Slots Policy</span>
            <p className="text-sm font-medium mt-1">PostgreSQL Unique Invariant</p>
          </div>
        </div>
      </div>

      {alert && <Alert type={alert.type} message={alert.message} onClose={() => setAlert(null)} />}

      {/* Tabs */}
      <div className="flex border-b border-slate-200 mb-6 gap-6">
        <button
          onClick={() => setTab('doctors')}
          className={`pb-3 text-sm font-semibold transition cursor-pointer border-b-2 ${
            tab === 'doctors'
              ? 'border-purple-800 text-purple-900'
              : 'border-transparent text-slate-500 hover:text-slate-900'
          }`}
        >
          Doctor Directory ({doctors.length})
        </button>
        <button
          onClick={() => setTab('create')}
          className={`pb-3 text-sm font-semibold transition cursor-pointer border-b-2 ${
            tab === 'create'
              ? 'border-purple-800 text-purple-900'
              : 'border-transparent text-slate-500 hover:text-slate-900'
          }`}
        >
          Create Doctor Profile
        </button>
        <button
          onClick={() => setTab('appointments')}
          className={`pb-3 text-sm font-semibold transition cursor-pointer border-b-2 ${
            tab === 'appointments'
              ? 'border-purple-800 text-purple-900'
              : 'border-transparent text-slate-500 hover:text-slate-900'
          }`}
        >
          All System Bookings ({appointments.length})
        </button>
      </div>

      {loading ? (
        <LoadingSpinner message="Loading administration portal..." />
      ) : tab === 'doctors' ? (
        <div>
          {/* Search Filter */}
          <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs mb-6">
            <input
              type="text"
              value={searchFilter}
              onChange={(e) => setSearchFilter(e.target.value)}
              placeholder="Search doctors by name or specialization..."
              className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm focus:outline-hidden focus:ring-2 focus:ring-purple-600"
            />
          </div>

          {/* Doctors Table/Cards */}
          {filteredDoctors.length === 0 ? (
            <EmptyState
              title="No doctor profiles found"
              description="Create a doctor profile to enable slot booking in the system."
              actionText="Create Doctor"
              onAction={() => setTab('create')}
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {filteredDoctors.map((doc) => (
                <div
                  key={doc.id}
                  className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs flex flex-col justify-between"
                >
                  <div>
                    <div className="flex items-start justify-between">
                      <div>
                        <h3 className="font-bold text-base text-slate-900">{doc.fullName}</h3>
                        <span className="inline-block mt-0.5 text-xs font-semibold text-purple-800 bg-purple-50 px-2 py-0.5 rounded-md border border-purple-100">
                          {doc.specialization}
                        </span>
                      </div>
                      <span className="text-xs text-slate-500 font-medium bg-slate-100 px-2.5 py-1 rounded">
                        {doc.slotDurationMinutes} min duration
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 mt-3 line-clamp-2">
                      {doc.bio || 'General clinical practice.'}
                    </p>
                  </div>

                  <div className="mt-5 pt-4 border-t border-slate-100 flex flex-wrap gap-2">
                    <button
                      onClick={() => openEditModal(doc)}
                      className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-semibold transition cursor-pointer"
                    >
                      Edit Profile
                    </button>
                    <button
                      onClick={() => openHoursModal(doc)}
                      className="px-3 py-1.5 bg-purple-50 hover:bg-purple-100 text-purple-800 border border-purple-200 rounded-lg text-xs font-semibold transition cursor-pointer"
                    >
                      Working Hours
                    </button>
                    <button
                      onClick={() => openLeaveModal(doc)}
                      className="px-3 py-1.5 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 rounded-lg text-xs font-semibold transition cursor-pointer"
                    >
                      Leave Days
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : tab === 'create' ? (
        /* CREATE DOCTOR FORM */
        <div className="max-w-xl mx-auto bg-white p-6 sm:p-8 rounded-2xl border border-slate-200 shadow-sm">
          <h2 className="text-xl font-bold text-slate-900 mb-1">Create New Doctor Profile</h2>
          <p className="text-xs text-slate-500 mb-6">
            Creates a DOCTOR user account and establishes profile defaults.
          </p>

          <form onSubmit={handleCreateDoctor} className="space-y-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                Full Name
              </label>
              <input
                type="text"
                required
                value={createForm.fullName}
                onChange={(e) => setCreateForm({ ...createForm, fullName: e.target.value })}
                placeholder="Dr. Sarah Jenkins"
                className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm focus:outline-hidden focus:ring-2 focus:ring-purple-600"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                Doctor Email
              </label>
              <input
                type="email"
                required
                value={createForm.email}
                onChange={(e) => setCreateForm({ ...createForm, email: e.target.value })}
                placeholder="s.jenkins@caresync.test"
                className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm focus:outline-hidden focus:ring-2 focus:ring-purple-600"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                Temporary Password (12+ characters)
              </label>
              <input
                type="password"
                required
                minLength={12}
                value={createForm.password}
                onChange={(e) => setCreateForm({ ...createForm, password: e.target.value })}
                placeholder="••••••••••••"
                className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm focus:outline-hidden focus:ring-2 focus:ring-purple-600"
              />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                  Specialization
                </label>
                <input
                  type="text"
                  required
                  value={createForm.specialization}
                  onChange={(e) => setCreateForm({ ...createForm, specialization: e.target.value })}
                  placeholder="Cardiology, General, etc."
                  className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm focus:outline-hidden focus:ring-2 focus:ring-purple-600"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                  Slot Duration
                </label>
                <select
                  value={createForm.slotDurationMinutes}
                  onChange={(e) => setCreateForm({ ...createForm, slotDurationMinutes: Number(e.target.value) })}
                  className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm focus:outline-hidden focus:ring-2 focus:ring-purple-600"
                >
                  <option value={15}>15 minutes</option>
                  <option value={30}>30 minutes</option>
                  <option value={60}>60 minutes</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                Bio / Qualifications
              </label>
              <textarea
                rows={3}
                value={createForm.bio}
                onChange={(e) => setCreateForm({ ...createForm, bio: e.target.value })}
                placeholder="Medical background, board certifications..."
                className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm focus:outline-hidden focus:ring-2 focus:ring-purple-600"
              />
            </div>

            <button
              type="submit"
              disabled={creating}
              className="w-full py-3 bg-purple-800 hover:bg-purple-900 disabled:opacity-50 text-white rounded-lg text-sm font-bold shadow-xs transition cursor-pointer"
            >
              {creating ? 'Creating Profile...' : 'Save & Register Doctor'}
            </button>
          </form>
        </div>
      ) : (
        /* SYSTEM APPOINTMENTS */
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200">
            <h3 className="font-bold text-slate-900">All System Bookings</h3>
          </div>
          {appointments.length === 0 ? (
            <p className="p-8 text-center text-sm text-slate-500">No appointments found in database.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {appointments.map((appt) => (
                <div key={appt.id} className="p-4 sm:px-6 flex items-center justify-between text-sm">
                  <div>
                    <span className="font-semibold text-slate-900">{appt.doctor?.fullName}</span>
                    <span className="text-slate-500 text-xs ml-2">with {appt.patient?.fullName} ({appt.patient?.email})</span>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {new Date(appt.startsAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}
                    </p>
                  </div>
                  <StatusBadge status={appt.status} />
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* EDIT DOCTOR MODAL */}
      <Modal
        isOpen={!!editDoctor}
        onClose={() => setEditDoctor(null)}
        title={`Edit Doctor: ${editDoctor?.fullName}`}
      >
        <form onSubmit={handleUpdateDoctor} className="space-y-4">
          <div>
            <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
              Full Name
            </label>
            <input
              type="text"
              required
              value={editForm.fullName}
              onChange={(e) => setEditForm({ ...editForm, fullName: e.target.value })}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
              Specialization
            </label>
            <input
              type="text"
              required
              value={editForm.specialization}
              onChange={(e) => setEditForm({ ...editForm, specialization: e.target.value })}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
              Slot Duration
            </label>
            <select
              value={editForm.slotDurationMinutes}
              onChange={(e) => setEditForm({ ...editForm, slotDurationMinutes: Number(e.target.value) })}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
            >
              <option value={15}>15 minutes</option>
              <option value={30}>30 minutes</option>
              <option value={60}>60 minutes</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
              Bio
            </label>
            <textarea
              rows={3}
              value={editForm.bio}
              onChange={(e) => setEditForm({ ...editForm, bio: e.target.value })}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setEditDoctor(null)}
              className="px-4 py-2 border border-slate-300 rounded-lg text-xs font-semibold"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={updating}
              className="px-4 py-2 bg-purple-800 hover:bg-purple-900 text-white rounded-lg text-xs font-semibold"
            >
              {updating ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </form>
      </Modal>

      {/* WORKING HOURS MODAL */}
      <Modal
        isOpen={!!hoursDoctor}
        onClose={() => setHoursDoctor(null)}
        title={`Manage Working Hours: ${hoursDoctor?.fullName}`}
        footer={
          <>
            <button
              onClick={() => setHoursDoctor(null)}
              className="px-4 py-2 border border-slate-300 rounded-lg text-xs font-semibold cursor-pointer"
            >
              Cancel
            </button>
            <button
              disabled={savingHours}
              onClick={handleSaveWorkingHours}
              className="px-4 py-2 bg-purple-800 hover:bg-purple-900 text-white rounded-lg text-xs font-semibold cursor-pointer"
            >
              {savingHours ? 'Saving...' : 'Apply Working Hours'}
            </button>
          </>
        }
      >
        <p className="text-xs text-slate-500 mb-4">
          Configure enabled days and daily operational hours. Slots will be generated within these boundaries.
        </p>
        <div className="space-y-3">
          {WEEKDAYS.map((w) => {
            const current = scheduleState[w.day] || { enabled: false, startTime: '09:00', endTime: '17:00' };
            return (
              <div
                key={w.day}
                className={`p-3 rounded-lg border flex items-center justify-between text-sm ${
                  current.enabled ? 'border-purple-200 bg-purple-50/40' : 'border-slate-200 bg-slate-50'
                }`}
              >
                <div className="flex items-center gap-3">
                  <input
                    type="checkbox"
                    id={`weekday-${w.day}`}
                    checked={current.enabled}
                    onChange={(e) =>
                      setScheduleState({
                        ...scheduleState,
                        [w.day]: { ...current, enabled: e.target.checked },
                      })
                    }
                    className="w-4 h-4 text-purple-600 rounded"
                  />
                  <label htmlFor={`weekday-${w.day}`} className="font-semibold text-slate-800 w-24">
                    {w.name}
                  </label>
                </div>

                {current.enabled ? (
                  <div className="flex items-center gap-2">
                    <input
                      type="time"
                      value={current.startTime}
                      onChange={(e) =>
                        setScheduleState({
                          ...scheduleState,
                          [w.day]: { ...current, startTime: e.target.value },
                        })
                      }
                      className="px-2 py-1 border border-slate-300 rounded text-xs"
                    />
                    <span className="text-slate-400 text-xs">to</span>
                    <input
                      type="time"
                      value={current.endTime}
                      onChange={(e) =>
                        setScheduleState({
                          ...scheduleState,
                          [w.day]: { ...current, endTime: e.target.value },
                        })
                      }
                      className="px-2 py-1 border border-slate-300 rounded text-xs"
                    />
                  </div>
                ) : (
                  <span className="text-xs text-slate-400 italic">Day Off</span>
                )}
              </div>
            );
          })}
        </div>
      </Modal>

      {/* LEAVE DAYS MODAL */}
      <Modal
        isOpen={!!leaveDoctor}
        onClose={() => setLeaveDoctor(null)}
        title={`Manage Leave Days: ${leaveDoctor?.fullName}`}
      >
        <div className="space-y-6">
          {/* Add leave day form */}
          <form onSubmit={handleAddLeaveDay} className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-3">
            <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wider">Add Leave Date</h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-slate-500 mb-1">Leave Date (YYYY-MM-DD)</label>
                <input
                  type="date"
                  required
                  min={new Date().toISOString().slice(0, 10)}
                  value={newLeaveDate}
                  onChange={(e) => setNewLeaveDate(e.target.value)}
                  className="w-full px-3 py-1.5 border border-slate-300 rounded-lg text-xs"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">Reason (Optional)</label>
                <input
                  type="text"
                  placeholder="e.g. Conference, Medical Leave"
                  value={newLeaveReason}
                  onChange={(e) => setNewLeaveReason(e.target.value)}
                  className="w-full px-3 py-1.5 border border-slate-300 rounded-lg text-xs"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={savingLeaves || !newLeaveDate}
              className="w-full py-2 bg-purple-800 hover:bg-purple-900 disabled:opacity-50 text-white rounded-lg text-xs font-semibold cursor-pointer"
            >
              {savingLeaves ? 'Saving...' : '+ Add Leave Date'}
            </button>
          </form>

          {/* Current Leaves List */}
          <div>
            <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">
              Scheduled Leave Dates ({doctorLeaves.length})
            </h4>
            {doctorLeaves.length === 0 ? (
              <p className="text-xs text-slate-500 italic py-2">No leave days currently scheduled.</p>
            ) : (
              <div className="space-y-2 max-h-48 overflow-y-auto">
                {doctorLeaves.map((l) => (
                  <div
                    key={l.leaveDate}
                    className="p-2.5 bg-amber-50/60 border border-amber-200 rounded-lg flex items-center justify-between text-xs"
                  >
                    <div>
                      <span className="font-semibold text-slate-800">
                        {new Date(l.leaveDate).toLocaleDateString(undefined, { dateStyle: 'medium' })}
                      </span>
                      {l.reason && <span className="text-slate-500 ml-2 italic">({l.reason})</span>}
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRemoveLeaveDay(l.leaveDate)}
                      className="text-rose-600 hover:text-rose-800 font-bold px-2 py-0.5 rounded hover:bg-rose-50 cursor-pointer"
                    >
                      Remove
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </Modal>
    </div>
  );
}
