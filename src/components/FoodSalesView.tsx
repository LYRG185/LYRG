import React from 'react';
import { Plus, ShoppingBag } from 'lucide-react';
import { formatCurrency } from '../lib/format';
import { FoodItemRecord, FoodOrderRecord } from '../types/models';
import { FoodThumbnail } from './FoodThumbnail';

interface FoodSalesViewProps {
  foodItems: FoodItemRecord[];
  foodOrders: FoodOrderRecord[];
  isHeadAdmin: boolean;
  onAddItem: () => void;
  onEditItem: (item: FoodItemRecord) => void;
  onSellItem: (item: FoodItemRecord) => void;
  onRecordGeneralSale: () => void;
}

export function FoodSalesView({
  foodItems,
  foodOrders,
  isHeadAdmin,
  onAddItem,
  onEditItem,
  onSellItem,
  onRecordGeneralSale,
}: FoodSalesViewProps) {
  const totalRevenue = foodOrders.reduce((sum, o) => sum + o.totalAmount, 0);
  const roomRevenue = foodOrders
    .filter((o) => o.chargeType === 'room')
    .reduce((sum, o) => sum + o.totalAmount, 0);
  const counterRevenue = totalRevenue - roomRevenue;

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-semibold text-white">Snacks &amp; Drinks Sales</h2>
          <p className="text-xs text-slate-400 tabular-nums">
            Total {formatCurrency(totalRevenue)} · Room charges {formatCurrency(roomRevenue)} · Counter {formatCurrency(counterRevenue)}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {isHeadAdmin ? (
            <button
              type="button"
              onClick={onAddItem}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.05] px-3.5 py-2 text-xs font-medium text-white hover:bg-white/10 whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" />
              Add item
            </button>
          ) : null}
          <button
            type="button"
            onClick={onRecordGeneralSale}
            className="btn-glow-primary inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold text-white hover:opacity-95 whitespace-nowrap"
          >
            <ShoppingBag className="h-3.5 w-3.5" />
            Record sale
          </button>
        </div>
      </div>

      {/* Catalog stock table */}
      <div className="glass-panel overflow-hidden rounded-2xl">
        <div className="border-b border-white/10 px-5 py-3.5">
          <h3 className="text-sm font-semibold text-white">Snacks &amp; Drinks catalog</h3>
        </div>
        {foodItems.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-400">No snacks or drinks added yet.</div>
        ) : (
          <div className="thin-scroll overflow-x-auto">
            <table className="w-full min-w-[600px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-white/10 bg-white/[0.03] text-xs font-medium text-slate-400">
                  <th className="px-5 py-3">Item</th>
                  <th className="px-4 py-3">Category</th>
                  <th className="px-4 py-3">SKU</th>
                  <th className="px-4 py-3 text-right">Price</th>
                  <th className="px-4 py-3 text-right">Stock</th>
                  <th className="px-5 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {foodItems.map((item) => {
                  const isOut = item.stock === 0;
                  const isLow = item.stock > 0 && item.stock <= item.lowStockThreshold;
                  return (
                    <tr key={item.id} className="hover:bg-white/[0.04]">
                      <td className="px-5 py-3">
                        <div className="flex items-center gap-3">
                          <FoodThumbnail
                            src={item.imageUrl}
                            alt={item.name}
                            category={item.category}
                            className="h-9 w-9"
                          />
                          <div>
                            <p className="font-medium text-white">{item.name}</p>
                            <p className="text-xs text-slate-400">per {item.unit}</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-300">{item.category}</td>
                      <td className="px-4 py-3 font-mono text-xs text-slate-400">{item.sku}</td>
                      <td className="px-4 py-3 text-right font-mono text-xs text-white tabular-nums">
                        {formatCurrency(item.price)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs tabular-nums">
                        <span
                          className={
                            isOut
                              ? 'font-semibold text-rose-300'
                              : isLow
                              ? 'font-semibold text-amber-300'
                              : 'text-emerald-300'
                          }
                        >
                          {item.stock}
                        </span>
                      </td>
                      <td className="px-5 py-3 text-right whitespace-nowrap">
                        {isHeadAdmin ? (
                          <button
                            type="button"
                            onClick={() => onEditItem(item)}
                            className="mr-3 text-xs font-medium text-slate-300 hover:text-white hover:underline"
                          >
                            Edit
                          </button>
                        ) : null}
                        <button
                          type="button"
                          disabled={isOut}
                          onClick={() => onSellItem(item)}
                          className="text-xs font-semibold text-violet-300 hover:text-violet-200 hover:underline disabled:text-slate-600"
                        >
                          Sell
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Orders log */}
      <div className="glass-panel overflow-hidden rounded-2xl">
        <div className="border-b border-white/10 px-5 py-3.5">
          <h3 className="text-sm font-semibold text-white">Recent food sales ledger</h3>
        </div>
        {foodOrders.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-400">
            Sales recorded from the snacks &amp; drinks sidebar will appear here.
          </div>
        ) : (
          <div className="thin-scroll overflow-x-auto">
            <table className="w-full min-w-[540px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-white/10 bg-white/[0.03] text-xs font-medium text-slate-400">
                  <th className="px-5 py-3">Item</th>
                  <th className="px-4 py-3">Destination</th>
                  <th className="px-4 py-3 text-right">Qty</th>
                  <th className="px-4 py-3 text-right">Unit price</th>
                  <th className="px-4 py-3 text-right">Total</th>
                  <th className="px-5 py-3 text-right">Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {foodOrders.map((o) => {
                  const when = o.createdAt
                    ? o.createdAt.toDate().toLocaleString('en-US', {
                        month: 'short',
                        day: 'numeric',
                        hour: 'numeric',
                        minute: '2-digit',
                      })
                    : 'Just now';
                  return (
                    <tr key={o.id} className="hover:bg-white/[0.04]">
                      <td className="px-5 py-3 font-medium text-white">{o.foodItemName}</td>
                      <td className="px-4 py-3 text-xs text-slate-300">
                        {o.chargeType === 'room' ? `Room ${o.roomNumber}` : 'Walk-in counter'}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs tabular-nums text-slate-200">
                        {o.quantity}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs tabular-nums text-slate-300">
                        {formatCurrency(o.unitPrice)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs font-semibold tabular-nums text-emerald-300">
                        {formatCurrency(o.totalAmount)}
                      </td>
                      <td className="px-5 py-3 text-right text-xs text-slate-400 whitespace-nowrap">
                        {when}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
