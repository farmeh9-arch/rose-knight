import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Download,
  Lock,
  LogOut,
  Package,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react';

interface AdminPortalProps {
  isLandingScene: boolean;
}

interface ServerLeadRow {
  id: string;
  name: string;
  phone: string;
  birthdate: string;
  stage?: 'name' | 'birthdate' | 'phone' | 'completed';
  completed?: boolean;
  notes?: string;
  createdAtMs: number;
  updatedAtMs?: number;
}

interface LeadRecord extends ServerLeadRow {
  createdAtLabel: string;
  stageLabel: string;
}

function getStageLabel(row: ServerLeadRow): string {
  if (row.completed || row.stage === 'completed') return 'تکمیل نامه';
  if (row.phone && row.phone.length >= 8) return 'ثبت کامل';
  if (row.birthdate && row.birthdate.length >= 2) return 'تا تاریخ تولد';
  return 'فقط نام';
}

function formatSubmissionDate(ms: number): string {
  const d = new Date(Number.isFinite(ms) ? ms : Date.now());
  return new Intl.DateTimeFormat('fa-IR', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}

function escapeCsvCell(value: string): string {
  const safe = value.replace(/"/g, '""');
  return `"${safe}"`;
}

function normalizePasscodeInput(raw: string): string {
  const persianDigits = '۰۱۲۳۴۵۶۷۸۹';
  const arabicDigits = '٠١٢٣٤٥٦٧٨٩';
  return raw
    .replace(/[۰-۹]/g, (d) => String(persianDigits.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String(arabicDigits.indexOf(d)))
    .trim();
}

export function AdminPortal({ isLandingScene }: AdminPortalProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [dashboardOpen, setDashboardOpen] = useState(false);

  // Server-verified in-memory session token (never stored in localStorage)
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [passcodeConfigured, setPasscodeConfigured] = useState(true);
  const [passcodeInput, setPasscodeInput] = useState('');
  const [gateError, setGateError] = useState('');
  const [gateBusy, setGateBusy] = useState(false);

  // Leads table state
  const [leads, setLeads] = useState<LeadRecord[]>([]);
  const [leadsLoading, setLeadsLoading] = useState(false);
  const [leadsError, setLeadsError] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [downloadingZip, setDownloadingZip] = useState(false);

  const fetchServerLeads = useCallback(async (token: string) => {
    setLeadsLoading(true);
    setLeadsError('');
    try {
      const res = await fetch('/api/admin/leads', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.status === 401) {
        setAdminToken(null);
        setDashboardOpen(false);
        setModalOpen(true);
        setGateError('نشست مدیریت منقضی شده است؛ دوباره رمز عبور را وارد کنید.');
        return;
      }
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        leads?: ServerLeadRow[];
      };
      if (!res.ok || !data.ok || !Array.isArray(data.leads)) {
        setLeadsError('بارگذاری فهرست مخاطبان با خطا مواجه شد.');
        return;
      }
      setLeads(
        data.leads.map((row) => ({
          ...row,
          createdAtLabel: formatSubmissionDate(row.updatedAtMs ?? row.createdAtMs),
          stageLabel: getStageLabel(row),
        })),
      );
    } catch {
      setLeadsError('برقراری ارتباط با سرور ممکن نشد.');
    } finally {
      setLeadsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!dashboardOpen || !adminToken) return;
    void fetchServerLeads(adminToken);
  }, [dashboardOpen, adminToken, fetchServerLeads]);

  const handleOpenTrigger = async () => {
    setGateError('');
    setPasscodeInput('');

    if (adminToken) {
      try {
        const res = await fetch('/api/admin/session', {
          headers: { Authorization: `Bearer ${adminToken}` },
        });
        if (res.ok) {
          setDashboardOpen(true);
          return;
        }
      } catch {
        // Fall through to passcode modal
      }
      setAdminToken(null);
    }

    try {
      const statusRes = await fetch('/api/admin/status');
      const statusData = (await statusRes.json().catch(() => ({}))) as { configured?: boolean };
      setPasscodeConfigured(statusData.configured !== false);
    } catch {
      setPasscodeConfigured(true);
    }

    setModalOpen(true);
  };

  const handlePasscodeSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (gateBusy) return;
    const normalized = normalizePasscodeInput(passcodeInput);
    if (!normalized) return;

    if (!passcodeConfigured && normalized.length < 4) {
      setGateError('رمز عبور باید حداقل ۴ کاراکتر باشد.');
      return;
    }

    setGateBusy(true);
    setGateError('');

    try {
      const endpoint = passcodeConfigured ? '/api/admin/verify' : '/api/admin/claim';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passcode: normalized }),
      });

      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        token?: string;
        error?: string;
      };

      if (!res.ok || !data.ok || !data.token) {
        if (res.status === 409 && endpoint === '/api/admin/verify') {
          setPasscodeConfigured(false);
          setGateError('هنوز رمزی ثبت نشده است؛ رمز عبور دلخواه خود را تعیین کنید.');
        } else if (res.status === 429) {
          setGateError('تعداد تلاش‌های ناموفق زیاد بود؛ یک دقیقه صبر کنید.');
        } else if (res.status === 401) {
          setGateError('رمز عبور نادرست است.');
        } else {
          setGateError('تأیید رمز عبور انجام نشد.');
        }
        return;
      }

      setAdminToken(data.token);
      setPasscodeConfigured(true);
      setPasscodeInput('');
      setModalOpen(false);
      setDashboardOpen(true);
    } catch {
      setGateError('برقراری ارتباط با سرور ممکن نشد.');
    } finally {
      setGateBusy(false);
    }
  };

  const handleAdminSignOut = () => {
    setAdminToken(null);
    setLeads([]);
    setDashboardOpen(false);
  };

  const filteredLeads = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return leads;
    return leads.filter(
      (item) =>
        item.name.toLowerCase().includes(q) ||
        item.phone.toLowerCase().includes(q) ||
        item.birthdate.toLowerCase().includes(q) ||
        item.createdAtLabel.toLowerCase().includes(q),
    );
  }, [leads, searchQuery]);

  const handleDeleteLead = async (id: string) => {
    if (!adminToken) return;
    try {
      const res = await fetch(`/api/admin/leads/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      if (!res.ok) {
        setLeadsError('حذف مخاطب با خطا مواجه شد.');
        return;
      }
      setLeads((prev) => prev.filter((item) => item.id !== id));
      setConfirmDeleteId(null);
    } catch {
      setLeadsError('برقراری ارتباط با سرور ممکن نشد.');
    }
  };

  const handleExportCsv = () => {
    const headers = ['Full Name', 'Phone Number', 'Birthdate / Special Date', 'Stage', 'Submission Date & Time'];
    const csvRows = [
      headers.map(escapeCsvCell).join(','),
      ...filteredLeads.map((row) =>
        [row.name, row.phone || '', row.birthdate || '', row.stageLabel, row.createdAtLabel]
          .map(escapeCsvCell)
          .join(','),
      ),
    ];

    const bom = '\uFEFF';
    const blob = new Blob([bom + csvRows.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `rose-knight-leads-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    URL.revokeObjectURL(url);
  };

  const handleDownloadNetlifyZip = async () => {
    if (!adminToken || downloadingZip) return;
    setDownloadingZip(true);
    setLeadsError('');
    try {
      const res = await fetch('/api/admin/netlify-zip', {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      if (!res.ok) {
        setLeadsError('دریافت فایل زیپ با خطا مواجه شد.');
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = 'rose-knight-netlify.zip';
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      URL.revokeObjectURL(url);
    } catch {
      setLeadsError('برقراری ارتباط با سرور برای دانلود فایل زیپ ممکن نشد.');
    } finally {
      setDownloadingZip(false);
    }
  };

  return (
    <>
      {/* 1. Discreet Rose Seal Trigger on Landing Screen (~30% opacity) */}
      {isLandingScene && !dashboardOpen && (
        <button
          type="button"
          onClick={handleOpenTrigger}
          aria-label="نشان رز"
          className="fixed top-18 left-4 z-30 flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full border border-[#C5A059]/25 bg-[#0B0708]/35 text-[#C5A059] opacity-30 transition-opacity duration-300 hover:opacity-65 focus-visible:opacity-85 focus-visible:outline-2 focus-visible:outline-[#C5A059] sm:top-auto sm:bottom-6 sm:left-6 cursor-pointer"
        >
          <svg
            viewBox="0 0 32 32"
            className="h-6 w-6"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            aria-hidden="true"
          >
            <path d="M16 6.5c3.4 2.4 4.8 5.4 4.8 8.2 0 3.3-2.2 5.7-4.8 7.2-2.6-1.5-4.8-3.9-4.8-7.2 0-2.8 1.4-5.8 4.8-8.2Z" />
            <path d="M11.2 13c-2.4.4-3.8 2.1-3.8 4.3 0 2.7 2.6 5 8.6 6.7 6-1.7 8.6-4 8.6-6.7 0-2.2-1.4-3.9-3.8-4.3" />
            <path d="M16 24v4" />
          </svg>
        </button>
      )}

      {/* 2. Simple Passcode Gate Modal (Zero External/Gmail/Firebase Auth) */}
      {modalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="ورود مدیر"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#070506]/92 px-4 backdrop-blur-md"
        >
          <div className="relative w-full max-w-xs rounded-2xl border border-[#C5A059]/25 bg-[#0B0708]/95 p-6 shadow-2xl">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              aria-label="بستن"
              className="absolute top-3 left-3 flex min-h-[38px] min-w-[38px] items-center justify-center rounded-lg text-[#F5E6D3]/45 transition-colors hover:bg-white/5 hover:text-[#F5E6D3] cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>

            <div className="pt-4">
              <div className="mb-4 flex items-center justify-center gap-2 text-[#C5A059]">
                <Lock className="h-4 w-4" aria-hidden="true" />
                <span className="font-body text-xs font-medium text-[#F5E6D3]/85">
                  {passcodeConfigured ? 'رمز ورود پنل مدیر' : 'تعیین رمز عبور پنل مدیر'}
                </span>
              </div>

              <form onSubmit={handlePasscodeSubmit} className="space-y-4">
                <div className="flex items-stretch gap-2">
                  <input
                    type="password"
                    inputMode="text"
                    autoComplete="current-password"
                    dir="ltr"
                    value={passcodeInput}
                    onChange={(e) => {
                      setPasscodeInput(e.target.value);
                      if (gateError) setGateError('');
                    }}
                    placeholder="••••"
                    aria-label="رمز عبور"
                    autoFocus
                    className="min-h-[46px] w-full rounded-xl border border-[#C5A059]/28 bg-[#070506] px-4 py-2.5 text-center font-mono text-base tracking-widest text-[#F5E6D3] placeholder-[#F5E6D3]/25 focus:border-[#C5A059]/75 focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={gateBusy}
                    aria-label="ورود"
                    className="flex min-h-[46px] min-w-[48px] shrink-0 items-center justify-center rounded-xl border border-[#C5A059]/35 bg-[#F5E6D3] text-[#2A080D] transition-transform hover:bg-[#fbf2e6] active:scale-95 disabled:opacity-60 cursor-pointer"
                  >
                    <ArrowLeft className="h-4 w-4" />
                  </button>
                </div>

                {gateError && (
                  <p role="alert" className="text-center font-body text-xs leading-relaxed text-[#F3B5B5]">
                    {gateError}
                  </p>
                )}
              </form>
            </div>
          </div>
        </div>
      )}

      {/* 3. Admin Management Dashboard (Opens immediately after passcode verification) */}
      {dashboardOpen && (
        <div
          dir="rtl"
          className="fixed inset-0 z-50 flex flex-col bg-[#0C0D12] text-[#F1F5F9]"
        >
          {/* Top Bar */}
          <header className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 bg-[#11131A] px-4 py-3.5 sm:px-8">
            <div className="flex items-center gap-3">
              <h1 className="font-body text-base font-semibold text-white sm:text-lg whitespace-nowrap">
                پنل مدیریت شوالیه رز
              </h1>
              <span className="text-slate-600" aria-hidden="true">·</span>
              <span className="font-body text-xs text-slate-400 tabular-nums whitespace-nowrap">
                {filteredLeads.length} مخاطب
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => adminToken && void fetchServerLeads(adminToken)}
                disabled={leadsLoading || !adminToken}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/70 px-3 py-2 font-body text-xs font-medium text-slate-200 transition-colors hover:bg-slate-800 disabled:opacity-50 cursor-pointer whitespace-nowrap"
              >
                <RefreshCw className={`h-4 w-4 ${leadsLoading ? 'animate-spin' : ''}`} />
                <span>بروزرسانی</span>
              </button>
              <button
                type="button"
                onClick={handleDownloadNetlifyZip}
                disabled={downloadingZip || !adminToken}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#C5A059]/45 bg-[#C5A059]/15 px-3.5 py-2 font-body text-xs font-semibold text-[#F5E6D3] transition-colors hover:bg-[#C5A059]/25 disabled:opacity-50 cursor-pointer whitespace-nowrap"
              >
                <Package className="h-4 w-4 text-[#C5A059]" />
                <span>{downloadingZip ? 'در حال آماده‌سازی...' : 'دانلود زیپ Netlify'}</span>
              </button>
              <button
                type="button"
                onClick={() => setDashboardOpen(false)}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/70 px-3.5 py-2 font-body text-xs font-medium text-slate-200 transition-colors hover:bg-slate-800 cursor-pointer whitespace-nowrap"
              >
                <X className="h-4 w-4" />
                <span>بستن</span>
              </button>
              <button
                type="button"
                onClick={handleAdminSignOut}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-rose-900/60 bg-rose-950/50 px-3.5 py-2 font-body text-xs font-medium text-rose-200 transition-colors hover:bg-rose-900/50 cursor-pointer whitespace-nowrap"
              >
                <LogOut className="h-4 w-4" />
                <span>خروج</span>
              </button>
            </div>
          </header>

          {/* Main Dashboard Body */}
          <div className="flex-1 overflow-y-auto px-4 py-6 sm:px-8">
            <div className="mx-auto max-w-6xl space-y-5">
              {/* Search & CSV Export Toolbar */}
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="relative flex-1 sm:max-w-md">
                  <Search className="pointer-events-none absolute top-1/2 right-3.5 h-4 w-4 -translate-y-1/2 text-slate-500" />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="جستجو بر اساس نام، شماره تماس یا تاریخ..."
                    className="min-h-[42px] w-full rounded-lg border border-slate-800 bg-[#13161F] pr-10 pl-4 font-body text-sm text-slate-100 placeholder-slate-500 focus:border-[#C5A059] focus:outline-none"
                  />
                </div>

                <div className="flex items-center gap-3">
                  {leadsError && (
                    <span className="font-body text-xs text-rose-400">{leadsError}</span>
                  )}
                  <button
                    type="button"
                    onClick={handleExportCsv}
                    disabled={filteredLeads.length === 0}
                    className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-lg bg-[#F5E6D3] px-4 py-2 font-body text-xs font-semibold text-[#2A080D] transition-colors hover:bg-white disabled:opacity-45 cursor-pointer whitespace-nowrap"
                  >
                    <Download className="h-4 w-4" />
                    <span>خروجی CSV (Export)</span>
                  </button>
                </div>
              </div>

              {/* Structured Leads Table */}
              <div className="overflow-hidden rounded-xl border border-slate-800 bg-[#11131A]">
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-right">
                    <thead>
                      <tr className="border-b border-slate-800 bg-[#161923] text-xs font-medium text-slate-400">
                        <th className="w-12 px-4 py-3 font-mono tabular-nums">#</th>
                        <th className="px-4 py-3 font-body">نام و نام خانوادگی</th>
                        <th className="px-4 py-3 font-body">شماره تماس</th>
                        <th className="px-4 py-3 font-body">تاریخ تولد / روز ویژه</th>
                        <th className="px-4 py-3 font-body">مرحله</th>
                        <th className="px-4 py-3 font-body">تاریخ و زمان ثبت</th>
                        <th style={{ width: '6rem' }} className="px-4 py-3 text-center font-body">عملیات</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/80 text-sm">
                      {leadsLoading ? (
                        Array.from({ length: 5 }).map((_, idx) => (
                          <tr key={`skeleton-${idx}`} className="animate-pulse">
                            <td className="px-4 py-3.5"><div className="h-4 w-5 rounded bg-slate-800" /></td>
                            <td className="px-4 py-3.5"><div className="h-4 w-28 rounded bg-slate-800" /></td>
                            <td className="px-4 py-3.5"><div className="h-4 w-28 rounded bg-slate-800" /></td>
                            <td className="px-4 py-3.5"><div className="h-4 w-24 rounded bg-slate-800" /></td>
                            <td className="px-4 py-3.5"><div className="h-4 w-20 rounded bg-slate-800" /></td>
                            <td className="px-4 py-3.5"><div className="h-4 w-32 rounded bg-slate-800" /></td>
                            <td className="px-4 py-3.5"><div className="mx-auto h-4 w-8 rounded bg-slate-800" /></td>
                          </tr>
                        ))
                      ) : filteredLeads.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="px-6 py-12 text-center font-body text-sm text-slate-400">
                            {leads.length === 0
                              ? 'هنوز هیچ مخاطبی ثبت نشده است.'
                              : 'موردی مطابق جستجوی شما پیدا نشد.'}
                          </td>
                        </tr>
                      ) : (
                        filteredLeads.map((lead, idx) => (
                          <tr
                            key={lead.id}
                            className="transition-colors hover:bg-slate-800/35"
                          >
                            <td className="px-4 py-3 font-mono text-xs text-slate-500 tabular-nums">
                              {idx + 1}
                            </td>
                            <td className="px-4 py-3 font-body font-medium text-slate-100">
                              {lead.name || '—'}
                            </td>
                            <td
                              dir="ltr"
                              className="px-4 py-3 text-right font-mono text-xs text-[#E5C687] tabular-nums"
                            >
                              {lead.phone || '—'}
                            </td>
                            <td className="px-4 py-3 font-body text-slate-300">
                              {lead.birthdate || '—'}
                            </td>
                            <td className="px-4 py-3 font-body text-xs text-slate-400">
                              {lead.stageLabel}
                            </td>
                            <td className="px-4 py-3 font-body text-xs text-slate-400 tabular-nums">
                              {lead.createdAtLabel}
                            </td>
                            <td className="px-4 py-3 text-center">
                              {confirmDeleteId === lead.id ? (
                                <div className="flex items-center justify-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => void handleDeleteLead(lead.id)}
                                    className="rounded bg-rose-700 px-2 py-1 font-body text-xs text-white hover:bg-rose-600 cursor-pointer"
                                  >
                                    تأیید
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteId(null)}
                                    className="rounded bg-slate-700 px-2 py-1 font-body text-xs text-slate-200 hover:bg-slate-600 cursor-pointer"
                                  >
                                    لغو
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(lead.id)}
                                  aria-label={`حذف ${lead.name}`}
                                  className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-500 transition-colors hover:bg-rose-950/60 hover:text-rose-300 cursor-pointer"
                                >
                                  <Trash2 className="h-4 w-4" />
                                </button>
                              )}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
