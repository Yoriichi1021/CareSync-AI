'use client';
import React from 'react';
import { useAuth } from '../../lib/auth-context';
import { RoleBadge } from './Badge';

export function Header({ activeTab, onSelectTab }: { activeTab?: string; onSelectTab?: (tab: string) => void }) {
  const { user, logout } = useAuth();

  return (
    <header className="bg-white border-b border-slate-200 sticky top-0 z-40 shadow-xs">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-16">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-teal-700 flex items-center justify-center text-white font-bold text-lg shadow-xs">
              +
            </div>
            <div>
              <span className="text-lg font-bold tracking-tight text-slate-900">CareSync <span className="text-teal-700">AI</span></span>
              <span className="hidden sm:inline-block ml-2 text-xs text-slate-500 font-medium border-l border-slate-200 pl-2">Care Coordination</span>
            </div>
          </div>

          {user && (
            <div className="flex items-center gap-4">
              <div className="hidden md:flex flex-col text-right">
                <span className="text-sm font-semibold text-slate-800">{user.fullName}</span>
                <span className="text-xs text-slate-500">{user.email}</span>
              </div>
              <RoleBadge role={user.role} />
              <button
                onClick={() => logout()}
                className="text-xs sm:text-sm font-medium text-slate-600 hover:text-slate-900 border border-slate-200 hover:border-slate-300 px-3 py-1.5 rounded-lg transition cursor-pointer"
              >
                Sign Out
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
