import React, { useMemo, useState } from 'react';
import {
  LogOut,
  Minus,
  Pencil,
  Plus,
  Search,
  ShoppingBag,
  X,
} from 'lucide-react';
import { formatCurrency } from '../lib/format';
import { FOOD_CATEGORIES, FoodCategory, FoodItemRecord } from '../types/models';
import { FoodThumbnail } from './FoodThumbnail';

interface FoodInventorySidebarProps {
  foodItems: FoodItemRecord[];
  loading: boolean;
  adminEmail: string;
  isHeadAdmin: boolean;
  onAddItem: () => void;
  onEditItem: (item: FoodItemRecord) => void;
  onSellItem: (item: FoodItemRecord) => void;
  onAdjustStock: (item: FoodItemRecord, delta: number) => Promise<void>;
  onSignOut: () => Promise<void>;
  onCloseMobile?: () => void;
}

export function FoodInventorySidebar({
  foodItems,
  loading,
  adminEmail,
  isHeadAdmin,
  onAddItem,
  onEditItem,
  onSellItem,
  onAdjustStock,
  onSignOut,
  onCloseMobile,
}: FoodInventorySidebarProps) {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<'All' | FoodCategory>('All');
  const [busyId, setBusyId] = useState<string | null>(null);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return foodItems.filter((item) => {
      if (category !== 'All' && item.category !== category) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.sku.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q)
      );
    });
  }, [foodItems, search, category]);

  const lowStockCount = useMemo(
    () => foodItems.filter((i) => i.stock <= i.lowStockThreshold).length,
    [foodItems]
  );

  async function handleStockDelta(item: FoodItemRecord, delta: number) {
    if (delta < 0 && item.stock <= 0) return;
    setBusyId(item.id);
    try {
      await onAdjustStock(item, delta);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <aside className="glass-panel-strong flex h-full w-full flex-col rounded-2xl shadow-2xl shadow-black/50">
      {/* Sticky header */}
      <div className="shrink-0 border-b border-white/10 p-4">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-white">Snacks &amp; Drinks</h2>
            <p className="text-xs text-slate-400 tabular-nums">
              {foodItems.length} items
              {lowStockCount > 0 ? (
                <>
                  <span className="mx-1.5" aria-hidden="true">·</span>
                  <span className="font-medium text-amber-300">
                    {lowStockCount} low stock
                  </span>
                </>
              ) : null}
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {isHeadAdmin ? (
              <button
                type="button"
                onClick={onAddItem}
                className="btn-glow-primary inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-medium text-white transition-opacity hover:opacity-95 whitespace-nowrap shrink-0"
              >
                <Plus className="h-3.5 w-3.5" />
                Add item
              </button>
            ) : null}
            {onCloseMobile ? (
              <button
                type="button"
                onClick={onCloseMobile}
                aria-label="Close inventory sidebar"
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-white/[0.05] text-slate-300 hover:bg-white/10"
              >
                <X className="h-4 w-4" />
              </button>
            ) : null}
          </div>
        </div>

        <div className="relative mt-3">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search menu or SKU…"
            className="glass-input w-full rounded-xl py-2 pl-8 pr-3 text-xs"
          />
        </div>

        <div className="thin-scroll mt-3 flex items-center gap-1 overflow-x-auto pb-0.5">
          {(['All', ...FOOD_CATEGORIES] as const).map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                category === cat
                  ? 'border border-violet-400/40 bg-violet-500/25 text-white'
                  : 'border border-transparent bg-white/[0.05] text-slate-400 hover:bg-white/10 hover:text-white'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      {/* Scrollable food items list */}
      <div className="thin-scroll flex-1 overflow-y-auto px-4 py-2">
        {loading ? (
          <div className="space-y-3 py-2">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-24 animate-pulse rounded-xl bg-white/[0.06]" />
            ))}
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-12 text-center">
            <p className="text-sm font-medium text-slate-200">
              {foodItems.length === 0 ? 'No items in inventory' : 'No matching items'}
            </p>
            <p className="mt-1 max-w-[220px] text-xs text-slate-400">
              {foodItems.length === 0
                ? 'Add snacks or drinks sold inside the establishment.'
                : 'Try adjusting your search or category filter.'}
            </p>
            {foodItems.length === 0 && isHeadAdmin ? (
              <button
                type="button"
                onClick={onAddItem}
                className="btn-glow-primary mt-4 rounded-xl px-3.5 py-2 text-xs font-medium text-white hover:opacity-95"
              >
                Add first item
              </button>
            ) : null}
          </div>
        ) : (
          <ul className="divide-y divide-white/[0.07]">
            {filteredItems.map((item) => {
              const isOut = item.stock === 0;
              const isLow = item.stock > 0 && item.stock <= item.lowStockThreshold;
              const isBusy = busyId === item.id;

              return (
                <li key={item.id} className="py-3 first:pt-2 last:pb-2">
                  <div className="flex items-start gap-3">
                    <FoodThumbnail
                      src={item.imageUrl}
                      alt={item.name}
                      category={item.category}
                      className="h-12 w-12"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <p className="truncate text-sm font-medium text-white">
                          {item.name}
                        </p>
                        <span className="font-mono text-xs font-semibold text-emerald-300 tabular-nums shrink-0">
                          {formatCurrency(item.price)}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs text-slate-400">
                        <span>{item.category}</span>
                        <span className="mx-1" aria-hidden="true">·</span>
                        <span>{item.sku}</span>
                      </p>

                      <div className="mt-2.5 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                          <div className="inline-flex items-center rounded-lg border border-white/15 bg-white/[0.05]">
                            <button
                              type="button"
                              aria-label={`Decrease stock for ${item.name}`}
                              disabled={isBusy || isOut}
                              onClick={() => handleStockDelta(item, -1)}
                              className="flex h-7 w-7 items-center justify-center text-slate-300 transition-colors hover:bg-white/10 disabled:opacity-40"
                            >
                              <Minus className="h-3 w-3" />
                            </button>
                            <span
                              className={`min-w-[2.1rem] px-1 text-center font-mono text-xs font-semibold tabular-nums ${
                                isOut
                                  ? 'text-rose-300'
                                  : isLow
                                  ? 'text-amber-300'
                                  : 'text-white'
                              }`}
                            >
                              {item.stock}
                            </span>
                            <button
                              type="button"
                              aria-label={`Increase stock for ${item.name}`}
                              disabled={isBusy}
                              onClick={() => handleStockDelta(item, 1)}
                              className="flex h-7 w-7 items-center justify-center text-slate-300 transition-colors hover:bg-white/10 disabled:opacity-40"
                            >
                              <Plus className="h-3 w-3" />
                            </button>
                          </div>
                          {isOut ? (
                            <span className="text-[11px] font-medium text-rose-300 whitespace-nowrap">
                              Out
                            </span>
                          ) : isLow ? (
                            <span className="text-[11px] font-medium text-amber-300 whitespace-nowrap">
                              Low
                            </span>
                          ) : null}
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          {isHeadAdmin ? (
                            <button
                              type="button"
                              onClick={() => onEditItem(item)}
                              aria-label={`Edit ${item.name}`}
                              className="flex h-7 w-7 items-center justify-center rounded-lg border border-white/10 bg-white/[0.04] text-slate-300 hover:bg-white/10 hover:text-white"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                          ) : null}
                          <button
                            type="button"
                            disabled={isOut}
                            onClick={() => onSellItem(item)}
                            className="inline-flex h-7 items-center gap-1 rounded-lg border border-violet-400/35 bg-violet-500/25 px-2.5 text-xs font-medium text-violet-100 transition-colors hover:bg-violet-500/35 disabled:cursor-not-allowed disabled:border-white/10 disabled:bg-white/[0.04] disabled:text-slate-500 whitespace-nowrap"
                          >
                            <ShoppingBag className="h-3 w-3" />
                            Sell
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {/* Footer */}
      <div className="shrink-0 border-t border-white/10 px-4 py-3">
        <div className="flex items-center justify-between gap-2">
          <p className="truncate text-xs text-slate-400" title={adminEmail}>
            {adminEmail}
          </p>
          <button
            type="button"
            onClick={onSignOut}
            className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-slate-300 transition-colors hover:bg-white/10 hover:text-white whitespace-nowrap shrink-0"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign out
          </button>
        </div>
      </div>
    </aside>
  );
}
