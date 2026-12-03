import React, { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { portalApi, type PortalItem } from '../../lib/portalApi';

/** Type-ahead product-code picker backed by the CRM Item Master. */
export const ProductPicker: React.FC<{ selected?: PortalItem | null; onSelect: (item: PortalItem) => void }> = ({ selected, onSelect }) => {
  const [text, setText] = useState(selected?.itemCode || '');
  const [debounced, setDebounced] = useState('');
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const t = setTimeout(() => setDebounced(text.trim()), 250);
    return () => clearTimeout(t);
  }, [text]);

  useEffect(() => {
    const close = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);

  const { data: items = [], isFetching } = useQuery({
    queryKey: ['portal-items', debounced],
    queryFn: () => portalApi.items(debounced),
    enabled: open,
    staleTime: 60_000,
  });

  return (
    <div ref={box} className="relative">
      <input
        className="glass-input"
        placeholder="Search product code"
        aria-label="Select product code"
        value={text}
        onFocus={() => setOpen(true)}
        onChange={(e) => { setText(e.target.value); setOpen(true); }}
      />
      {open && (
        <ul className="absolute z-30 mt-1 w-[min(32rem,90vw)] max-h-64 overflow-auto bg-white border border-slate-200 rounded-xl shadow-lg" role="listbox">
          {isFetching && <li className="px-3 py-2 text-xs text-slate-500">Searching…</li>}
          {!isFetching && items.length === 0 && <li className="px-3 py-2 text-xs text-slate-500">No matching products</li>}
          {items.map((it) => (
            <li key={it.id} role="option" aria-selected={selected?.id === it.id}>
              <button type="button" className="w-full text-left px-3 py-2 hover:bg-emerald-50"
                onClick={() => { onSelect(it); setText(it.itemCode); setOpen(false); }}>
                <span className="text-sm font-semibold text-slate-900">{it.itemCode}</span>
                <span className="block text-xs text-slate-500 truncate">{it.productName ? `${it.productName} — ` : ''}{it.description}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};
