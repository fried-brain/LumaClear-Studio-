import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Edit3,
  Minus,
  Search,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import {
  ExportPresetId,
  MemberRole,
  MemberStatus,
  TeamMember,
} from '../types/studio';
import {
  EXPORT_PRESETS,
  formatRelativeDate,
  initialsOf,
} from '../lib/defaults';

interface TeamViewProps {
  team: TeamMember[];
  activeOperator: string;
  onAddMember: (member: Omit<TeamMember, 'id' | 'jobsProcessed' | 'lastActive'>) => void;
  onUpdateMember: (id: string, patch: Partial<TeamMember>) => void;
  onDeleteMember: (id: string) => void;
  onSetActiveOperator: (name: string) => void;
}

const PERMISSION_ROWS: Array<{
  capability: string;
  owner: boolean;
  editor: boolean;
  reviewer: boolean;
}> = [
  { capability: 'Process & export clean MP4 videos', owner: true, editor: true, reviewer: false },
  { capability: 'Manual star tap-to-remove corrections', owner: true, editor: true, reviewer: false },
  { capability: 'Customize MP4 bitrate & codec presets', owner: true, editor: true, reviewer: false },
  { capability: 'Inspect analytics & before/after previews', owner: true, editor: true, reviewer: true },
  { capability: 'Export CSV, JSON, HTML & PDF reports', owner: true, editor: true, reviewer: true },
  { capability: 'Configure integration payload previews', owner: true, editor: false, reviewer: false },
  { capability: 'Manage team members & role permissions', owner: true, editor: false, reviewer: false },
];

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const TeamView: React.FC<TeamViewProps> = ({
  team,
  activeOperator,
  onAddMember,
  onUpdateMember,
  onDeleteMember,
  onSetActiveOperator,
}) => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'All' | MemberStatus>('All');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<TeamMember | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<MemberRole>('Editor');
  const [status, setStatus] = useState<MemberStatus>('Active');
  const [defaultPreset, setDefaultPreset] = useState<ExportPresetId>('source');
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!modalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setModalOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [modalOpen]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return team.filter((m) => {
      if (statusFilter !== 'All' && m.status !== statusFilter) return false;
      if (q) {
        return (
          m.name.toLowerCase().includes(q) ||
          m.email.toLowerCase().includes(q) ||
          m.role.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [team, search, statusFilter]);

  const counts = useMemo(
    () => ({
      total: team.length,
      active: team.filter((m) => m.status === 'Active').length,
      invited: team.filter((m) => m.status === 'Invited').length,
    }),
    [team]
  );

  const openInviteModal = () => {
    setEditing(null);
    setName('');
    setEmail('');
    setRole('Editor');
    setStatus('Active');
    setDefaultPreset('source');
    setFormError(null);
    setModalOpen(true);
  };

  const openEditModal = (member: TeamMember) => {
    setEditing(member);
    setName(member.name);
    setEmail(member.email);
    setRole(member.role);
    setStatus(member.status);
    setDefaultPreset(member.defaultPreset);
    setFormError(null);
    setModalOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    const cleanEmail = email.trim().toLowerCase();
    if (cleanName.length < 2) {
      setFormError('Enter a full name (at least 2 characters).');
      return;
    }
    if (!EMAIL_RE.test(cleanEmail)) {
      setFormError('Enter a valid email address.');
      return;
    }
    const duplicate = team.some(
      (m) => m.email.toLowerCase() === cleanEmail && m.id !== editing?.id
    );
    if (duplicate) {
      setFormError('A team member with this email already exists.');
      return;
    }

    if (editing) {
      onUpdateMember(editing.id, {
        name: cleanName,
        email: cleanEmail,
        role,
        status,
        defaultPreset,
      });
    } else {
      onAddMember({
        name: cleanName,
        email: cleanEmail,
        role,
        status,
        defaultPreset,
      });
    }
    setModalOpen(false);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[var(--text-primary)]">
            Team & Access
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Local workspace operators, default MP4 presets, and role permissions stored in this browser.
          </p>
        </div>
        <button
          type="button"
          onClick={openInviteModal}
          className="w-full sm:w-auto min-h-[48px] sm:min-h-0 inline-flex items-center justify-center gap-2 rounded-lg bg-[var(--accent-amber-fill)] px-4 py-2.5 text-sm font-semibold text-[var(--accent-amber-ink)] hover:brightness-95 transition whitespace-nowrap shrink-0"
        >
          <UserPlus className="h-4 w-4" />
          Add Member
        </button>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-3 gap-2.5 sm:gap-4">
        <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-3 sm:px-4 sm:py-3.5 min-w-0">
          <div className="text-[11px] sm:text-xs text-[var(--text-muted)] truncate">Total Members</div>
          <div className="mt-1 font-mono text-xl sm:text-2xl font-semibold text-[var(--text-primary)] tabular-nums">
            {counts.total}
          </div>
        </div>
        <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-3 sm:px-4 sm:py-3.5 min-w-0">
          <div className="text-[11px] sm:text-xs text-[var(--text-muted)] truncate">Active</div>
          <div className="mt-1 font-mono text-xl sm:text-2xl font-semibold text-[var(--status-ok)] tabular-nums">
            {counts.active}
          </div>
        </div>
        <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-3 sm:px-4 sm:py-3.5 min-w-0">
          <div className="text-[11px] sm:text-xs text-[var(--text-muted)] truncate">Pending</div>
          <div className="mt-1 font-mono text-xl sm:text-2xl font-semibold text-[var(--accent-amber)] tabular-nums">
            {counts.invited}
          </div>
        </div>
      </div>

      {/* Members Table Card */}
      <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-[var(--border-hairline)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div
            className="grid grid-cols-3 sm:inline-flex w-full sm:w-auto self-stretch sm:self-start rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-0.5"
            role="tablist"
            aria-label="Member status filter"
          >
            {(['All', 'Active', 'Invited'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                role="tab"
                aria-selected={statusFilter === tab}
                onClick={() => setStatusFilter(tab)}
                className={`min-h-[48px] sm:min-h-0 px-3 py-1.5 text-xs font-medium rounded-md transition whitespace-nowrap shrink-0 flex items-center justify-center ${
                  statusFilter === tab
                    ? 'bg-[var(--accent-amber-soft)] text-[var(--accent-amber)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {tab}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="h-4 w-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, email, role"
              aria-label="Search team members"
              className="w-full min-h-[48px] sm:min-h-0 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] pl-9 pr-3 py-1.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-amber)]"
            />
          </div>
        </div>

        {/* Mobile Card List (phones) */}
        <div className="md:hidden divide-y divide-[var(--border-hairline)]">
          {filtered.map((member) => {
            const isActiveOp = member.name === activeOperator;
            return (
              <div key={member.id} className="p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`h-10 w-10 rounded-lg flex items-center justify-center text-xs font-semibold font-mono shrink-0 ${
                        member.role === 'Owner'
                          ? 'bg-[var(--accent-amber-soft)] text-[var(--accent-amber)]'
                          : 'bg-[var(--bg-elevated)] text-[var(--text-primary)]'
                      }`}
                    >
                      {initialsOf(member.name)}
                    </div>
                    <div className="min-w-0">
                      <div className="font-medium text-sm text-[var(--text-primary)] flex items-center gap-1.5">
                        <span className="truncate">{member.name}</span>
                        {isActiveOp && (
                          <span className="text-[11px] font-mono text-[var(--accent-amber)] shrink-0">
                            · Current
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-[var(--text-muted)] truncate">
                        {member.email}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateMember(member.id, {
                        status: member.status === 'Active' ? 'Invited' : 'Active',
                      })
                    }
                    className={`min-h-[44px] inline-flex items-center px-2.5 text-xs font-medium shrink-0 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] ${
                      member.status === 'Active'
                        ? 'text-[var(--status-ok)]'
                        : 'text-[var(--status-warn)]'
                    }`}
                  >
                    {member.status}
                  </button>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs">
                  <select
                    value={member.role}
                    aria-label={`Role for ${member.name}`}
                    onChange={(e) =>
                      onUpdateMember(member.id, { role: e.target.value as MemberRole })
                    }
                    className="w-full sm:w-auto min-h-[48px] rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--text-primary)]"
                  >
                    <option value="Owner">Owner</option>
                    <option value="Editor">Editor</option>
                    <option value="Reviewer">Reviewer</option>
                  </select>
                  <div className="font-mono text-[11px] text-[var(--text-muted)] tabular-nums">
                    {member.jobsProcessed} jobs · {formatRelativeDate(member.lastActive)}
                  </div>
                </div>

                <div className="flex flex-col gap-2">
                  {!isActiveOp && (
                    <button
                      type="button"
                      onClick={() => onSetActiveOperator(member.name)}
                      className="w-full min-h-[48px] inline-flex items-center justify-center rounded-lg border border-[var(--accent-amber)]/50 bg-[var(--accent-amber-soft)] px-4 py-2 text-sm font-medium text-[var(--accent-amber)]"
                    >
                      Set Active Operator
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => openEditModal(member)}
                    className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-4 py-2 text-sm font-medium text-[var(--text-primary)]"
                  >
                    <Edit3 className="h-4 w-4" />
                    Edit Member
                  </button>
                  {confirmDeleteId === member.id ? (
                    <div className="flex flex-col gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          onDeleteMember(member.id);
                          setConfirmDeleteId(null);
                        }}
                        className="w-full min-h-[48px] inline-flex items-center justify-center rounded-lg bg-[var(--status-err)]/15 px-4 py-2 text-sm font-semibold text-[var(--status-err)]"
                      >
                        Confirm Remove
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="w-full min-h-[48px] inline-flex items-center justify-center rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-4 py-2 text-sm font-medium text-[var(--text-secondary)]"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(member.id)}
                      disabled={team.length <= 1}
                      aria-label={`Remove ${member.name}`}
                      className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-4 py-2 text-sm font-medium text-[var(--text-secondary)] hover:text-[var(--status-err)] disabled:opacity-35"
                    >
                      <Trash2 className="h-4 w-4" />
                      Remove
                    </button>
                  )}
                </div>
              </div>
            );
          })}
          {filtered.length === 0 && (
            <div className="py-10 text-center text-sm text-[var(--text-muted)]">
              No team members match your filter.
            </div>
          )}
        </div>

        {/* Tablet & Desktop Table */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[760px]">
            <thead>
              <tr className="border-b border-[var(--border-hairline)] text-xs font-medium text-[var(--text-muted)]">
                <th className="py-3 pl-5 pr-3">Member</th>
                <th className="py-3 px-3">Role</th>
                <th className="py-3 px-3">Status</th>
                <th className="py-3 px-3">Default Preset</th>
                <th className="py-3 px-3">Jobs</th>
                <th className="py-3 px-3">Last Active</th>
                <th className="py-3 pl-2 pr-5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-hairline)] text-sm">
              {filtered.map((member) => {
                const isActiveOp = member.name === activeOperator;
                return (
                  <tr
                    key={member.id}
                    className="hover:bg-[var(--bg-elevated)]/60 transition-colors"
                  >
                    <td className="py-3.5 pl-5 pr-3">
                      <div className="flex items-center gap-3">
                        <div
                          className={`h-9 w-9 rounded-lg flex items-center justify-center text-xs font-semibold font-mono shrink-0 ${
                            member.role === 'Owner'
                              ? 'bg-[var(--accent-amber-soft)] text-[var(--accent-amber)]'
                              : 'bg-[var(--bg-elevated)] text-[var(--text-primary)]'
                          }`}
                        >
                          {initialsOf(member.name)}
                        </div>
                        <div className="min-w-0">
                          <div className="font-medium text-[var(--text-primary)] flex items-center gap-2">
                            <span className="truncate">{member.name}</span>
                            {isActiveOp && (
                              <span className="text-[11px] font-mono text-[var(--accent-amber)]">
                                · Current
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-[var(--text-muted)] truncate">
                            {member.email}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="py-3.5 px-3">
                      <select
                        value={member.role}
                        aria-label={`Role for ${member.name}`}
                        onChange={(e) =>
                          onUpdateMember(member.id, { role: e.target.value as MemberRole })
                        }
                        className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-amber)]"
                      >
                        <option value="Owner">Owner</option>
                        <option value="Editor">Editor</option>
                        <option value="Reviewer">Reviewer</option>
                      </select>
                    </td>
                    <td className="py-3.5 px-3 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateMember(member.id, {
                            status: member.status === 'Active' ? 'Invited' : 'Active',
                          })
                        }
                        className={`text-xs font-medium hover:underline underline-offset-2 ${
                          member.status === 'Active'
                            ? 'text-[var(--status-ok)]'
                            : 'text-[var(--status-warn)]'
                        }`}
                      >
                        {member.status}
                      </button>
                    </td>
                    <td className="py-3.5 px-3 text-xs text-[var(--text-secondary)] whitespace-nowrap">
                      {EXPORT_PRESETS[member.defaultPreset]?.label.replace(' MP4', '') ||
                        member.defaultPreset}
                    </td>
                    <td className="py-3.5 px-3 font-mono text-xs text-[var(--text-primary)] tabular-nums">
                      {member.jobsProcessed}
                    </td>
                    <td className="py-3.5 px-3 font-mono text-xs text-[var(--text-muted)] tabular-nums whitespace-nowrap">
                      {formatRelativeDate(member.lastActive)}
                    </td>
                    <td className="py-3.5 pl-2 pr-5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        {!isActiveOp && (
                          <button
                            type="button"
                            onClick={() => onSetActiveOperator(member.name)}
                            className="rounded-md px-2 py-1 text-xs font-medium text-[var(--accent-amber)] hover:bg-[var(--bg-canvas)] transition"
                          >
                            Use
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => openEditModal(member)}
                          aria-label={`Edit ${member.name}`}
                          className="rounded-md p-1.5 text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-canvas)] transition"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                        {confirmDeleteId === member.id ? (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                onDeleteMember(member.id);
                                setConfirmDeleteId(null);
                              }}
                              className="rounded-md px-2 py-1 text-xs font-semibold text-[var(--status-err)] bg-[var(--status-err)]/10 hover:bg-[var(--status-err)]/20 transition"
                            >
                              Remove
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="rounded-md px-2 py-1 text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(member.id)}
                            disabled={team.length <= 1}
                            aria-label={`Remove ${member.name}`}
                            className="rounded-md p-1.5 text-[var(--text-muted)] hover:text-[var(--status-err)] hover:bg-[var(--bg-canvas)] transition disabled:opacity-30 disabled:cursor-not-allowed"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-sm text-[var(--text-muted)]">
                    No team members match your filter.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Role Permission Matrix */}
      <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] overflow-hidden">
        <div className="px-5 py-4 border-b border-[var(--border-hairline)]">
          <h2 className="text-base font-semibold text-[var(--text-primary)]">
            Role Permission Matrix
          </h2>
          <p className="text-xs text-[var(--text-muted)] mt-0.5">
            Local workspace capabilities assigned by role
          </p>
        </div>
        {/* Mobile Card List (phones) */}
        <div className="md:hidden divide-y divide-[var(--border-hairline)]">
          {PERMISSION_ROWS.map((row) => (
            <div key={row.capability} className="p-4 space-y-2">
              <div className="text-sm font-medium text-[var(--text-primary)]">
                {row.capability}
              </div>
              <div className="grid grid-cols-3 gap-1.5 text-[11px]">
                {(['owner', 'editor', 'reviewer'] as const).map((r) => (
                  <div
                    key={r}
                    className="flex items-center justify-between gap-1 rounded-md bg-[var(--bg-canvas)] px-2 py-2 min-w-0"
                  >
                    <span className="capitalize text-[var(--text-muted)] truncate">{r}</span>
                    {row[r] ? (
                      <Check className="h-3.5 w-3.5 text-[var(--status-ok)] shrink-0" />
                    ) : (
                      <Minus className="h-3.5 w-3.5 text-[var(--text-muted)] opacity-40 shrink-0" />
                    )}
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>

        {/* Tablet & Desktop Table */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[540px]">
            <thead>
              <tr className="border-b border-[var(--border-hairline)] text-xs font-medium text-[var(--text-muted)]">
                <th className="py-3 pl-5 pr-3">Capability</th>
                <th className="py-3 px-4 text-center w-28">Owner</th>
                <th className="py-3 px-4 text-center w-28">Editor</th>
                <th className="py-3 pl-4 pr-5 text-center w-28">Reviewer</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-hairline)] text-sm">
              {PERMISSION_ROWS.map((row) => (
                <tr key={row.capability}>
                  <td className="py-3 pl-5 pr-3 text-[var(--text-secondary)]">
                    {row.capability}
                  </td>
                  {(['owner', 'editor', 'reviewer'] as const).map((r) => (
                    <td key={r} className="py-3 px-4 text-center">
                      {row[r] ? (
                        <Check className="h-4 w-4 text-[var(--status-ok)] mx-auto" />
                      ) : (
                        <Minus className="h-4 w-4 text-[var(--text-muted)] opacity-40 mx-auto" />
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Edit Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 sm:p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="member-modal-title"
        >
          <div className="w-full max-w-md max-h-[calc(100dvh-1.5rem)] overflow-y-auto rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] shadow-2xl">
            <div className="flex items-center justify-between px-4 sm:px-5 py-3.5 sm:py-4 border-b border-[var(--border-hairline)]">
              <h2
                id="member-modal-title"
                className="text-base font-semibold text-[var(--text-primary)]"
              >
                {editing ? 'Edit Team Member' : 'Add Team Member'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Close modal"
                className="inline-flex h-12 w-12 sm:h-8 sm:w-8 items-center justify-center rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] shrink-0"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="p-4 sm:p-5 space-y-4">
              {formError && (
                <div className="rounded-lg border border-[var(--status-err)]/40 bg-[var(--status-err)]/10 px-3 py-2 text-xs text-[var(--status-err)]">
                  {formError}
                </div>
              )}
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                  Full Name
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Alex Rivera"
                  className="w-full min-h-[48px] sm:min-h-0 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-amber)]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                  Email Address
                </label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="alex.rivera@studio.local"
                  className="w-full min-h-[48px] sm:min-h-0 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-amber)]"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                    Role
                  </label>
                  <select
                    value={role}
                    onChange={(e) => setRole(e.target.value as MemberRole)}
                    className="w-full min-h-[48px] sm:min-h-0 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-amber)]"
                  >
                    <option value="Owner">Owner</option>
                    <option value="Editor">Editor</option>
                    <option value="Reviewer">Reviewer</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                    Status
                  </label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as MemberStatus)}
                    className="w-full min-h-[48px] sm:min-h-0 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-amber)]"
                  >
                    <option value="Active">Active</option>
                    <option value="Invited">Invited</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                  Default MP4 Export Preset
                </label>
                <select
                  value={defaultPreset}
                  onChange={(e) => setDefaultPreset(e.target.value as ExportPresetId)}
                  className="w-full min-h-[48px] sm:min-h-0 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-amber)]"
                >
                  {Object.values(EXPORT_PRESETS).map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="pt-2 flex flex-col-reverse sm:flex-row items-stretch sm:items-center sm:justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="w-full sm:w-auto min-h-[48px] sm:min-h-0 inline-flex items-center justify-center rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-4 py-2 text-sm sm:text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="w-full sm:w-auto min-h-[48px] sm:min-h-0 inline-flex items-center justify-center rounded-lg bg-[var(--accent-amber-fill)] px-4 py-2 text-sm sm:text-xs font-semibold text-[var(--accent-amber-ink)] hover:brightness-95 transition"
                >
                  {editing ? 'Save Changes' : 'Add Member'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
