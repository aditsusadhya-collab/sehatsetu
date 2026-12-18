'use client';

import React, { Suspense, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import type { Language } from '@/types/database';
import { getCopy } from '@/lib/i18n';
import { BrandLogo } from '@/components/BrandLogo';
import { Stepper } from '@/components/motion/Stepper';
import { PortalFooter } from '@/components/PortalFooter';
import { PublicHeader } from '@/components/PublicHeader';
import { StatusBadge } from '@/components/StatusBadge';

interface VillageOption {
  id: string;
  name: string;
  district: string;
  state: string;
}

type RegisterRole = 'patient' | 'health_worker' | 'doctor' | 'pharmacist';

function portalPathForRole(role: string): string {
  if (role === 'health_worker') return '/health-worker';
  return `/${role}`;
}

function RegisterFormContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialVillageParam = searchParams.get('villageId') ?? '';
  const rawRoleParam = searchParams.get('role');
  const initialRole: RegisterRole =
    rawRoleParam === 'health_worker' ||
    rawRoleParam === 'doctor' ||
    rawRoleParam === 'pharmacist' ||
    rawRoleParam === 'patient'
      ? rawRoleParam
      : 'patient';

  const [lang, setLang] = useState<Language>('en');
  const t = getCopy(lang);

  const [villages, setVillages] = useState<VillageOption[]>([]);
  const [villagesLoading, setVillagesLoading] = useState(true);
  const [villagesError, setVillagesError] = useState<string | null>(null);

  const [role, setRole] = useState<RegisterRole>(initialRole);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [villageId, setVillageId] = useState(initialVillageParam);
  const [registrationNo, setRegistrationNo] = useState('');
  const [dob, setDob] = useState('');
  const [sex, setSex] = useState<'female' | 'male' | 'other' | ''>('');
  const [emergencyContact, setEmergencyContact] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [createdResult, setCreatedResult] = useState<{ role: string; status: string } | null>(null);

  const fetchVillages = useCallback(async () => {
    try {
      const res = await fetch('/api/v1/villages', { cache: 'no-store' });
      const data = await res.json();
      if (!res.ok) {
        setVillagesError(data?.message ?? 'Unable to load villages');
        return;
      }
      const items = (data.items ?? []) as VillageOption[];
      setVillagesError(null);
      setVillages(items);
      if (items.length > 0) {
        setVillageId((prev) => {
          if (prev && items.some((v) => v.id === prev)) return prev;
          return items[0]!.id;
        });
      }
    } catch {
      setVillagesError('Network error loading villages');
    } finally {
      setVillagesLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) void fetchVillages();
    });
    return () => {
      active = false;
    };
  }, [fetchVillages]);

  function retryLoadVillages() {
    setVillagesLoading(true);
    setVillagesError(null);
    void fetchVillages();
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setSubmitError(null);

    try {
      const payload = {
        email,
        password,
        role,
        fullName,
        phone,
        language: lang,
        villageId: villageId || undefined,
        dob: dob || undefined,
        sex: sex || undefined,
        emergencyContact: emergencyContact || undefined,
        registrationNo: role !== 'patient' ? registrationNo : undefined,
      };

      const res = await fetch('/api/v1/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setSubmitError(data?.message ?? 'Registration failed');
        return;
      }

      if (data.existingAccountSignedIn && data.status === 'active') {
        router.push(portalPathForRole(String(data.role ?? 'patient')));
        return;
      }

      setCreatedResult({ role: data.role, status: data.status });
    } catch {
      setSubmitError('Network error during registration');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col bg-canvas">
      <PublicHeader lang={lang} onToggleLang={setLang} />

      <main className="mx-auto w-full max-w-lg flex-1 px-4 py-8">
        <div className="rounded-md border border-border border-t-4 border-t-primary-dark bg-surface p-6">
          <h1 className="mb-3 flex items-center gap-2.5 font-serif text-2xl font-bold text-primary-dark">
            <BrandLogo size={30} />
            <span>{t.auth.registerTitle}</span>
          </h1>
          <div className="mb-4">
            <Stepper
              steps={[
                { key: 'details', label: lang === 'hi' ? 'भूमिका व विवरण' : 'Role & Details' },
                { key: 'village', label: lang === 'hi' ? 'गाँव / लाइसेंस' : 'Village / License' },
                { key: 'done', label: lang === 'hi' ? 'खाता स्थिति' : 'Account Ready' },
              ]}
              currentKey={
                createdResult
                  ? 'done'
                  : (role === 'patient' ? Boolean(villageId) : registrationNo.trim().length >= 3) &&
                    fullName.trim().length >= 2 &&
                    email.includes('@')
                  ? 'village'
                  : 'details'
              }
              ariaLabel="Registration progress"
            />
          </div>

          {createdResult ? (
            <div className="space-y-4">
              <div className="rounded-md border border-status-ok/30 bg-status-ok-bg p-4">
                <div className="mb-2 flex items-center gap-2">
                  <StatusBadge
                    tone={createdResult.status === 'active' ? 'ok' : 'warn'}
                    label={createdResult.status === 'active' ? 'Active' : 'Pending Approval'}
                  />
                  <span className="font-medium text-ink">Account created</span>
                </div>
                <p className="text-sm text-ink">
                  {createdResult.status === 'active'
                    ? 'Your patient account is active. You can sign in now.'
                    : t.auth.pendingNotice}
                </p>
              </div>
              <Link
                href="/login"
                className="inline-flex min-h-11 w-full items-center justify-center rounded-md bg-primary px-4 py-2 text-base font-medium text-white hover:bg-primary-dark"
              >
                Go to Sign In
              </Link>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              {submitError && (
                <div className="space-y-2 rounded-md border border-status-urgent/30 bg-status-urgent-bg p-3 text-sm text-status-urgent">
                  <p>{submitError}</p>
                  <Link
                    href="/login"
                    className="inline-flex min-h-11 items-center rounded border border-border-strong bg-surface px-3 text-xs font-medium text-primary-dark hover:bg-canvas"
                  >
                    {t.nav.login}
                  </Link>
                </div>
              )}

              <div>
                <label htmlFor="reg-role" className="mb-1 block text-sm font-medium text-ink">
                  {t.auth.role}
                </label>
                <select
                  id="reg-role"
                  value={role}
                  onChange={(e) => setRole(e.target.value as RegisterRole)}
                  className="min-h-11 w-full rounded-md border border-border bg-surface px-3 py-2 text-base text-ink focus:border-primary focus:outline-none"
                >
                  <option value="patient">Patient</option>
                  <option value="health_worker">Health Worker</option>
                  <option value="doctor">Doctor</option>
                  <option value="pharmacist">Pharmacist</option>
                </select>
              </div>

              <div>
                <label htmlFor="reg-name" className="mb-1 block text-sm font-medium text-ink">
                  {t.auth.fullName}
                </label>
                <input
                  id="reg-name"
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="min-h-11 w-full rounded-md border border-border bg-surface px-3 py-2 text-base text-ink focus:border-primary focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="reg-phone" className="mb-1 block text-sm font-medium text-ink">
                  {t.auth.phone}
                </label>
                <input
                  id="reg-phone"
                  type="tel"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+919000000000"
                  className="min-h-11 w-full rounded-md border border-border bg-surface px-3 py-2 text-base text-ink focus:border-primary focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="reg-email" className="mb-1 block text-sm font-medium text-ink">
                  {t.auth.email}
                </label>
                <input
                  id="reg-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="min-h-11 w-full rounded-md border border-border bg-surface px-3 py-2 text-base text-ink focus:border-primary focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="reg-password" className="mb-1 block text-sm font-medium text-ink">
                  {t.auth.password} (min 8 characters)
                </label>
                <input
                  id="reg-password"
                  type="password"
                  minLength={8}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="min-h-11 w-full rounded-md border border-border bg-surface px-3 py-2 text-base text-ink focus:border-primary focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="reg-village" className="mb-1 block text-sm font-medium text-ink">
                  {t.auth.village}
                </label>
                {villagesLoading && (
                  <p className="text-sm text-muted">Loading village sectors...</p>
                )}
                {!villagesLoading && villagesError && (
                  <div className="rounded border border-status-urgent/35 bg-status-urgent-bg p-3 text-sm text-status-urgent">
                    {villagesError}{' '}
                    <button type="button" onClick={retryLoadVillages} className="underline">
                      Retry
                    </button>
                  </div>
                )}
                {!villagesLoading && !villagesError && villages.length === 0 && (
                  <p className="text-sm text-muted">
                    No village sectors available yet. Run the seed script or contact an administrator.
                  </p>
                )}
                {!villagesLoading && !villagesError && villages.length > 0 && (
                  <select
                    id="reg-village"
                    value={villageId}
                    onChange={(e) => setVillageId(e.target.value)}
                    required={role === 'patient'}
                    className="min-h-11 w-full rounded-md border border-border bg-surface px-3 py-2 text-base text-ink focus:border-primary focus:outline-none"
                  >
                    {villages.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.name} ({v.district}, {v.state})
                      </option>
                    ))}
                  </select>
                )}
              </div>

              {role === 'patient' ? (
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="reg-dob" className="mb-1 block text-sm font-medium text-ink">
                      {t.auth.dob}
                    </label>
                    <input
                      id="reg-dob"
                      type="date"
                      value={dob}
                      onChange={(e) => setDob(e.target.value)}
                      className="min-h-11 w-full rounded-md border border-border bg-surface px-3 py-2 text-base text-ink focus:border-primary focus:outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="reg-sex" className="mb-1 block text-sm font-medium text-ink">
                      {t.auth.sex}
                    </label>
                    <select
                      id="reg-sex"
                      value={sex}
                      onChange={(e) => setSex(e.target.value as 'female' | 'male' | 'other' | '')}
                      className="min-h-11 w-full rounded-md border border-border bg-surface px-3 py-2 text-base text-ink focus:border-primary focus:outline-none"
                    >
                      <option value="">Select</option>
                      <option value="female">Female</option>
                      <option value="male">Male</option>
                      <option value="other">Other</option>
                    </select>
                  </div>
                  <div className="sm:col-span-2">
                    <label htmlFor="reg-ec" className="mb-1 block text-sm font-medium text-ink">
                      {t.auth.emergencyContact}
                    </label>
                    <input
                      id="reg-ec"
                      type="text"
                      value={emergencyContact}
                      onChange={(e) => setEmergencyContact(e.target.value)}
                      className="min-h-11 w-full rounded-md border border-border bg-surface px-3 py-2 text-base text-ink focus:border-primary focus:outline-none"
                    />
                  </div>
                </div>
              ) : (
                <div>
                  <label htmlFor="reg-license" className="mb-1 block text-sm font-medium text-ink">
                    {t.auth.registrationNo}
                  </label>
                  <input
                    id="reg-license"
                    type="text"
                    required
                    value={registrationNo}
                    onChange={(e) => setRegistrationNo(e.target.value)}
                    placeholder="e.g. REG-12345"
                    className="min-h-11 w-full rounded-md border border-border bg-surface px-3 py-2 text-base text-ink focus:border-primary focus:outline-none"
                  />
                </div>
              )}

              <button
                type="submit"
                disabled={submitting || (role === 'patient' && villages.length === 0)}
                className="min-h-11 w-full rounded-md bg-primary px-4 py-2 text-base font-medium text-white hover:bg-primary-dark disabled:opacity-60"
              >
                {submitting ? 'Creating account...' : t.auth.submitRegister}
              </button>
            </form>
          )}

          <p className="mt-5 text-sm text-muted">
            Already registered?{' '}
            <Link href="/login" className="font-medium text-primary underline hover:text-primary-dark">
              {t.nav.login}
            </Link>
          </p>
        </div>
      </main>

      <PortalFooter lang={lang} />
    </div>
  );
}

export default function RegisterPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-canvas p-8 text-center text-base text-muted">
          Loading registration form...
        </div>
      }
    >
      <RegisterFormContent />
    </Suspense>
  );
}
