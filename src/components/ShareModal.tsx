import { useEffect, useState } from 'react';
import { X, Copy, Check, Globe, Lock, UserPlus, Trash2, Users } from 'lucide-react';
import type { Collaborator, TierList } from '../types';
import {
  fetchCollaborators,
  inviteCollaborator,
  removeCollaborator,
  updateListMeta,
} from '../lib/storage';
import { isSupabaseConfigured } from '../lib/supabase';
import { generateShareCode } from '../lib/sampleData';

interface ShareModalProps {
  isOpen: boolean;
  onClose: () => void;
  list: TierList | null;
  isOwner: boolean;
  isCloud: boolean;
  onListUpdated: (patch: Partial<TierList>) => void;
}

export function ShareModal({
  isOpen,
  onClose,
  list,
  isOwner,
  isCloud,
  onListUpdated,
}: ShareModalProps) {
  const [copiedType, setCopiedType] = useState<'edit' | 'view' | null>(null);
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<'editor' | 'viewer'>('editor');
  const [collaborators, setCollaborators] = useState<Collaborator[]>([]);
  const [statusMsg, setStatusMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [inviting, setInviting] = useState(false);

  useEffect(() => {
    if (!isOpen || !list || !isCloud || !isSupabaseConfigured) return;
    fetchCollaborators(list.id).then(setCollaborators);
  }, [isOpen, list, isCloud]);

  if (!isOpen || !list) return null;

  const baseUrl = `${window.location.origin}${window.location.pathname}`;
  const editLink = `${baseUrl}#/list/${list.id}?share=${list.share_code}`;
  const viewLink = `${baseUrl}#/list/${list.id}`;

  const copyLink = async (link: string, type: 'edit' | 'view') => {
    await navigator.clipboard.writeText(link);
    setCopiedType(type);
    setTimeout(() => setCopiedType(null), 1800);
  };

  const togglePublic = async () => {
    const next = !list.is_public;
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
    if (!confirm('Reset the edit link? Anyone using the current link will lose access.')) return;
    const share_code = generateShareCode();
    try {
      await updateListMeta(list.id, { share_code }, isCloud);
      onListUpdated({ share_code });
      setStatusMsg({ type: 'ok', text: 'Edit link reset. Send the new link to friends who should keep access.' });
    } catch (err) {
      setStatusMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Could not reset the edit link.',
      });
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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="relative w-full max-w-lg rounded-2xl border border-zinc-800 bg-zinc-900 p-6 shadow-2xl">
        <button
          onClick={onClose}
          className="absolute top-4 right-4 rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
        >
          <X className="h-5 w-5" />
        </button>

        <div className="mb-5">
          <h2 className="text-xl font-bold text-white">Share & Collaborate</h2>
          <p className="mt-1 text-sm text-zinc-400">
            Let friends edit with a link—no login needed—or invite their signed-in account.
          </p>
        </div>

        {/* Shareable Edit Link */}
        <div className="space-y-4">
          {!isCloud ? (
            <p className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-3.5 text-sm text-amber-200">
              This list is saved only in this browser, so its links would not work for anyone else. Sign
              in, then create a new list to share it with friends.
            </p>
          ) : (
          <>
          <div className="rounded-xl border border-indigo-500/30 bg-indigo-500/5 p-3.5">
            <div className="mb-1.5 flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wide text-indigo-300">
                Shareable Edit Link (Guest or Signed-in)
              </span>
              <span className="rounded bg-indigo-500/20 px-1.5 py-0.5 text-[10px] font-medium text-indigo-200">
                Can edit
              </span>
            </div>
            <div className="flex gap-2">
              <input
                readOnly
                value={editLink}
                className="flex-1 rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 font-mono text-xs text-zinc-300 outline-none"
              />
              <button
                onClick={() => copyLink(editLink, 'edit')}
                className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-2 text-xs font-semibold text-white transition hover:bg-indigo-500"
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
            {isOwner && (
              <button
                onClick={resetEditLink}
                className="mt-2 text-[11px] text-zinc-400 underline-offset-2 hover:text-zinc-200 hover:underline"
              >
                Reset link (cuts off everyone using the current one)
              </button>
            )}
          </div>

          {/* Public View Link */}
          <div className="rounded-xl border border-zinc-800 bg-zinc-950/60 p-3.5">
            <div className="mb-2 flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-medium text-zinc-200">
                {list.is_public ? (
                  <Globe className="h-4 w-4 text-emerald-400" />
                ) : (
                  <Lock className="h-4 w-4 text-zinc-500" />
                )}
                <span>{list.is_public ? 'Public Read-Only Link' : 'Private List'}</span>
              </div>
              {isOwner && (
                <button
                  onClick={togglePublic}
                  className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                    list.is_public
                      ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                      : 'border-zinc-700 bg-zinc-800 text-zinc-300 hover:bg-zinc-700'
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
                  className="flex-1 rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 font-mono text-xs text-zinc-300 outline-none"
                />
                <button
                  onClick={() => copyLink(viewLink, 'view')}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-2 text-xs font-semibold text-zinc-200 hover:bg-zinc-700"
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
            <div className="rounded-xl border border-zinc-800 bg-zinc-950/60 p-3.5">
              <div className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-zinc-400">
                <Users className="h-3.5 w-3.5" />
                Invite by Account Email
              </div>
              <p className="mb-2 text-[11px] text-zinc-500">
                They need to have signed in to SilverList once. If they haven't, send them the edit link instead.
              </p>
              <form onSubmit={handleInvite} className="flex gap-2">
                <input
                  type="email"
                  required
                  placeholder="friend@gmail.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="flex-1 rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs text-zinc-100 placeholder:text-zinc-500 outline-none focus:border-indigo-500"
                />
                <select
                  value={role}
                  onChange={(e) => setRole(e.target.value as 'editor' | 'viewer')}
                  className="rounded-lg border border-zinc-700 bg-zinc-900 px-2 py-2 text-xs text-zinc-200 outline-none"
                >
                  <option value="editor">Editor</option>
                  <option value="viewer">Viewer</option>
                </select>
                <button
                  type="submit"
                  disabled={inviting}
                  className="inline-flex items-center gap-1 rounded-lg bg-zinc-100 px-3 py-2 text-xs font-semibold text-zinc-900 hover:bg-white disabled:opacity-50"
                >
                  <UserPlus className="h-3.5 w-3.5" />
                  Add
                </button>
              </form>

              {statusMsg && (
                <p
                  className={`mt-2 text-xs ${
                    statusMsg.type === 'ok' ? 'text-emerald-400' : 'text-rose-400'
                  }`}
                >
                  {statusMsg.text}
                </p>
              )}

              {collaborators.length > 0 && (
                <ul className="mt-3 space-y-1.5">
                  {collaborators.map((c) => (
                    <li
                      key={c.id}
                      className="flex items-center justify-between rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-xs"
                    >
                      <span className="text-zinc-200">{c.email ?? c.user_id}</span>
                      <div className="flex items-center gap-2">
                        <span className="rounded bg-zinc-800 px-1.5 py-0.5 text-[10px] uppercase text-zinc-400">
                          {c.role}
                        </span>
                        <button
                          onClick={() => handleRemoveCollaborator(c.id)}
                          className="text-zinc-500 hover:text-rose-400"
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
        </div>
      </div>
    </div>
  );
}
