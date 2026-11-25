import React, { useState, useEffect, useRef, useMemo } from 'react';
import { useInstitute } from '../../Context/InstituteContext';
import {
  Search,
  Bell,
  UserPlus,
  Settings,
  Download,
  ChevronDown,
  X,
  LogOut,
  ShieldCheck,
  GraduationCap
} from 'lucide-react';
import { useAuth, accountLabel } from '../../Context/AuthContext';
import { ThemeToggle } from '../ui/ThemeToggle';
import { useLang } from '../../i18n/LangContext';
import { downloadFromServer } from '../utils/api';
import { canManageInstitute } from '../../Context/Access';
import { NoticeBell } from './NoticeBell';
import type { TabId } from '../../Context/Access';

export type { TabId };

interface NavbarProps {
  activeTab: TabId;
  onNavigate: (tab: TabId) => void;
  onOpenAdmission: () => void;
  onAddTeacher: () => void; // principal only
  onSelectStudent: (studentId: string) => void;
}

const TAB_META: Record<TabId, { title: string; subtitle: string }> = {
  dashboard: { title: 'Dashboard', subtitle: 'Live overview of your institute' },
  students: { title: 'Admissions & Students', subtitle: 'Enroll, search and manage students' },
  attendance: { title: 'Attendance', subtitle: 'Each teacher marks the own subject; the principal sees the history' },
  fees: { title: 'Fees & Invoicing', subtitle: 'Fees received from parents, receipts and dues' },
  exams: { title: 'Exams & Results', subtitle: 'Tests, marks, ranks and report cards' },
  batches: { title: 'Batches & Timetable', subtitle: 'Batches, faculty and weekly schedule' },
  notifications: { title: 'Parent Broadcasts', subtitle: 'WhatsApp / SMS alerts and logs' },
  team: { title: 'Team & Access', subtitle: 'Teacher and student accounts, and your password' },
  settings: { title: 'Institute Profile', subtitle: 'Profile, backup and data tools' },
  enquiries: { title: 'Enquiries', subtitle: 'Admission leads and follow-ups' },
  notices: { title: 'Notice Board', subtitle: 'Announcements for students and batches' },
  material: { title: 'Study Material', subtitle: 'Notes, links and homework by batch' },
  leave: { title: 'Apply for Leave', subtitle: 'Ask the principal for leave' },
  reports: { title: 'Reports', subtitle: 'Fees, attendance, results and admissions' },
  expenses: { title: 'Expenses & Profit', subtitle: 'What the coaching spends and what is left' },
  library: { title: 'Library', subtitle: 'Books to read online' },
  rules: { title: 'Rules & Regulations', subtitle: 'The rules of the coaching for the teachers' }
};

