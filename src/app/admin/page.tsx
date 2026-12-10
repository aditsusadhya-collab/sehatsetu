'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { PortalShell } from '@/components/PortalShell';
import { StatusBadge } from '@/components/StatusBadge';

interface StaffRow {
  userId: string;
  fullName: string;
  phone: string;
  role: 'health_worker' | 'doctor' | 'pharmacist';
  status: 'pending' | 'active' | 'suspended';
  registrationNo: string;
  villageIds: string[];
  verifiedAt: string | null;
  createdAt: string;
}

interface VillageRow {
  id: string;
  name: string;
  district: string;
  state: string;
}

interface AuditRow {
  id: string;
  actorId: string | null;
  action: string;
  entity: string;
  entityId: string | null;
  ip: string | null;
  at: string;
}

interface FailedJobRow {
  id: string;
  eventType: string;
  attempts: number;
  status: string;
  lastError: string | null;
  runAfter: string;
  createdAt: string;
}

type AdminTab = 'staff' | 'audit' | 'jobs';

function AdminDashboardContent() {
  const [tab, setTab] = useState<AdminTab>('staff');
  const [villages, setVillages] = useState<VillageRow[]>([]);
  const [staff, setStaff] = useState<StaffRow[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditRow[]>([]);
  const [failedJobs, setFailedJobs] = useState<FailedJobRow[]>([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [savingUserId, setSavingUserId] = useState<string | null>(null);
  const [selectedVillages, setSelectedVillages] = useState<Record<string, string[]>>({});

  const fetchData = useCallback(async () => {
    try {
      const [villagesRes, staffRes, auditRes, jobsRes] = await Promise.all([
        fetch('/api/v1/villages?limit=25', { cache: 'no-store' }),
        fetch('/api/v1/admin/staff?limit=50', { cache: 'no-store' }),
        fetch('/api/v1/audit-log?limit=50', { cache: 'no-store' }),
        fetch('/api/v1/jobs/failed?limit=50', { cache: 'no-store' }),
      ]);

      if (!villagesRes.ok || !staffRes.ok || !auditRes.ok || !jobsRes.ok) {
        setError('Unable to load admin records. Ensure MFA is verified.');
        return;
      }

      const [villagesJson, staffJson, auditJson, jobsJson] = await Promise.all([
        villagesRes.json(),
        staffRes.json(),
        auditRes.json(),
        jobsRes.json(),
      ]);

      const staffItems = (staffJson.items ?? []) as StaffRow[];
      setError(null);
      setVillages((villagesJson.items ?? []) as VillageRow[]);
      setStaff(staffItems);
      setAuditLogs((auditJson.items ?? []) as AuditRow[]);
      setFailedJobs((jobsJson.items ?? []) as FailedJobRow[]);

      const map: Record<string, string[]> = {};
      for (const s of staffItems) {
        map[s.userId] = s.villageIds;
      }
      setSelectedVillages(map);
    } catch {
      setError('Network error loading admin data');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) void fetchData();
    });
    return () => {
      active = false;
    };
  }, [fetchData]);

  async function loadData() {
    setLoading(true);
    setError(null);
    await fetchData();
  }

  function toggleVillage(userId: string, villageId: string) {
    setSelectedVillages((prev) => {
      const current = prev[userId] ?? [];
      const exists = current.includes(villageId);
      return {
        ...prev,
        [userId]: exists ? current.filter((id) => id !== villageId) : [...current, villageId],
      };
    });
  }

  async function updateStaffStatus(userId: string, status: 'active' | 'suspended') {
    setSavingUserId(userId);
    setError(null);
    setSuccessMsg(null);
    try {
      const res = await fetch(`/api/v1/staff/${userId}/verify`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': crypto.randomUUID(),
        },
        body: JSON.stringify({
          status,
          villageIds: selectedVillages[userId] ?? [],
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.message ?? 'Unable to update staff status');
        return;
      }
      setSuccessMsg(`Updated staff status to ${data.status}.`);
      await loadData();
    } catch {
      setError('Network error while updating staff');
    } finally {
      setSavingUserId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-surface p-5">
        <div>
          <h1 className="text-xl font-semibold text-ink">Administration Console</h1>
          <p className="text-sm text-muted">
            Approve staff, assign villages, review audit log, and monitor failed background jobs. Clinical records are restricted.
          </p>
        </div>
        <button
          type="button"
          onClick={loadData}
          className="min-h-11 rounded-md border border-border bg-surface px-4 text-sm text-ink hover:bg-canvas"
        >
          Refresh
        </button>
      </div>

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setTab('staff')}
          className={`min-h-11 rounded-md px-4 text-sm font-medium ${
            tab === 'staff' ? 'bg-primary text-white' : 'border border-border bg-surface text-ink'
          }`}
        >
          Staff & Villages ({staff.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('audit')}
          className={`min-h-11 rounded-md px-4 text-sm font-medium ${
            tab === 'audit' ? 'bg-primary text-white' : 'border border-border bg-surface text-ink'
          }`}
        >
          Audit Log ({auditLogs.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('jobs')}
          className={`min-h-11 rounded-md px-4 text-sm font-medium ${
            tab === 'jobs' ? 'bg-primary text-white' : 'border border-border bg-surface text-ink'
          }`}
        >
          Failed Jobs ({failedJobs.length})
        </button>
      </div>

      {error && (
        <div className="rounded-md border border-status-urgent/30 bg-status-urgent-bg p-4 text-sm text-status-urgent">
          {error}
        </div>
      )}

      {successMsg && (
        <div className="rounded-md border border-status-ok/30 bg-status-ok-bg p-4 text-sm text-status-ok">
          {successMsg}
        </div>
      )}

      {loading && (
        <div className="rounded-lg border border-border bg-surface p-6 text-base text-muted">
          Loading administrative records...
        </div>
      )}

      {!loading && tab === 'staff' && (
        <div className="space-y-4">
          {staff.length === 0 ? (
            <div className="rounded-lg border border-border bg-surface p-6 text-base text-muted">
              No staff accounts found.
            </div>
          ) : (
            staff.map((member) => (
              <div key={member.userId} className="rounded-lg border border-border bg-surface p-5">
                <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h2 className="text-lg font-medium text-ink">{member.fullName}</h2>
                    <p className="text-sm text-muted">
                      Role: {member.role} · Reg: {member.registrationNo} · Phone: {member.phone}
                    </p>
                  </div>
                  <StatusBadge
                    tone={
                      member.status === 'active'
                        ? 'ok'
                        : member.status === 'pending'
                        ? 'warn'
                        : 'urgent'
                    }
                    label={
                      member.status === 'active'
                        ? 'Active'
                        : member.status === 'pending'
                        ? 'Pending'
                        : 'Suspended'
                    }
                  />
                </div>

                <div className="mb-4">
                  <p className="mb-2 text-sm font-medium text-ink">Assigned Villages:</p>
                  {villages.length === 0 ? (
                    <p className="text-sm text-muted">No villages configured.</p>
                  ) : (
                    <div className="flex flex-wrap gap-3">
                      {villages.map((v) => {
                        const checked = (selectedVillages[member.userId] ?? []).includes(v.id);
                        return (
                          <label
                            key={v.id}
                            className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-md border border-border bg-canvas px-3 text-sm text-ink"
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleVillage(member.userId, v.id)}
                            />
                            <span>{v.name}</span>
                          </label>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={savingUserId === member.userId}
                    onClick={() => updateStaffStatus(member.userId, 'active')}
                    className="min-h-11 rounded bg-primary px-4 text-sm font-medium text-white hover:bg-primary-dark disabled:opacity-60"
                  >
                    {savingUserId === member.userId ? 'Saving...' : 'Approve & Save Villages'}
                  </button>
                  <button
                    type="button"
                    disabled={savingUserId === member.userId}
                    onClick={() => updateStaffStatus(member.userId, 'suspended')}
                    className="min-h-11 rounded-md border border-status-urgent/40 bg-status-urgent-bg px-4 text-sm font-medium text-status-urgent disabled:opacity-60"
                  >
                    Suspend
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {!loading && tab === 'audit' && (
        <div className="space-y-3">
          {auditLogs.length === 0 ? (
            <div className="rounded-lg border border-border bg-surface p-6 text-base text-muted">
              No audit events recorded yet.
            </div>
          ) : (
            auditLogs.map((log) => (
              <div key={log.id} className="rounded-lg border border-border bg-surface p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium text-ink">{log.action}</span>
                  <span className="text-xs text-muted">{new Date(log.at).toLocaleString()}</span>
                </div>
                <p className="mt-1 text-sm text-muted">
                  Entity: {log.entity} {log.entityId ? `(${log.entityId})` : ''} · IP: {log.ip ?? 'unknown'}
                </p>
              </div>
            ))
          )}
        </div>
      )}

      {!loading && tab === 'jobs' && (
        <div className="space-y-3">
          {failedJobs.length === 0 ? (
            <div className="rounded-lg border border-border bg-surface p-6 text-base text-muted">
              No dead-letter jobs. All background jobs are healthy.
            </div>
          ) : (
            failedJobs.map((job) => (
              <div key={job.id} className="rounded-lg border border-status-urgent/30 bg-surface p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium text-ink">{job.eventType}</span>
                  <StatusBadge tone="urgent" label="Dead Letter" />
                </div>
                <p className="mt-1 text-sm text-muted">
                  Attempts: {job.attempts} · Error: {job.lastError ?? 'None'}
                </p>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}

export default function AdminPage() {
  return (
    <PortalShell expectedRole="admin" title="Admin">
      {() => <AdminDashboardContent />}
    </PortalShell>
  );
}
