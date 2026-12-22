import { useEffect, useState } from 'react';
import { m } from 'framer-motion';
import {
  X,
  Copy,
  Check,
  Globe,
  Lock,
  UserPlus,
  Trash2,
  Users,
  UploadCloud,
  LogIn,
  Loader2,
  AlertTriangle,
} from 'lucide-react';
import type { Collaborator, TierList } from '../types';
import {
  fetchCollaborators,
  fetchShareCode,
  inviteCollaborator,
  removeCollaborator,
  resetShareCode,
  updateListMeta,
} from '../lib/storage';
import { isSupabaseConfigured } from '../lib/supabase';
import { dialogProps } from '../lib/dialogProps';

interface ShareModalProps {
  isOpen: boolean;
  onClose: () => void;
  list: TierList | null;
  isOwner: boolean;
  isCloud: boolean;
  readOnly: boolean;
  shareCodeFromUrl?: string | null;
  isSignedIn: boolean;
  onOpenAuth: () => void;
  onUploadLocalList: () => Promise<void>;
  onListUpdated: (patch: Partial<TierList>) => void;
}

export function ShareModal({
  isOpen,
  onClose,
  list,
  isOwner,
  isCloud,
  readOnly,
  shareCodeFromUrl,
  isSignedIn,
  onOpenAuth,
  onUploadLocalList,
  onListUpdated,
}: ShareModalProps) {
  const [copiedType, setCopiedType] = useState<'edit' | 'view' | null>(null);
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<'editor' | 'viewer'>('editor');
  const [collaborators, setCollaborators] = useState<Collaborator[]>([]);
  const [statusMsg, setStatusMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [inviting, setInviting] = useState(false);
  const [uploadingLocal, setUploadingLocal] = useState(false);
  const [confirmingReset, setConfirmingReset] = useState(false);
  const [resettingLink, setResettingLink] = useState(false);
  const [shareCode, setShareCode] = useState<string | null>(null);
  const [loadingShareCode, setLoadingShareCode] = useState(false);
  const [shareCodeError, setShareCodeError] = useState<string | null>(null);

  const listId = list?.id ?? null;
  const localShareCode = list?.share_code ?? null;
  const shouldFetchShareCode = Boolean(isOpen && listId && isCloud && isOwner && isSupabaseConfigured);

  const shareSyncKey = `${isOpen}:${listId ?? ''}:${isCloud}:${isOwner}:${readOnly}:${localShareCode ?? ''}:${shareCodeFromUrl ?? ''}`;
  const [prevShareSyncKey, setPrevShareSyncKey] = useState('');
  if (prevShareSyncKey !== shareSyncKey) {
    setPrevShareSyncKey(shareSyncKey);
    setConfirmingReset(false);
    setStatusMsg(null);
    setShareCodeError(null);
    if (!isOpen || !listId) {
      setShareCode(null);
      setLoadingShareCode(false);
    } else if (!isCloud) {
      setShareCode(localShareCode);
      setLoadingShareCode(false);
    } else if (!isOwner) {
      setShareCode(!readOnly && shareCodeFromUrl ? shareCodeFromUrl : null);
      setLoadingShareCode(false);
    } else if (!isSupabaseConfigured) {
      setShareCode(null);
      setLoadingShareCode(false);
    } else {
      setLoadingShareCode(true);
    }
  }

  useEffect(() => {
    if (!shouldFetchShareCode || !listId) return;

    let cancelled = false;
    fetchShareCode(listId, true)
      .then((code) => {
        if (!cancelled) setShareCode(code);
      })
      .catch((err) => {
        if (!cancelled) {
          setShareCode(null);
          setShareCodeError(err instanceof Error ? err.message : 'Could not load the edit link.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingShareCode(false);
      });

    return () => {
      cancelled = true;
    };
  }, [shouldFetchShareCode, listId]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  useEffect(() => {
    if (!confirmingReset) return;
    const timer = window.setTimeout(() => setConfirmingReset(false), 4500);
    return () => window.clearTimeout(timer);
  }, [confirmingReset]);

  useEffect(() => {
    if (!isOpen || !list || !isCloud || !isSupabaseConfigured || !isOwner) return;
    fetchCollaborators(list.id).then(setCollaborators);
  }, [isOpen, list, isCloud, isOwner]);

  if (!isOpen || !list) return null;

  const baseUrl = `${window.location.origin}${window.location.pathname}`;
  const editLink = shareCode ? `${baseUrl}#/list/${list.id}?share=${shareCode}` : '';
  const viewLink = `${baseUrl}#/list/${list.id}`;

  const copyLink = async (link: string, type: 'edit' | 'view') => {
    await navigator.clipboard.writeText(link);
    setCopiedType(type);
    setTimeout(() => setCopiedType(null), 1800);
  };

  const togglePublic = async () => {
    const next = !list.is_public;
    setStatusMsg(null);
    try {
      await updateListMeta(list.id, { is_public: next }, isCloud);
      onListUpdated({ is_public: next });
    } catch (err) {
      setStatusMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to update visibility.',
      });
    }
  };

  const resetEditLink = async () => {
    setResettingLink(true);
    try {
      const newCode = await resetShareCode(list.id, isCloud);
      setShareCode(newCode);
      if (!isCloud) {
        onListUpdated({ share_code: newCode });
      }
      setConfirmingReset(false);
      setStatusMsg({
        type: 'ok',
        text: 'Edit link reset. Send the new link to friends who should keep access.',
      });
    } catch (err) {
      setStatusMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Could not reset the edit link.',
      });
    } finally {
      setResettingLink(false);
    }
  };

  const handleUploadClick = async () => {
    setUploadingLocal(true);
    setStatusMsg(null);
    try {
      await onUploadLocalList();
    } catch (err) {
      setStatusMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to upload list to your account.',
      });
    } finally {
      setUploadingLocal(false);
    }
  };

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return;
    setInviting(true);
    setStatusMsg(null);
    try {
      await inviteCollaborator(list.id, email, role);
      setEmail('');
      setStatusMsg({ type: 'ok', text: 'Collaborator added!' });
      const updated = await fetchCollaborators(list.id);
      setCollaborators(updated);
    } catch (err) {
      setStatusMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Could not invite collaborator.',
      });
    } finally {
      setInviting(false);
    }
  };

  const handleRemoveCollaborator = async (id: string) => {
    await removeCollaborator(id);
    setCollaborators((prev) => prev.filter((c) => c.id !== id));
  };

  return (
    <m.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.16 }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <m.div
        initial={{ opacity: 0, scale: 0.94, y: 14 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ type: 'spring', stiffness: 420, damping: 30 }}
        className="manga-panel silver-top-hairline relative max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-xl p-6"
        onClick={(e) => e.stopPropagation()}
        {...dialogProps('Share list')}
      >
        <button
          type="button"
          onClick={onClose}
          className="absolute top-4 right-4 rounded-lg p-1.5 text-slate-400 transition hover:bg-white/10 hover:text-white"
          aria-label="Close"
        >
          <X className="h-5 w-5" />
        </button>

        <div className="mb-5">
          <h2
            style={{ fontFamily: 'var(--font-display)' }}
            className="text-xl font-black uppercase tracking-tight text-white"
          >
            {readOnly ? 'Share List' : 'Share & Collaborate'}
          </h2>
          <p className="mt-1 text-sm text-slate-400">
            {readOnly
              ? 'You have view-only access to this list. Copy the public link below to share it.'
              : 'Let friends edit with a link—no login needed—or invite their signed-in account.'}
          </p>
        </div>

        <div className="space-y-4">
          {!isCloud ? (
            <div className="space-y-3 rounded-xl border border-amber-500/30 bg-amber-500/8 p-4">
              <p className="text-sm text-amber-100/95">
                {!isSupabaseConfigured
                  ? 'This list is saved only in this browser, so its links would not work for anyone else.'
                  : isSignedIn
                    ? 'This list is saved only in this browser. Upload it to your account to unlock live sync and shareable links.'
                    : 'This list is saved only in this browser, so its links would not work for anyone else. Sign in to upload it to your account and share it with friends.'}
              </p>
              {isSupabaseConfigured && (
                <div className="flex flex-wrap items-center gap-2">
                  {isSignedIn ? (
                    <button
                      type="button"
                      onClick={handleUploadClick}
                      disabled={uploadingLocal}
                      className="btn-silver inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-extrabold transition disabled:opacity-60"
                    >
                      {uploadingLocal ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <UploadCloud className="h-3.5 w-3.5" />
                      )}
                      {uploadingLocal ? 'Uploading...' : 'Upload to account'}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={onOpenAuth}
                      className="btn-silver inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-extrabold transition"
                    >
                      <LogIn className="h-3.5 w-3.5" />
                      Sign in to upload &amp; share
                    </button>
                  )}
                </div>
              )}
            </div>
          ) : (
            <>
              {/* Shareable Edit Link — visible to owners and guests holding a valid edit link */}
              {!readOnly && !isOwner && !editLink && (
                <div className="rounded-xl border border-white/[0.1] bg-[#060911]/75 p-3.5 text-xs text-slate-400">
                  Only the list owner can view or reset the shareable edit link.
                </div>
              )}
              {!readOnly && (isOwner || editLink) && (
                <div
                  className="rounded-xl border p-3.5"
                  style={{
                    borderColor: 'var(--sl-accent-border)',
                    backgroundColor: 'var(--sl-accent-bg)',
                  }}
                >
                  <div className="mb-1.5 flex items-center justify-between">
                    <span
                      className="text-xs font-bold uppercase tracking-wide"
                      style={{ color: 'var(--sl-accent-soft)' }}
                    >
                      Shareable Edit Link (Guest or Signed-in)
                    </span>
                  </div>
                  {loadingShareCode ? (
                    <div className="flex items-center gap-2 rounded-lg border border-white/12 bg-[#060911] px-3 py-2 text-xs text-slate-400">
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      Loading edit link...
                    </div>
                  ) : shareCodeError ? (
                    <p className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
                      {shareCodeError}
                    </p>
                  ) : (
                    <div className="flex gap-2">
                      <input
                        readOnly
                        value={editLink}
                        className="flex-1 rounded-lg border border-white/12 bg-[#060911] px-3 py-2 font-mono text-xs text-slate-200 outline-none"
                      />
                      <button
                        type="button"
                        disabled={!editLink}
                        onClick={() => copyLink(editLink, 'edit')}
                        className="btn-silver inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-extrabold transition disabled:opacity-50"
                      >
                        {copiedType === 'edit' ? (
                          <>
                            <Check className="h-3.5 w-3.5" /> Copied
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5" /> Copy
                          </>
                        )}
                      </button>
                    </div>
                  )}
                  {isOwner &&
                    (confirmingReset ? (
                      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-rose-500/45 bg-rose-500/12 px-3 py-2">
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-rose-200">
                          <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-rose-400" />
                          Cut off everyone using the current link?
                        </span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setConfirmingReset(false)}
                            disabled={resettingLink}
                            className="rounded-md px-2.5 py-1 text-[11px] font-semibold text-slate-300 transition hover:bg-white/10 hover:text-white disabled:opacity-50"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            onClick={resetEditLink}
                            disabled={resettingLink}
                            className="inline-flex items-center gap-1 rounded-md bg-rose-600 px-2.5 py-1 text-[11px] font-bold text-white transition hover:bg-rose-500 disabled:opacity-60"
                          >
                            {resettingLink && <Loader2 className="h-3 w-3 animate-spin" />}
                            Reset link
                          </button>
                        </div>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmingReset(true)}
                        className="mt-2 text-[11px] text-slate-300/80 underline-offset-2 hover:text-white hover:underline"
                      >
                        Reset link (cuts off everyone using the current one)
                      </button>
                    ))}
                </div>
              )}

              {/* Public View Link */}
              <div className="rounded-xl border border-white/[0.1] bg-[#060911]/75 p-3.5">
                <div className="mb-2 flex items-center justify-between">
                  <div className="flex items-center gap-2 text-sm font-semibold text-slate-200">
                    {list.is_public ? (
                      <Globe className="h-4 w-4 text-emerald-400" />
                    ) : (
                      <Lock className="h-4 w-4 text-slate-500" />
                    )}
                    <span>{list.is_public ? 'Public Read-Only Link' : 'Private List'}</span>
                  </div>
                  {isOwner && (
                    <button
                      type="button"
                      onClick={togglePublic}
                      className={`rounded-lg border px-2.5 py-1 text-xs font-semibold transition ${
                        list.is_public
                          ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                          : 'border-white/15 bg-white/[0.06] text-slate-200 hover:border-white/30 hover:bg-white/[0.12]'
                      }`}
                    >
                      {list.is_public ? 'Public' : 'Make Public'}
                    </button>
                  )}
                </div>
                {list.is_public && (
                  <div className="flex gap-2">
                    <input
                      readOnly
                      value={viewLink}
                      className="flex-1 rounded-lg border border-white/12 bg-[#0a0e18] px-3 py-2 font-mono text-xs text-slate-300 outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => copyLink(viewLink, 'view')}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/[0.07] px-3 py-2 text-xs font-semibold text-slate-100 transition hover:border-white/30 hover:bg-white/[0.14]"
                    >
                      {copiedType === 'view' ? (
                        <>
                          <Check className="h-3.5 w-3.5" /> Copied
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" /> Copy
                        </>
                      )}
                    </button>
                  </div>
                )}
              </div>
            </>
          )}

          {/* Account-Based Collaborator Invites */}
          {isCloud && isOwner && (
            <div className="rounded-xl border border-white/[0.1] bg-[#060911]/75 p-3.5">
              <div className="mb-2 flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-slate-400">
                <Users className="h-3.5 w-3.5" />
                Invite by Account Email
              </div>
              <p className="mb-2.5 text-[11px] text-slate-500">
                They need to have signed in to SilverList once. If they haven&rsquo;t, send them the edit link instead.
              </p>
              <form onSubmit={handleInvite} className="flex gap-2">
                <input
                  type="email"
                  required
                  placeholder="friend@gmail.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="flex-1 rounded-lg border border-white/12 bg-[#0a0e18] px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 outline-none transition focus:border-white/35"
                />
                <select
                  value={role}
                  onChange={(e) => setRole(e.target.value as 'editor' | 'viewer')}
                  className="rounded-lg border border-white/12 bg-[#0a0e18] px-2 py-2 text-xs text-slate-200 outline-none"
                >
                  <option value="editor">Editor</option>
                  <option value="viewer">Viewer</option>
                </select>
                <button
                  type="submit"
                  disabled={inviting}
                  className="btn-silver inline-flex items-center gap-1 rounded-lg px-3 py-2 text-xs font-extrabold transition disabled:opacity-50"
                >
                  <UserPlus className="h-3.5 w-3.5" />
                  Add
                </button>
              </form>

              {collaborators.length > 0 && (
                <ul className="mt-3 space-y-1.5">
                  {collaborators.map((c) => (
                    <li
                      key={c.id}
                      className="flex items-center justify-between rounded-lg border border-white/[0.08] bg-[#0a0e18] px-3 py-1.5 text-xs"
                    >
                      <span className="truncate text-slate-200">{c.email ?? c.user_id}</span>
                      <div className="flex shrink-0 items-center gap-2">
                        <span className="rounded bg-white/[0.07] px-1.5 py-0.5 text-[10px] font-semibold uppercase text-slate-400">
                          {c.role}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleRemoveCollaborator(c.id)}
                          className="text-slate-500 transition hover:text-rose-400"
                          title="Remove collaborator"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {statusMsg && (
            <p
              className={`text-xs font-medium ${
                statusMsg.type === 'ok' ? 'text-emerald-300' : 'text-rose-300'
              }`}
            >
              {statusMsg.text}
            </p>
          )}
        </div>
      </m.div>
    </m.div>
  );
}
