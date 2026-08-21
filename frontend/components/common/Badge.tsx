import React from 'react';

export function StatusBadge({ status }: { status: string }) {
  let color = 'bg-gray-100 text-gray-800 border-gray-200';
  if (status === 'CONFIRMED') color = 'bg-teal-50 text-teal-800 border-teal-200';
  if (status === 'COMPLETED') color = 'bg-blue-50 text-blue-800 border-blue-200';
  if (status === 'CANCELLED') color = 'bg-rose-50 text-rose-800 border-rose-200';
  if (status === 'LEAVE_CANCELLED') color = 'bg-amber-50 text-amber-800 border-amber-200';

  return (
    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border ${color}`}>
      {status}
    </span>
  );
}

export function AiStatusBadge({ status }: { status?: string }) {
  if (status === 'SUCCEEDED') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200">
        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
        AI Ready
      </span>
    );
  }
  if (status === 'PENDING') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold bg-amber-50 text-amber-800 border border-amber-200 animate-pulse">
        <span className="w-1.5 h-1.5 rounded-full bg-amber-500"></span>
        AI Processing...
      </span>
    );
  }
  if (status === 'FAILED') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold bg-slate-100 text-slate-600 border border-slate-200">
        AI Unavailable
      </span>
    );
  }
  return null;
}

export function RoleBadge({ role }: { role: string }) {
  let color = 'bg-gray-100 text-gray-700 border-gray-300';
  if (role === 'ADMIN') color = 'bg-purple-100 text-purple-800 border-purple-300';
  if (role === 'DOCTOR') color = 'bg-sky-100 text-sky-800 border-sky-300';
  if (role === 'PATIENT') color = 'bg-emerald-100 text-emerald-800 border-emerald-300';

  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold uppercase tracking-wide border ${color}`}>
      {role}
    </span>
  );
}
