import React, { useState, useEffect, useMemo } from 'react';
import {
  Tag,
  Plus,
  CheckCircle,
  XCircle,
  Clock,
  AlertTriangle,
  History,
  Loader2,
  Power,
  Filter,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import {
  fetchMarketDiscounts,
  createMarketDiscount,
  updateMarketDiscount,
  MarketCoupon,
} from '../../services/marketplaceApi';
import type { MarketplaceItem, User } from '../../types';

interface MarketCouponsPanelProps {
  currentUser: User | null;
  activeSchoolId: string;
  activeSectorLabel?: string;
  availableCategories: string[];
  availableProducts: MarketplaceItem[];
}

export const MarketCouponsPanel: React.FC<MarketCouponsPanelProps> = ({
  currentUser,
  activeSchoolId,
  activeSectorLabel,
  availableCategories,
  availableProducts,
}) => {
  const [coupons, setCoupons] = useState<MarketCoupon[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [expandedActivityId, setExpandedActivityId] = useState<string | null>(null);
  const [filter, setFilter] = useState<'ALL' | 'ACTIVE' | 'EXPIRED' | 'INACTIVE'>('ALL');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [showCreateForm, setShowCreateForm] = useState(false);

  // Create form fields
  const [code, setCode] = useState('');
  const [description, setDescription] = useState('');
  const [type, setType] = useState<'PERCENTAGE' | 'FIXED'>('PERCENTAGE');
  const [value, setValue] = useState('10');
  const [minOrderAmount, setMinOrderAmount] = useState('0');
  const [maxDiscount, setMaxDiscount] = useState('');
  const [validFrom, setValidFrom] = useState('');
  const [expiresAt, setExpiresAt] = useState('');
  const [usageLimit, setUsageLimit] = useState('');
  const [selectedCategories, setSelectedCategories] = useState<string[]>([]);
  const [selectedProductIds, setSelectedProductIds] = useState<string[]>([]);

  const loadCoupons = async () => {
    setIsLoading(true);
    setErrorMsg(null);
    const res = await fetchMarketDiscounts(currentUser, activeSchoolId, { manage: true });
    if (res.success && Array.isArray(res.data)) {
      setCoupons(res.data);
    } else {
      setErrorMsg(res.error || 'Could not load coupon records.');
    }
    setIsLoading(false);
  };

  useEffect(() => {
    loadCoupons();
  }, [activeSchoolId, currentUser?.id]);

  const productNameMap = useMemo(() => {
    const map = new Map<string, string>();
    availableProducts.forEach((p) => map.set(p.id, p.title));
    return map;
  }, [availableProducts]);

  const stats = useMemo(() => {
    const now = Date.now();
    let active = 0;
    let expired = 0;
    let inactive = 0;
    let redemptions = 0;
    for (const c of coupons) {
      redemptions += Number(c.usedCount) || 0;
      const isExp = Boolean(c.isExpired || (c.expiresAt && new Date(c.expiresAt).getTime() < now));
      if (!c.isActive) inactive++;
      else if (isExp) expired++;
      else active++;
    }
    return { active, expired, inactive, redemptions };
  }, [coupons]);

  const filteredCoupons = useMemo(() => {
    const now = Date.now();
    return coupons.filter((c) => {
      const isExp = Boolean(c.isExpired || (c.expiresAt && new Date(c.expiresAt).getTime() < now));
      if (filter === 'ACTIVE') return c.isActive && !isExp;
      if (filter === 'EXPIRED') return isExp;
      if (filter === 'INACTIVE') return !c.isActive;
      return true;
    });
  }, [coupons, filter]);

  const toggleCategory = (cat: string) => {
    setSelectedCategories((prev) =>
      prev.includes(cat) ? prev.filter((c) => c !== cat) : [...prev, cat]
    );
  };

  const toggleProduct = (id: string) => {
    setSelectedProductIds((prev) =>
      prev.includes(id) ? prev.filter((p) => p !== id) : [...prev, id]
    );
  };

  const resetForm = () => {
    setCode('');
    setDescription('');
    setType('PERCENTAGE');
    setValue('10');
    setMinOrderAmount('0');
    setMaxDiscount('');
    setValidFrom('');
    setExpiresAt('');
    setUsageLimit('');
    setSelectedCategories([]);
    setSelectedProductIds([]);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    const numVal = Number(value);
    if (!code.trim() || Number.isNaN(numVal) || numVal <= 0) {
      setErrorMsg('Enter a valid coupon code and positive discount value.');
      return;
    }
    if (type === 'PERCENTAGE' && numVal > 90) {
      setErrorMsg('Percentage discounts cannot exceed 90%.');
      return;
    }
    if (validFrom && expiresAt && new Date(validFrom).getTime() > new Date(expiresAt).getTime()) {
      setErrorMsg('Start date cannot be after expiry date.');
      return;
    }

    setIsSubmitting(true);
    const res = await createMarketDiscount(
      {
        code: code.trim().toUpperCase(),
        description: description.trim() || undefined,
        type,
        value: numVal,
        minOrderAmount: Math.max(0, Number(minOrderAmount) || 0),
        maxDiscount: maxDiscount ? Math.max(0, Number(maxDiscount)) : undefined,
        validFrom: validFrom ? new Date(validFrom).toISOString() : undefined,
        expiresAt: expiresAt ? new Date(`${expiresAt}T23:59:59.999Z`).toISOString() : undefined,
        usageLimit: usageLimit ? Number(usageLimit) : null,
        applicableCategories: selectedCategories,
        applicableProductIds: selectedProductIds,
      },
      currentUser,
      activeSchoolId
    );
    setIsSubmitting(false);

    if (res.success) {
      setSuccessMsg(`Coupon ${res.data?.code || code.toUpperCase()} created and audited.`);
      resetForm();
      setShowCreateForm(false);
      await loadCoupons();
    } else {
      setErrorMsg(res.error || 'Failed to create coupon.');
    }
  };

  const handleToggleActive = async (coupon: MarketCoupon) => {
    setTogglingId(coupon.id);
    setErrorMsg(null);
    setSuccessMsg(null);
    const res = await updateMarketDiscount(
      coupon.id,
      { isActive: !coupon.isActive },
      currentUser,
      activeSchoolId
    );
    setTogglingId(null);
    if (res.success) {
      setSuccessMsg(
        `Coupon ${coupon.code} ${!coupon.isActive ? 'activated' : 'deactivated'}.`
      );
      await loadCoupons();
    } else {
      setErrorMsg(res.error || 'Failed to update coupon status.');
    }
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800">
        <div>
          <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Tag className="w-4 h-4 text-amber-500" />
            <span>Coupons & Promotions</span>
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {activeSectorLabel ? `${activeSectorLabel} • ` : ''}Server-validated discounts, limits, and full audit history.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowCreateForm((v) => !v)}
          className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-xs flex items-center gap-1.5 cursor-pointer transition self-start sm:self-auto"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>{showCreateForm ? 'Close Form' : 'New Coupon'}</span>
        </button>
      </div>

      {/* Notices */}
      {errorMsg && (
        <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-600 dark:text-rose-400 text-xs flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}
      {successMsg && (
        <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-700 dark:text-emerald-400 text-xs flex items-center gap-2">
          <CheckCircle className="w-4 h-4 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="p-4 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800">
          <p className="text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400">Active</p>
          <p className="text-2xl font-bold text-emerald-600 dark:text-emerald-400 mt-1">{stats.active}</p>
        </div>
        <div className="p-4 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800">
          <p className="text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400">Expired</p>
          <p className="text-2xl font-bold text-amber-600 dark:text-amber-400 mt-1">{stats.expired}</p>
        </div>
        <div className="p-4 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800">
          <p className="text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400">Inactive</p>
          <p className="text-2xl font-bold text-slate-600 dark:text-slate-300 mt-1">{stats.inactive}</p>
        </div>
        <div className="p-4 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800">
          <p className="text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400">Redemptions</p>
          <p className="text-2xl font-bold text-slate-900 dark:text-white mt-1">{stats.redemptions}</p>
        </div>
      </div>

      {/* Create Form */}
      {showCreateForm && (
        <form
          onSubmit={handleCreate}
          className="p-5 rounded-2xl bg-white dark:bg-[#0b1429] border border-amber-500/40 space-y-4"
        >
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">Create Institution Coupon</h3>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                Coupon Code *
              </label>
              <input
                type="text"
                required
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                placeholder="TERM1SAVE10"
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-mono text-slate-900 dark:text-white"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                Discount Type *
              </label>
              <select
                value={type}
                onChange={(e) => setType(e.target.value as 'PERCENTAGE' | 'FIXED')}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white"
              >
                <option value="PERCENTAGE">Percentage (%) — max 90%</option>
                <option value="FIXED">Fixed Amount (UGX)</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                Value ({type === 'PERCENTAGE' ? '%' : 'UGX'}) *
              </label>
              <input
                type="number"
                required
                min={1}
                max={type === 'PERCENTAGE' ? 90 : undefined}
                value={value}
                onChange={(e) => setValue(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                Min Eligible Order (UGX)
              </label>
              <input
                type="number"
                min={0}
                value={minOrderAmount}
                onChange={(e) => setMinOrderAmount(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                Max Discount Cap (UGX)
              </label>
              <input
                type="number"
                min={0}
                value={maxDiscount}
                onChange={(e) => setMaxDiscount(e.target.value)}
                placeholder="Optional"
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                Usage Limit
              </label>
              <input
                type="number"
                min={1}
                step={1}
                value={usageLimit}
                onChange={(e) => setUsageLimit(e.target.value)}
                placeholder="Unlimited"
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                Valid From
              </label>
              <input
                type="date"
                value={validFrom}
                onChange={(e) => setValidFrom(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                Expires On
              </label>
              <input
                type="date"
                value={expiresAt}
                onChange={(e) => setExpiresAt(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                Description
              </label>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Term opening discount"
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white"
              />
            </div>
          </div>

          {/* Applicable Categories */}
          {availableCategories.length > 0 && (
            <div>
              <p className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                Applicable Categories (leave empty for all)
              </p>
              <div className="flex flex-wrap gap-1.5">
                {availableCategories.map((cat) => {
                  const selected = selectedCategories.includes(cat);
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => toggleCategory(cat)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border cursor-pointer transition ${
                        selected
                          ? 'bg-amber-500 text-slate-950 border-amber-500'
                          : 'bg-slate-50 dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      {cat}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Applicable Products */}
          {availableProducts.length > 0 && (
            <div>
              <p className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                Applicable Products (optional)
              </p>
              <div className="max-h-32 overflow-y-auto flex flex-wrap gap-1.5 p-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                {availableProducts.map((p) => {
                  const selected = selectedProductIds.includes(p.id);
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => toggleProduct(p.id)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border cursor-pointer transition ${
                        selected
                          ? 'bg-emerald-500 text-slate-950 border-emerald-500'
                          : 'bg-white dark:bg-slate-950 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      {p.title}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => {
                resetForm();
                setShowCreateForm(false);
              }}
              className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              {isSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>Save Coupon</span>
            </button>
          </div>
        </form>
      )}

      {/* Filter Bar */}
      <div className="flex items-center gap-2 flex-wrap">
        <Filter className="w-3.5 h-3.5 text-slate-400" />
        {(['ALL', 'ACTIVE', 'EXPIRED', 'INACTIVE'] as const).map((status) => (
          <button
            key={status}
            type="button"
            onClick={() => setFilter(status)}
            className={`px-3 py-1.5 rounded-lg text-[11px] font-semibold cursor-pointer transition ${
              filter === status
                ? 'bg-amber-500 text-slate-950'
                : 'bg-slate-100 dark:bg-slate-900 text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-800'
            }`}
          >
            {status === 'ALL' ? `All (${coupons.length})` : status.charAt(0) + status.slice(1).toLowerCase()}
          </button>
        ))}
      </div>

      {/* Coupon List */}
      {isLoading ? (
        <div className="p-8 text-center text-slate-500 dark:text-slate-400 text-xs flex items-center justify-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin" />
          <span>Loading coupons...</span>
        </div>
      ) : filteredCoupons.length === 0 ? (
        <div className="p-8 rounded-2xl bg-white dark:bg-[#0b1429] border border-dashed border-slate-300 dark:border-slate-700 text-center space-y-2">
          <Tag className="w-7 h-7 text-slate-400 mx-auto" />
          <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">No coupons match this filter</p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Create an institution coupon to offer verified discounts at checkout.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredCoupons.map((c) => {
            const isExp = Boolean(c.isExpired || (c.expiresAt && new Date(c.expiresAt).getTime() < Date.now()));
            const isSched = Boolean(c.isScheduled || (c.validFrom && new Date(c.validFrom).getTime() > Date.now()));
            const usagePct = c.usageLimit ? Math.min(100, Math.round(((c.usedCount || 0) / c.usageLimit) * 100)) : null;
            const isExpanded = expandedActivityId === c.id;

            return (
              <div
                key={c.id}
                className="p-4 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 space-y-3"
              >
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono font-bold text-sm text-slate-900 dark:text-white">{c.code}</span>
                      <span className="text-xs font-bold text-amber-600 dark:text-amber-400">
                        {c.type === 'PERCENTAGE' ? `${c.value}% OFF` : `${Number(c.value).toLocaleString()} UGX OFF`}
                      </span>
                      {!c.isActive ? (
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-slate-500/15 text-slate-500 dark:text-slate-400 flex items-center gap-1">
                          <XCircle className="w-3 h-3" /> Inactive
                        </span>
                      ) : isExp ? (
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center gap-1">
                          <Clock className="w-3 h-3" /> Expired
                        </span>
                      ) : isSched ? (
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-sky-500/15 text-sky-600 dark:text-sky-400 flex items-center gap-1">
                          <Clock className="w-3 h-3" /> Scheduled
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                          <CheckCircle className="w-3 h-3" /> Active
                        </span>
                      )}
                    </div>
                    {c.description && <p className="text-xs text-slate-500 dark:text-slate-400">{c.description}</p>}
                    <div className="flex flex-wrap gap-3 text-[11px] text-slate-500 dark:text-slate-400">
                      <span>Used: <strong className="text-slate-800 dark:text-slate-200">{c.usedCount || 0}{c.usageLimit ? ` / ${c.usageLimit}` : ''}</strong></span>
                      {c.minOrderAmount ? <span>Min: {Number(c.minOrderAmount).toLocaleString()} UGX</span> : null}
                      {c.validFrom ? <span>From: {new Date(c.validFrom).toLocaleDateString()}</span> : null}
                      {c.expiresAt ? <span>Expires: {new Date(c.expiresAt).toLocaleDateString()}</span> : <span>No expiry</span>}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setExpandedActivityId(isExpanded ? null : c.id)}
                      className="px-3 py-1.5 rounded-xl text-[11px] font-semibold bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 flex items-center gap-1 cursor-pointer"
                    >
                      <History className="w-3.5 h-3.5" />
                      <span>Activity ({c.activityLog?.length || 0})</span>
                      {isExpanded ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                    </button>
                    <button
                      type="button"
                      disabled={togglingId === c.id}
                      onClick={() => handleToggleActive(c)}
                      className={`px-3 py-1.5 rounded-xl text-[11px] font-semibold flex items-center gap-1 cursor-pointer transition disabled:opacity-50 ${
                        c.isActive
                          ? 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/30 hover:bg-rose-500/20'
                          : 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30 hover:bg-emerald-500/20'
                      }`}
                    >
                      {togglingId === c.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Power className="w-3.5 h-3.5" />}
                      <span>{c.isActive ? 'Deactivate' : 'Activate'}</span>
                    </button>
                  </div>
                </div>

                {/* Usage Progress Bar */}
                {usagePct !== null && (
                  <div className="w-full h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      className={`h-full rounded-full ${usagePct >= 100 ? 'bg-rose-500' : 'bg-amber-500'}`}
                      style={{ width: `${usagePct}%` }}
                    />
                  </div>
                )}

                {/* Eligibility Scope */}
                {(c.applicableCategories?.length || c.applicableProductIds?.length) ? (
                  <div className="flex flex-wrap gap-1.5 text-[10px]">
                    {c.applicableCategories?.map((cat) => (
                      <span
                        key={cat}
                        className="px-2 py-0.5 rounded-md bg-amber-500/10 text-amber-700 dark:text-amber-300 border border-amber-500/20"
                      >
                        Category: {cat}
                      </span>
                    ))}
                    {c.applicableProductIds?.map((pid) => (
                      <span
                        key={pid}
                        className="px-2 py-0.5 rounded-md bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/20"
                      >
                        Product: {productNameMap.get(pid) || pid}
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="text-[10px] text-slate-400">Applies to all products in this institution and sector.</p>
                )}

                {/* Activity / Audit Trail */}
                {isExpanded && (
                  <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-1.5">
                    {(c.activityLog || []).length === 0 ? (
                      <p className="text-[11px] text-slate-400">No recorded activity yet.</p>
                    ) : (
                      (c.activityLog || []).map((entry) => (
                        <div
                          key={entry.id}
                          className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-[11px] p-2 rounded-lg bg-slate-50 dark:bg-slate-900/60"
                        >
                          <div className="text-slate-700 dark:text-slate-300">
                            <span className="font-mono font-bold text-amber-600 dark:text-amber-400 mr-1.5">{entry.action}</span>
                            <span>{entry.details}</span>
                            {entry.actorName && <span className="text-slate-400"> — {entry.actorName}</span>}
                          </div>
                          <span className="text-[10px] text-slate-400 shrink-0">
                            {new Date(entry.timestamp).toLocaleString()}
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
