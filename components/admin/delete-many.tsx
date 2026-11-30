'use client';
import { useMemo, useState } from 'react';
import { ActionForm } from './action-form';
import { inputCls, labelCls } from './ui';
import type { AdminResult } from '@/lib/admin/types';

type Action = (prev: AdminResult, fd: FormData) => Promise<AdminResult>;
export type DeleteItem = { id: string; name: string; hint?: string };

/** Delete one item (inside its own editor). The database refuses anything still in use and says why. */
export function DeleteOne({ action, id, noun, name, next }: { action: Action; id: string; noun: string; name: string; next?: string }) {
  return (
    <div className="mt-4 border-t border-line pt-3">
      <ActionForm action={action} submitLabel={`Delete this ${noun}`} pendingLabel="Deleting…" variant="danger" confirm={`Permanently delete “${name}”? This cannot be undone.`}>
        <input type="hidden" name="ids" value={id} />
        <input type="hidden" name="confirm" value="yes" />
        {next && <input type="hidden" name="next" value={next} />}
        <p className="text-xs text-muted">Permanent. Anything still using it is protected: you will be told what to change first.</p>
      </ActionForm>
    </div>
  );
}

/** Tick several items and delete them together. */
export function DeleteMany({ action, items, noun }: { action: Action; items: DeleteItem[]; noun: string }) {
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [q, setQ] = useState('');
  const shown = useMemo(() => items.filter((i) => !q.trim() || i.name.toLowerCase().includes(q.trim().toLowerCase()) || (i.hint ?? '').toLowerCase().includes(q.trim().toLowerCase())), [items, q]);
  const chosen = items.filter((i) => sel.has(i.id));
  const allShown = shown.length > 0 && shown.every((i) => sel.has(i.id));
  const toggle = (id: string) => setSel((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  return (
    <details className="mt-4 rounded-lg border border-line bg-sand/30 p-3">
      <summary className="min-h-11 cursor-pointer py-2 font-semibold">Delete several {noun}s…</summary>
      <div className="mt-2">
        <label htmlFor={`dm-q-${noun}`} className={labelCls}>Find {noun}s</label>
        <input id={`dm-q-${noun}`} value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Type to filter`} className={`${inputCls} max-w-sm`} />
        <label className="mt-3 flex min-h-11 items-center gap-2 text-sm font-semibold"><input type="checkbox" checked={allShown} onChange={() => setSel((s) => { const n = new Set(s); for (const i of shown) { if (allShown) n.delete(i.id); else n.add(i.id); } return n; })} className="size-5 accent-ink" />Select all {shown.length} shown</label>
        <div className="max-h-72 overflow-y-auto rounded border border-line bg-paper px-3" role="group" aria-label={`${noun}s`} tabIndex={0}><ul>
          {shown.map((i) => (<li key={i.id}><label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" checked={sel.has(i.id)} onChange={() => toggle(i.id)} className="size-5 accent-ink" />{i.name}{i.hint && <span className="text-muted"> · {i.hint}</span>}</label></li>))}
          {shown.length === 0 && <li className="py-3 text-sm text-muted">Nothing matches.</li>}
        </ul></div>
        <ActionForm action={action} submitLabel={`Delete ${chosen.length} selected`} pendingLabel="Deleting…" variant="danger" confirm={`Permanently delete ${chosen.length} ${noun}${chosen.length === 1 ? '' : 's'}? This cannot be undone.`}>
          {chosen.map((i) => <input key={i.id} type="hidden" name="ids" value={i.id} />)}
          <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" name="confirm" value="yes" className="size-5 accent-ink" />Yes, delete permanently</label>
          <p className="text-xs text-muted" aria-live="polite">{chosen.length === 0 ? `Tick the ${noun}s to delete.` : `${chosen.length} selected. Anything still in use is kept and you are told why.`}</p>
        </ActionForm>
      </div>
    </details>
  );
}
