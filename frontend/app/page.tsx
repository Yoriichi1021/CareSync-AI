'use client';
import React from 'react';
import { AuthProvider, useAuth } from '../lib/auth-context';
import { Header } from '../components/common/Header';
import { AuthForms } from '../components/auth/AuthForms';
import { PatientDashboard } from '../components/patient/PatientDashboard';
import { DoctorPortal } from '../components/doctor/DoctorPortal';
import { AdminPortal } from '../components/admin/AdminPortal';
import { LoadingSpinner } from '../components/common/LoadingSpinner';

function MainContent() {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <LoadingSpinner message="Connecting to CareSync AI..." />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col justify-between">
        <Header />
        <main className="flex-1">
          <AuthForms />
        </main>
        <footer className="py-4 text-center text-xs text-slate-400 border-t border-slate-200">
          CareSync AI • Educational Demonstration Healthcare Platform • PostgreSQL 16 & Redis 7
        </footer>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-between">
      <Header />
      <main className="flex-1">
        {user.role === 'PATIENT' && <PatientDashboard />}
        {user.role === 'DOCTOR' && <DoctorPortal />}
        {user.role === 'ADMIN' && <AdminPortal />}
      </main>
      <footer className="py-4 text-center text-xs text-slate-400 border-t border-slate-200">
        CareSync AI • Authenticated as {user.fullName} ({user.role})
      </footer>
    </div>
  );
}

export default function Home() {
  return (
    <AuthProvider>
      <MainContent />
    </AuthProvider>
  );
}