export const Navbar: React.FC<NavbarProps> = ({
  activeTab,
  onNavigate,
  onOpenAdmission,
  onAddTeacher,
  onSelectStudent
}) => {
  const { profile, students, batches, saveState } = useInstitute();
  const { user, signOut, isAdmin } = useAuth();
  const canManage = canManageInstitute(user?.role);

  // Search state
  const [query, setQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  // on a phone the search is a small icon in the row of the other icons; pressed, the search box opens in a row of its own
  const [mobileSearch, setMobileSearch] = useState(false);
  // the free room of the bar for the search (measured, so it is right on any screen): too small for a box = only the icon
  const wrapRef = useRef<HTMLDivElement>(null);
  const [roomPx, setRoomPx] = useState(1000); // (before it is measured: enough room)
  const compact = roomPx < 110; // less than this is too small to type in: the pill shows only the magnifier, and pressed it opens the box in a row below
  const snug = roomPx < 200; // a small box: the short hint and the small padding
  useEffect(() => {
    const el = wrapRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(entries => setRoomPx(entries[0].contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  useEffect(() => {
    if (mobileSearch) inputRef.current?.focus();
  }, [mobileSearch]);
  const [activeIndex, setActiveIndex] = useState(0);

  // Dropdown state
  const [profileOpen, setProfileOpen] = useState(false);

  // Live clock (updates every 30 seconds)
  const [now, setNow] = useState(new Date());

  const inputRef = useRef<HTMLInputElement>(null);
  const searchRef = useRef<HTMLDivElement>(null);
  const profileRef = useRef<HTMLDivElement>(null);

  const { t } = useLang();
  const meta =
    activeTab === 'dashboard' && user?.role === 'student'
      ? { title: 'My Portal', subtitle: 'Your attendance, fees, results and timetable' }
      : activeTab === 'dashboard' && user?.role === 'teacher'
      ? { title: 'My Dashboard', subtitle: 'Your batches, classes and students' }
      : TAB_META[activeTab];
  // Clock tick
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 30000);
    return () => clearInterval(timer);
  }, []);

  // Close dropdowns when clicking outside
  useEffect(() => {
    const onMouseDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (searchRef.current && !searchRef.current.contains(target)) setSearchOpen(false);
      if (profileRef.current && !profileRef.current.contains(target)) setProfileOpen(false);
    };
    document.addEventListener('mousedown', onMouseDown);
    return () => document.removeEventListener('mousedown', onMouseDown);
  }, []);

  // Keyboard shortcuts: "/" focuses search, Esc closes dropdowns
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      const typing =
        !!el &&
        (el.tagName === 'INPUT' ||
          el.tagName === 'TEXTAREA' ||
          el.tagName === 'SELECT' ||
          el.isContentEditable);

      if (e.key === '/' && !typing) {
        e.preventDefault();
        inputRef.current?.focus();
      }
      if (e.key === 'Escape') {
        setMobileSearch(false);
        setProfileOpen(false);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, []);

  // Student search results
  const results = useMemo(() => {
    const q = query.toLowerCase().trim();
    if (!q) return [];
    const qDigits = q.replace(/[\s+-]/g, '');

    return students
      .filter(s => {
        const textMatch =
          s.name.toLowerCase().includes(q) ||
          s.rollNo.toLowerCase().includes(q) ||
          s.parentName.toLowerCase().includes(q) ||
          s.targetExam.toLowerCase().includes(q);

        const phoneMatch =
          qDigits.length >= 3 &&
          (s.phone.replace(/[\s+-]/g, '').includes(qDigits) ||
            s.parentPhone.replace(/[\s+-]/g, '').includes(qDigits));

        return textMatch || phoneMatch;
      })
      .slice(0, 6);
  }, [query, students]);

  const pickStudent = (studentId: string) => {
    onSelectStudent(studentId);
    setQuery('');
    setSearchOpen(false);
    setMobileSearch(false); // (on a phone the box goes back to the small icon)
    inputRef.current?.blur();
  };

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex(i => Math.min(i + 1, Math.max(results.length - 1, 0)));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex(i => Math.max(i - 1, 0));
    } else if (e.key === 'Enter') {
      if (results[activeIndex]) pickStudent(results[activeIndex].id);
    } else if (e.key === 'Escape') {
      setSearchOpen(false);
      inputRef.current?.blur();
    }
  };

  const toggleProfile = () => {
    setProfileOpen(prev => !prev);
    setSearchOpen(false);
  };

  const goTo = (tab: TabId) => {
    onNavigate(tab);
    setProfileOpen(false);
  };

  return (
    <header className="sticky top-0 z-30 bg-[#ffffff]/90 dark:bg-[#0f172a]/90 backdrop-blur border-b border-slate-200 print:hidden">
      {/* (on a very narrow screen the bar makes a second row for the search, and the buttons wrap: nothing sits on top of another) */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 sm:px-6 lg:px-8 py-2 min-h-16">
        {/* Page title (not on the pages that write their own heading: the name of a page is shown once) */}
        {!['dashboard', 'students', 'enquiries', 'attendance', 'fees'].includes(activeTab) && (
          <div className="hidden md:block min-w-0 mr-2 md:shrink-0 max-w-56">
            <h2 className="text-sm font-bold text-slate-900 truncate leading-tight">{t(meta.title)}</h2>
            <p className="hidden md:block text-[11px] text-slate-500 truncate">{t(meta.subtitle)}</p>
          </div>
        )}

        {/* Global student search. It always fills the free space of the bar (so there is never a blank gap): with enough room it is the search box (as on a
            computer); with too little room to type in (a small phone) it is the same pill with only the magnifier, and pressed it opens the box in a row below. */}
        <div ref={wrapRef} className={`min-w-0 flex justify-end ${!canManage ? 'hidden' : mobileSearch ? 'order-last basis-full w-full' : 'flex-1 max-w-xl'}`}>
        {compact && !mobileSearch ? (
          <button
            type="button"
            onClick={() => setMobileSearch(true)}
            aria-label="Search a student"
            title="Search a student"
            className="w-full max-w-xl flex items-center justify-center py-2 text-slate-500 bg-slate-100/80 hover:bg-slate-200/80 rounded-lg transition-colors"
          >
            <Search className="w-4 h-4" />
          </button>
        ) : (
        <div ref={searchRef} className="relative w-full max-w-xl">
          <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400 pointer-events-none" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            placeholder={snug ? 'Search...' : 'Search student, roll no, parent phone...'}
            onChange={e => {
              setQuery(e.target.value);
              setActiveIndex(0);
              setSearchOpen(true);
            }}
            onFocus={() => setSearchOpen(true)}
            onBlur={() => {
              if (mobileSearch) setTimeout(() => !inputRef.current?.value && setMobileSearch(false), 200);
            }}
            onKeyDown={handleSearchKeyDown}
            className={`w-full ${snug ? 'pl-8 pr-2' : 'pl-9 pr-10'} py-2 text-xs bg-slate-100/80 border border-transparent rounded-lg focus:bg-white focus:border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500 transition-colors`}
          />

          {query ? (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                inputRef.current?.focus();
              }}
              className="absolute right-2 top-2 p-0.5 text-slate-400 hover:text-slate-700 rounded"
              title="Clear search"
            >
              <X className="w-4 h-4" />
            </button>
          ) : (
            <kbd className="hidden sm:block absolute right-3 top-2 text-[10px] text-slate-400 border border-slate-300 rounded px-1.5 py-0.5 font-mono bg-white">
              /
            </kbd>
          )}

          {searchOpen && query.trim() && (
            <div className="absolute left-0 right-0 mt-2 bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden z-40">
              {results.length === 0 ? (
                <div className="p-4 text-center text-xs text-slate-500">
                  No student found for "<span className="font-semibold text-slate-700">{query}</span>"
                </div>
              ) : (
                <div className="py-1">
                  <div className="px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    Students ({results.length})
                  </div>
                  {results.map((s, i) => {
                    const batch = batches.find(b => b.id === s.batchId);
                    return (
                      <button
                        key={s.id}
                        type="button"
                        onMouseEnter={() => setActiveIndex(i)}
                        onClick={() => pickStudent(s.id)}
                        className={`w-full px-3 py-2 flex items-center gap-3 text-left transition-colors ${
                          i === activeIndex ? 'bg-blue-50' : 'hover:bg-slate-50'
                        }`}
                      >
                        <img
                          src={s.photoUrl}
                          alt={s.name}
                          className="w-8 h-8 rounded-full object-cover border border-slate-200 shrink-0"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-semibold text-slate-900 truncate">{s.name}</div>
                          <div className="text-[11px] text-slate-500 truncate">
                            <span className="font-mono">{s.rollNo}</span>
                            <span className="mx-1 text-slate-300">·</span>
                            <span>{batch?.name || 'Batch'}</span>
                          </div>
                        </div>
                        <span className="text-[10px] text-slate-400 hidden sm:block shrink-0">
                          {s.parentPhone}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
        )}
        </div>

        {/* Right side actions */}
        <div className="ml-auto flex items-center gap-1.5 sm:gap-3 max-w-full max-[270px]:flex-wrap max-[270px]:justify-end">
          <ThemeToggle />

          {/* Save status */}
          <span
            className={`hidden sm:inline-flex items-center gap-1.5 text-[11px] font-medium px-2 py-1 rounded-md ${
              saveState === 'saved'
                ? 'bg-emerald-50 text-emerald-700'
                : saveState === 'saving'
                ? 'bg-amber-50 text-amber-700'
                : 'bg-rose-50 text-rose-700'
            }`}
            title={saveState === 'offline' ? 'Server not reachable. Changes are kept and sent when it is back.' : undefined}
          >
            <span className={`w-1.5 h-1.5 rounded-full ${saveState === 'saved' ? 'bg-emerald-500' : saveState === 'saving' ? 'bg-amber-500 animate-pulse' : 'bg-rose-500'}`} />
            {saveState === 'saved' ? 'All saved' : saveState === 'saving' ? 'Saving...' : 'Offline'}
          </span>

          {/* Date & time */}
          <div className="hidden xl:block text-right leading-tight pr-1">
            <div className="text-xs font-semibold text-slate-800">
              {now.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' })}
            </div>
            <div className="text-[11px] text-slate-500">
              {now.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}
            </div>
          </div>

          {/* Quick admission */}
          <button
            type="button"
            onClick={onOpenAdmission}
            className={`px-2.5 sm:px-3 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg shadow-sm transition-colors flex items-center gap-1.5 ${
              canManage ? '' : 'hidden'
            }`}
            title="New Student Admission"
          >
            <UserPlus className="w-4 h-4" />
            <span className="hidden lg:inline">New Admission</span>
          </button>

          {/* Quick add teacher (principal only: teachers get their login from the principal) */}
          {user?.role === 'admin' && (
            <button
              type="button"
              onClick={onAddTeacher}
              className="px-3 py-2 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 rounded-lg transition-colors flex items-center gap-1.5"
              title="Add a teacher account"
            >
              <GraduationCap className="w-4 h-4 text-emerald-600" />
              <span className="hidden lg:inline">Add Teacher</span>
            </button>
          )}

          {/* The bell of everybody: the notices, and for the principal / a teacher more (see NoticeBell) */}
          {user?.role !== 'super' && <NoticeBell onOpen={goTo} />}

          {/* Profile menu */}
          <div ref={profileRef} className="relative">
            <button
              type="button"
              onClick={toggleProfile}
              className="flex items-center gap-2 pl-1 pr-2 py-1 hover:bg-slate-100 rounded-lg transition-colors"
            >
              <span className="w-8 h-8 rounded-full bg-blue-600 text-white text-xs font-bold flex items-center justify-center">
                {(user?.name || profile.name).slice(0, 1).toUpperCase()}
              </span>
              <span className="hidden lg:block text-left leading-tight max-w-36">
                <span className="block text-xs font-semibold text-slate-900 truncate">
                  {user?.name || 'User'}
                </span>
                <span className="block text-[10px] text-slate-500">{accountLabel(user)}</span>
              </span>
              <ChevronDown className="w-4 h-4 text-slate-400 hidden sm:block" />
            </button>

            {profileOpen && (
              <div className="absolute right-0 mt-2 w-64 bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden z-40">
                <div className="px-4 py-3 border-b border-slate-100 bg-slate-50/60">
                  <div className="text-sm font-semibold text-slate-900 truncate">
                    {user?.name || 'User'}
                  </div>
                  <div className="text-[11px] text-slate-500 truncate">{user?.email}</div>
                  <div className="mt-1.5 flex items-center gap-1.5">
                    <span className="text-[10px] font-semibold text-blue-700 bg-blue-50 border border-blue-200 px-1.5 py-0.5 rounded">
                      {accountLabel(user)}
                    </span>
                    <span className="text-[10px] text-slate-400 truncate">
                      {profile.name} · {profile.academicYear}
                    </span>
                  </div>
                </div>

                <div className="py-1">
                  <button
                    type="button"
                    onClick={() => goTo('team')}
                    className="w-full px-4 py-2.5 text-xs text-slate-700 hover:bg-slate-50 flex items-center gap-2.5 transition-colors"
                  >
                    <ShieldCheck className="w-4 h-4 text-slate-400" />
                    {isAdmin ? 'Team & Access' : 'My Account'}
                  </button>
                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() => goTo('settings')}
                      className="w-full px-4 py-2.5 text-xs text-slate-700 hover:bg-slate-50 flex items-center gap-2.5 transition-colors"
                    >
                      <Settings className="w-4 h-4 text-slate-400" />
                      Institute Profile & Settings
                    </button>
                  )}
                  {canManage && (
                    <button
                      type="button"
                      onClick={() => goTo('notifications')}
                      className="w-full px-4 py-2.5 text-xs text-slate-700 hover:bg-slate-50 flex items-center gap-2.5 transition-colors"
                    >
                      <Bell className="w-4 h-4 text-slate-400" />
                      Parent Broadcast Center
                    </button>
                  )}
                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() => {
                        void downloadFromServer('/backup', 'academiaos-backup.json').catch(() => undefined);
                        setProfileOpen(false);
                      }}
                      className="w-full px-4 py-2.5 text-xs text-slate-700 hover:bg-slate-50 flex items-center gap-2.5 transition-colors"
                    >
                      <Download className="w-4 h-4 text-slate-400" />
                      Download Data Backup
                    </button>
                  )}
                </div>

                <div className="py-1 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => {
                      setProfileOpen(false);
                      signOut();
                    }}
                    className="w-full px-4 py-2.5 text-xs font-medium text-rose-600 hover:bg-rose-50 flex items-center gap-2.5 transition-colors"
                  >
                    <LogOut className="w-4 h-4" />
                    Sign Out
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </header>
  );
};