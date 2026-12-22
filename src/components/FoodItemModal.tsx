import React, { useEffect, useState } from 'react';
import { Trash2, X } from 'lucide-react';
import { GENERATED_FOOD_IMAGES } from '../lib/format';
import {
  FOOD_CATEGORIES,
  FoodCategory,
  FoodItemFormInput,
  FoodItemRecord,
} from '../types/models';

interface FoodItemModalProps {
  open: boolean;
  editingItem: FoodItemRecord | null;
  isHeadAdmin: boolean;
  onClose: () => void;
  onSubmit: (input: FoodItemFormInput, existingId?: string) => Promise<void>;
  onDelete: (itemId: string) => Promise<void>;
}

export function FoodItemModal({
  open,
  editingItem,
  isHeadAdmin,
  onClose,
  onSubmit,
  onDelete,
}: FoodItemModalProps) {
  const [name, setName] = useState('');
  const [category, setCategory] = useState<FoodCategory>('Snacks');
  const [unit, setUnit] = useState('serving');
  const [sku, setSku] = useState('');
  const [price, setPrice] = useState(5);
  const [stock, setStock] = useState(10);
  const [lowStockThreshold, setLowStockThreshold] = useState(5);
  const [imageUrl, setImageUrl] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setConfirmDelete(false);
    if (editingItem) {
      setName(editingItem.name);
      setCategory(editingItem.category);
      setUnit(editingItem.unit);
      setSku(editingItem.sku);
      setPrice(editingItem.price);
      setStock(editingItem.stock);
      setLowStockThreshold(editingItem.lowStockThreshold);
      setImageUrl(editingItem.imageUrl);
    } else {
      setName('');
      setCategory('Snacks');
      setUnit('serving');
      setSku('');
      setPrice(5);
      setStock(10);
      setLowStockThreshold(5);
      setImageUrl('');
    }
  }, [open, editingItem]);

  if (!open) return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!isHeadAdmin) {
      setError('Only the Head Admin can change snacks & drinks details or prices.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await onSubmit(
        { name, category, unit, sku, price, stock, lowStockThreshold, imageUrl },
        editingItem?.id
      );
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save food item.');
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete() {
    if (!editingItem) return;
    setBusy(true);
    setError(null);
    try {
      await onDelete(editingItem.id);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete item.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
      <div className="absolute inset-0" onClick={onClose} aria-hidden="true" />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={editingItem ? 'Edit food item' : 'Add food item'}
        className="glass-panel-strong relative w-full max-w-md rounded-2xl p-6 shadow-2xl shadow-black/60"
      >
        <div className="flex items-start justify-between gap-3">
          <h2 className="text-lg font-semibold text-white">
            {editingItem ? 'Edit food item' : 'Add food item'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-white/[0.05] text-slate-300 hover:bg-white/10"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {error ? (
          <div className="mt-4 rounded-xl border border-rose-400/35 bg-rose-500/15 px-3.5 py-2.5 text-xs font-medium text-rose-200">
            {error}
          </div>
        ) : null}

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-300">Item name</label>
            <input
              required
              type="text"
              maxLength={80}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., Bottled Iced Tea"
              className="glass-input mt-1 w-full rounded-xl px-3 py-2 text-sm"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-300">Category</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as FoodCategory)}
                className="glass-input mt-1 w-full rounded-xl px-3 py-2 text-sm text-white"
              >
                {FOOD_CATEGORIES.map((c) => (
                  <option key={c} value={c} className="bg-slate-900">
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300">SKU code</label>
              <input
                type="text"
                maxLength={24}
                value={sku}
                onChange={(e) => setSku(e.target.value)}
                placeholder="SN-003"
                className="glass-input mt-1 w-full rounded-xl px-3 py-2 font-mono text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-300">Price ($)</label>
              <input
                type="number"
                step="0.01"
                min={0}
                max={100000}
                disabled={!isHeadAdmin}
                value={price}
                onChange={(e) => setPrice(Number(e.target.value))}
                className="glass-input mt-1 w-full rounded-xl px-3 py-2 font-mono text-sm tabular-nums disabled:opacity-50"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300">Stock</label>
              <input
                type="number"
                min={0}
                max={100000}
                value={stock}
                onChange={(e) => setStock(Number(e.target.value))}
                className="glass-input mt-1 w-full rounded-xl px-3 py-2 font-mono text-sm tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300">Low alert</label>
              <input
                type="number"
                min={0}
                max={10000}
                value={lowStockThreshold}
                onChange={(e) => setLowStockThreshold(Number(e.target.value))}
                className="glass-input mt-1 w-full rounded-xl px-3 py-2 font-mono text-sm tabular-nums"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-300">Unit</label>
              <input
                required
                type="text"
                maxLength={24}
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                placeholder="pack, bottle, cup"
                className="glass-input mt-1 w-full rounded-xl px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300">Photo style</label>
              <select
                value={imageUrl}
                onChange={(e) => setImageUrl(e.target.value)}
                className="glass-input mt-1 w-full rounded-xl px-3 py-2 text-sm text-white"
              >
                <option value="" className="bg-slate-900">Category icon</option>
                {GENERATED_FOOD_IMAGES.map((img) => (
                  <option key={img.url} value={img.url} className="bg-slate-900">
                    {img.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 pt-2">
            {editingItem ? (
              confirmDelete ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleDelete}
                  className="rounded-xl bg-rose-600 px-3 py-2 text-xs font-medium text-white hover:bg-rose-500"
                >
                  Confirm delete
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  className="inline-flex items-center gap-1 rounded-xl border border-rose-400/30 bg-rose-500/10 px-3 py-2 text-xs font-medium text-rose-200 hover:bg-rose-500/20"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Delete
                </button>
              )
            ) : (
              <span />
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border border-white/15 bg-white/[0.04] px-4 py-2 text-sm font-medium text-slate-200 hover:bg-white/10"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:opacity-95 disabled:opacity-60"
              >
                {busy ? 'Saving…' : editingItem ? 'Save Item' : 'Add Item'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
