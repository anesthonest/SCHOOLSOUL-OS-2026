import React, { useEffect, useState } from 'react';
import { QrCode, ArrowRightLeft, AlertTriangle, PackagePlus, ShieldCheck } from 'lucide-react';
import { enterpriseV15Api, V15_ASSET_STAGES } from '../../services/enterpriseV15Api';
import { formatUGX } from '../../services/financeApi';

export const V15AssetEnterprisePanel: React.FC = () => {
  const [assets, setAssets] = useState<any[]>([]);
  const [events, setEvents] = useState<any[]>([]);
  const [summary, setSummary] = useState<any>({});
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [newName, setNewName] = useState('');
  const [newCategory, setNewCategory] = useState('ICT & Computers');
  const [newLocation, setNewLocation] = useState('ICT Lab 1');
  const [newCost, setNewCost] = useState(1500000);
  const [qrInput, setQrInput] = useState('');

  const loadData = async () => {
    try {
      const data = await enterpriseV15Api.getAssetsOverview();
      setAssets(data.assets || []);
      setEvents(data.events || []);
      setSummary(data.summary || {});
    } catch (err: any) {
      setErrorMsg(err.message);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const res = await enterpriseV15Api.createAsset({
        name: newName,
        category: newCategory,
        location: newLocation,
        purchaseCostUGX: Number(newCost),
        lifecycleStage: 'Registered',
      });
      setNewName('');
      setSuccessMsg(`Asset ${res.asset?.assetCode} registered on server (${res.asset?.qrPayload}).`);
      await loadData();
    } catch (err: any) {
      setErrorMsg(err.message);
    }
  };

  const handleTransition = async (assetId: string, targetStage: string) => {
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const res = await enterpriseV15Api.transitionAsset(assetId, { targetStage });
      setSuccessMsg(`Asset moved to stage '${res.asset?.lifecycleStage}'.`);
      await loadData();
    } catch (err: any) {
      setErrorMsg(err.message);
    }
  };

  const handleQrAction = async (action: 'inspect' | 'report_fault') => {
    if (!qrInput.trim()) return;
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const res = await enterpriseV15Api.qrAssetAction(qrInput.trim(), { action });
      setSuccessMsg(`QR ${action} logged for ${res.asset?.assetCode} (${res.asset?.name}).`);
      await loadData();
    } catch (err: any) {
      setErrorMsg(err.message);
    }
  };

  return (
    <div className="p-6 rounded-2xl bg-slate-900 border border-slate-800 space-y-5 text-slate-100">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <span className="text-xs font-bold uppercase tracking-wider text-cyan-400">
            V15 Enterprise Asset Lifecycle &amp; QR Control
          </span>
          <h2 className="text-lg font-extrabold text-white mt-0.5">
            11-Stage Asset Registry &amp; Scoped QR Actions
          </h2>
          <p className="text-xs text-slate-400">
            Server-verified lifecycle stages ({V15_ASSET_STAGES.length} stages), valuation ({formatUGX(summary.totalAssetValueUGX || 0)}), and custodian transfer history.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <input
            value={qrInput}
            onChange={(e) => setQrInput(e.target.value)}
            placeholder="Scan / Paste Asset Code or QR..."
            className="px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-slate-200 w-52"
          />
          <button
            type="button"
            onClick={() => handleQrAction('inspect')}
            className="px-3 py-1.5 rounded-lg bg-cyan-700 hover:bg-cyan-600 text-white font-semibold flex items-center gap-1 cursor-pointer"
          >
            <QrCode className="w-3.5 h-3.5" /> QR Inspect
          </button>
          <button
            type="button"
            onClick={() => handleQrAction('report_fault')}
            className="px-3 py-1.5 rounded-lg bg-amber-700 hover:bg-amber-600 text-white font-semibold cursor-pointer"
          >
            Report Fault
          </button>
        </div>
      </div>

      {errorMsg && <p className="p-2.5 rounded-lg bg-rose-950/60 border border-rose-800 text-rose-200 text-xs">{errorMsg}</p>}
      {successMsg && <p className="p-2.5 rounded-lg bg-emerald-950/60 border border-emerald-800 text-emerald-200 text-xs">{successMsg}</p>}

      <form onSubmit={handleRegister} className="grid grid-cols-1 sm:grid-cols-5 gap-2 text-xs">
        <input
          required
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          placeholder="New Asset Name"
          className="sm:col-span-2 px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white"
        />
        <input
          value={newLocation}
          onChange={(e) => setNewLocation(e.target.value)}
          placeholder="Location"
          className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white"
        />
        <input
          type="number"
          min={0}
          value={newCost}
          onChange={(e) => setNewCost(Number(e.target.value))}
          placeholder="Cost UGX"
          className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white"
        />
        <button type="submit" className="px-3 py-2 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white font-bold cursor-pointer">
          + Register on Server
        </button>
      </form>

      {assets.length > 0 && (
        <div className="divide-y divide-slate-800 text-xs">
          {assets.slice(0, 6).map((a) => (
            <div key={a.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="font-mono font-bold text-cyan-400">{a.assetCode}</span> · <strong className="text-white">{a.name}</strong>
                <span className="text-slate-400 ml-2">({a.location} · Stage: <strong className="text-slate-200">{a.lifecycleStage}</strong>)</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {a.lifecycleStage === 'Registered' && (
                  <button type="button" onClick={() => handleTransition(a.id, 'Assigned')} className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer">
                    Assign
                  </button>
                )}
                {a.lifecycleStage === 'Assigned' && (
                  <button type="button" onClick={() => handleTransition(a.id, 'In use')} className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer">
                    Mark In Use
                  </button>
                )}
                {a.lifecycleStage !== 'Disposed' && a.lifecycleStage !== 'Under maintenance' && (
                  <button type="button" onClick={() => handleTransition(a.id, 'Under maintenance')} className="px-2.5 py-1 rounded bg-amber-900/60 text-amber-200 cursor-pointer">
                    Maintenance
                  </button>
                )}
                {a.lifecycleStage !== 'Disposed' && (
                  <button type="button" onClick={() => handleTransition(a.id, 'Transferred')} className="px-2.5 py-1 rounded bg-blue-900/60 text-blue-200 flex items-center gap-1 cursor-pointer">
                    <ArrowRightLeft className="w-3 h-3" /> Transfer
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {events.length > 0 && (
        <div className="text-[11px] text-slate-400 pt-2 border-t border-slate-800">
          Latest Asset Audit: <strong className="text-slate-200">{events[0].assetCode}</strong> — {events[0].eventType} ({events[0].notes})
        </div>
      )}
    </div>
  );
};

export const V15InventoryServerPanel: React.FC = () => {
  const [items, setItems] = useState<any[]>([]);
  const [movements, setMovements] = useState<any[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [skuName, setSkuName] = useState('');
  const [qty, setQty] = useState(20);
  const [reorderLevel, setReorderLevel] = useState(5);

  const loadData = async () => {
    try {
      const data = await enterpriseV15Api.getInventoryOverview();
      setItems(data.items || []);
      setMovements(data.movements || []);
    } catch (err: any) {
      setErrorMsg(err.message);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleAddSku = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      await enterpriseV15Api.createInventoryItem({ name: skuName, quantityOnHand: Number(qty), reorderLevel: Number(reorderLevel) });
      setSkuName('');
      setSuccessMsg('Inventory SKU registered in server stores.');
      await loadData();
    } catch (err: any) {
      setErrorMsg(err.message);
    }
  };

  const handleMovement = async (itemId: string, movementType: 'Receipt' | 'Issue' | 'Reconciliation', countVal: number) => {
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const payload =
        movementType === 'Reconciliation'
          ? { movementType, countedPhysicalStock: countVal, reason: 'Physical stock count reconciliation' }
          : { movementType, quantity: countVal, department: 'Academics', reason: `Store ${movementType}` };
      const res = await enterpriseV15Api.recordStockMovement(itemId, payload);
      setSuccessMsg(`${movementType} posted: new stock for ${res.item?.name} is ${res.item?.quantityOnHand}.`);
      await loadData();
    } catch (err: any) {
      setErrorMsg(err.message);
    }
  };

  return (
    <div className="p-6 rounded-2xl bg-slate-900 border border-slate-800 space-y-4 text-slate-100">
      <div>
        <span className="text-xs font-bold uppercase tracking-wider text-emerald-400">
          V15 Server Stock Ledger &amp; Negative-Stock Guard
        </span>
        <h2 className="text-lg font-extrabold text-white mt-0.5">
          Store Movements, Requisition Issues &amp; Physical Reconciliation
        </h2>
        <p className="text-xs text-slate-400">
          Server blocks any issue or wastage that would reduce store quantities below zero.
        </p>
      </div>

      {errorMsg && (
        <div className="p-2.5 rounded-lg bg-rose-950/60 border border-rose-800 text-rose-200 text-xs flex items-center gap-1.5">
          <AlertTriangle className="w-4 h-4 shrink-0" /> <span>{errorMsg}</span>
        </div>
      )}
      {successMsg && (
        <div className="p-2.5 rounded-lg bg-emerald-950/60 border border-emerald-800 text-emerald-200 text-xs flex items-center gap-1.5">
          <ShieldCheck className="w-4 h-4 shrink-0" /> <span>{successMsg}</span>
        </div>
      )}

      <form onSubmit={handleAddSku} className="grid grid-cols-1 sm:grid-cols-4 gap-2 text-xs">
        <input required value={skuName} onChange={(e) => setSkuName(e.target.value)} placeholder="New Server Stock SKU..." className="sm:col-span-2 px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white" />
        <input type="number" min={0} value={qty} onChange={(e) => setQty(Number(e.target.value))} placeholder="Initial Qty" className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white" />
        <button type="submit" className="px-3 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-white font-bold flex items-center justify-center gap-1 cursor-pointer">
          <PackagePlus className="w-4 h-4" /> Save SKU
        </button>
      </form>

      {items.length > 0 && (
        <div className="divide-y divide-slate-800 text-xs">
          {items.slice(0, 6).map((item) => (
            <div key={item.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="font-mono font-bold text-emerald-400">{item.itemCode}</span> · <strong className="text-white">{item.name}</strong>
                <span className="ml-2 font-bold tabular-nums text-slate-200">{item.quantityOnHand} {item.unit}</span>
                {item.quantityOnHand <= item.reorderLevel && (
                  <span className="ml-2 text-amber-400 font-semibold">(Low Stock)</span>
                )}
              </div>
              <div className="flex gap-2">
                <button type="button" onClick={() => handleMovement(item.id, 'Receipt', 5)} className="px-2.5 py-1 rounded bg-emerald-900/60 text-emerald-200 cursor-pointer">
                  +5 Receipt
                </button>
                <button type="button" onClick={() => handleMovement(item.id, 'Issue', 2)} className="px-2.5 py-1 rounded bg-blue-900/60 text-blue-200 cursor-pointer">
                  -2 Issue
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {movements.length > 0 && (
        <p className="text-[11px] text-slate-400 pt-2 border-t border-slate-800">
          Latest Movement: {movements[0].movementType} on {movements[0].itemName} ({movements[0].quantityDelta > 0 ? '+' : ''}{movements[0].quantityDelta}) → Stock: {movements[0].newStock}
        </p>
      )}
    </div>
  );
};
