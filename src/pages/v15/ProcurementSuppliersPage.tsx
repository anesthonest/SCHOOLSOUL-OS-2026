import React, { useEffect, useState } from 'react';
import {
  ShoppingCart,
  Building2,
  Plus,
  CheckCircle2,
  XCircle,
  Truck,
  CreditCard,
  AlertCircle,
  PackageCheck,
} from 'lucide-react';
import { enterpriseV15Api, PROCUREMENT_STAGE_ORDER } from '../../services/enterpriseV15Api';
import { formatUGX } from '../../services/financeApi';
import { Modal } from '../../components/common/Modal';

export const ProcurementSuppliersPage: React.FC = () => {
  const [activeTab, setActiveTab] = useState<'requests' | 'pos' | 'suppliers' | 'analytics'>('requests');
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [suppliers, setSuppliers] = useState<any[]>([]);
  const [requests, setRequests] = useState<any[]>([]);
  const [purchaseOrders, setPurchaseOrders] = useState<any[]>([]);
  const [goodsReceipts, setGoodsReceipts] = useState<any[]>([]);
  const [budgets, setBudgets] = useState<any[]>([]);
  const [analytics, setAnalytics] = useState<any>({});

  const [showReqModal, setShowReqModal] = useState(false);
  const [reqTitle, setReqTitle] = useState('');
  const [reqDept, setReqDept] = useState('Academics');
  const [reqSupplierId, setReqSupplierId] = useState('');
  const [reqBudgetId, setReqBudgetId] = useState('');
  const [itemName, setItemName] = useState('');
  const [itemQty, setItemQty] = useState(1);
  const [itemPrice, setItemPrice] = useState(50000);
  const [itemCategory, setItemCategory] = useState('Supplies');

  const [showSupModal, setShowSupModal] = useState(false);
  const [supForm, setSupForm] = useState({
    name: '',
    category: 'General Supplies',
    contactPerson: '',
    phone: '',
    email: '',
    taxId: '',
    contractRef: '',
  });

  const [receivingPo, setReceivingPo] = useState<any | null>(null);
  const [acceptQty, setAcceptQty] = useState(0);
  const [rejectQty, setRejectQty] = useState(0);
  const [discrepancyNotes, setDiscrepancyNotes] = useState('');

  const loadData = async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const data = await enterpriseV15Api.getProcurementOverview();
      setSuppliers(data.suppliers || []);
      setRequests(data.requests || []);
      setPurchaseOrders(data.purchaseOrders || []);
      setGoodsReceipts(data.goodsReceipts || []);
      setBudgets(data.budgets || []);
      setAnalytics(data.analytics || {});
    } catch (err: any) {
      setErrorMsg(err.message || 'Unable to load procurement data.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleCreateRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      await enterpriseV15Api.createPurchaseRequest({
        title: reqTitle,
        department: reqDept,
        preferredSupplierId: reqSupplierId || undefined,
        budgetId: reqBudgetId || undefined,
        items: [{ name: itemName, quantity: Number(itemQty), unitPriceUGX: Number(itemPrice), category: itemCategory }],
      });
      setShowReqModal(false);
      setReqTitle('');
      setItemName('');
      setSuccessMsg('Purchase request submitted into Stage 1 (Department Request).');
      await loadData();
    } catch (err: any) {
      setErrorMsg(err.message);
    }
  };

  const handleCreateSupplier = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    try {
      await enterpriseV15Api.createSupplier(supForm);
      setShowSupModal(false);
      setSupForm({ name: '', category: 'General Supplies', contactPerson: '', phone: '', email: '', taxId: '', contractRef: '' });
      setSuccessMsg('Supplier registered.');
      await loadData();
    } catch (err: any) {
      setErrorMsg(err.message);
    }
  };

  const handleAdvance = async (reqId: string, decision: 'approve' | 'reject') => {
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const res = await enterpriseV15Api.advancePurchaseRequest(reqId, { decision });
      setSuccessMsg(
        res.purchaseOrder
          ? `Approved & Purchase Order ${res.purchaseOrder.poNumber} generated.`
          : `Request moved to '${res.request.stage}'.`
      );
      await loadData();
    } catch (err: any) {
      setErrorMsg(err.message);
    }
  };

  const handleReceivePo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!receivingPo) return;
    setErrorMsg(null);
    try {
      const lines = (receivingPo.items || []).map((_: any, idx: number) =>
        idx === 0 ? { acceptedQuantity: Number(acceptQty), rejectedQuantity: Number(rejectQty) } : { acceptedQuantity: _.quantity, rejectedQuantity: 0 }
      );
      await enterpriseV15Api.receivePurchaseOrder(receivingPo.id, {
        receivedItems: lines,
        discrepancyNotes,
        verified: Number(acceptQty) > 0,
      });
      setReceivingPo(null);
      setDiscrepancyNotes('');
      setSuccessMsg('Delivery verification & Goods Receipt logged.');
      await loadData();
    } catch (err: any) {
      setErrorMsg(err.message);
    }
  };

  const handlePostPayment = async (reqItem: any) => {
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const res = await enterpriseV15Api.postProcurementPayment(reqItem.id, {
        paymentMethod: 'Bank Transfer',
        budgetId: reqItem.budgetId,
      });
      setSuccessMsg(`Settled ${formatUGX(reqItem.estimatedTotalUGX)} to finance ledger (${res.transaction?.id}).`);
      await loadData();
    } catch (err: any) {
      setErrorMsg(err.message);
    }
  };

  return (
    <div className="space-y-6">
      <div className="p-6 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-blue-700 dark:text-blue-400">
            Institutional Operations · Procurement & Supply Chain
          </p>
          <h1 className="text-2xl font-black text-slate-900 dark:text-white mt-1">
            Procurement &amp; Supplier Management
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-2xl">
            Eight-stage purchase workflow with separation-of-duties approval enforcement, Purchase Orders, delivery verification, and Finance Ledger settlement.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setShowSupModal(true)}
            className="px-3.5 py-2 min-h-[40px] rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Building2 className="w-4 h-4" /> Add Supplier
          </button>
          <button
            type="button"
            onClick={() => setShowReqModal(true)}
            className="px-4 py-2 min-h-[40px] rounded-xl bg-blue-700 hover:bg-blue-600 text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-4 h-4" /> New Purchase Request
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200 text-xs font-medium flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}
      {successMsg && (
        <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 text-xs font-medium flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800">
          <span className="text-xs text-slate-500 dark:text-slate-400">Active Suppliers</span>
          <p className="text-2xl font-black text-slate-900 dark:text-white mt-1 tabular-nums">{analytics.totalSuppliers || 0}</p>
        </div>
        <div className="p-4 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800">
          <span className="text-xs text-slate-500 dark:text-slate-400">Pending Approvals</span>
          <p className="text-2xl font-black text-amber-700 dark:text-amber-400 mt-1 tabular-nums">{analytics.pendingApprovals || 0}</p>
        </div>
        <div className="p-4 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800">
          <span className="text-xs text-slate-500 dark:text-slate-400">Committed Spend</span>
          <p className="text-2xl font-black text-blue-700 dark:text-blue-400 mt-1 tabular-nums">{formatUGX(analytics.totalCommittedUGX || 0)}</p>
        </div>
        <div className="p-4 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800">
          <span className="text-xs text-slate-500 dark:text-slate-400">Settled to Ledger</span>
          <p className="text-2xl font-black text-emerald-700 dark:text-emerald-400 mt-1 tabular-nums">{formatUGX(analytics.totalPaidUGX || 0)}</p>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2">
        {[
          { id: 'requests', label: `Purchase Requests (${requests.length})` },
          { id: 'pos', label: `Purchase Orders & Delivery (${purchaseOrders.length})` },
          { id: 'suppliers', label: `Suppliers (${suppliers.length})` },
          { id: 'analytics', label: 'Departmental Spend' },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id as any)}
            className={`px-3.5 py-2 min-h-[40px] rounded-xl text-xs font-semibold whitespace-nowrap cursor-pointer transition ${
              activeTab === tab.id
                ? 'bg-blue-700 text-white'
                : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">Loading procurement workspace...</div>
      ) : activeTab === 'requests' ? (
        <div className="rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
          {requests.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
              No purchase requests submitted yet. Submit a department requisition to initiate the 8-stage workflow.
            </div>
          ) : (
            requests.map((pr) => {
              const stageIdx = PROCUREMENT_STAGE_ORDER.indexOf(pr.stage);
              return (
                <div key={pr.id} className="p-5 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-bold text-blue-700 dark:text-blue-400">{pr.requestNumber}</span>
                        <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">· {pr.department}</span>
                        <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[11px] font-semibold text-slate-800 dark:text-slate-200">
                          {pr.stage}
                        </span>
                      </div>
                      <h3 className="text-sm font-bold text-slate-900 dark:text-white mt-1">{pr.title}</h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Requested by {pr.requestedByName} · {pr.items?.length || 0} line item(s)
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-base font-black text-slate-900 dark:text-white tabular-nums">
                        {formatUGX(pr.estimatedTotalUGX || 0)}
                      </p>
                      <div className="flex flex-wrap justify-end gap-2 mt-2">
                        {['Department Request', 'Department Head Review', 'Finance Review', 'Authorized Approval'].includes(pr.stage) && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleAdvance(pr.id, 'approve')}
                              className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-semibold flex items-center gap-1 cursor-pointer"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" /> Approve Stage
                            </button>
                            <button
                              type="button"
                              onClick={() => handleAdvance(pr.id, 'reject')}
                              className="px-3 py-1.5 rounded-lg bg-rose-700 hover:bg-rose-600 text-white text-xs font-semibold flex items-center gap-1 cursor-pointer"
                            >
                              <XCircle className="w-3.5 h-3.5" /> Reject
                            </button>
                          </>
                        )}
                        {pr.stage === 'Verification' && (
                          <button
                            type="button"
                            onClick={() => handlePostPayment(pr)}
                            className="px-3 py-1.5 rounded-lg bg-blue-700 hover:bg-blue-600 text-white text-xs font-semibold flex items-center gap-1 cursor-pointer"
                          >
                            <CreditCard className="w-3.5 h-3.5" /> Post Payment to Finance
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                  {/* 8-stage progress bar */}
                  <div className="grid grid-cols-4 sm:grid-cols-8 gap-1.5 pt-1">
                    {PROCUREMENT_STAGE_ORDER.map((stageName, i) => (
                      <div
                        key={stageName}
                        className={`px-2 py-1 rounded text-[10px] font-semibold truncate text-center ${
                          pr.stage === 'Rejected'
                            ? 'bg-rose-50 dark:bg-rose-950/30 text-rose-700 dark:text-rose-400'
                            : i <= stageIdx
                            ? 'bg-blue-700 text-white'
                            : 'bg-slate-100 dark:bg-slate-800/70 text-slate-500 dark:text-slate-400'
                        }`}
                        title={stageName}
                      >
                        {stageName}
                      </div>
                    ))}
                  </div>
                </div>
              );
            })
          )}
        </div>
      ) : activeTab === 'pos' ? (
        <div className="rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
          {purchaseOrders.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
              Purchase Orders appear here once an Authorized Approval advances a Purchase Request.
            </div>
          ) : (
            purchaseOrders.map((po) => (
              <div key={po.id} className="p-5 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-bold text-blue-700 dark:text-blue-400">{po.poNumber}</span>
                    <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">· {po.supplierName}</span>
                    <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[11px] font-semibold">
                      {po.status}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
                    Total: {formatUGX(po.totalAmountUGX || 0)} · Ref {po.requestNumber}
                  </p>
                </div>
                {po.status !== 'Verified' && (
                  <button
                    type="button"
                    onClick={() => {
                      setReceivingPo(po);
                      setAcceptQty(po.items?.[0]?.quantity || 1);
                      setRejectQty(0);
                    }}
                    className="px-3.5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Truck className="w-4 h-4" /> Verify Delivery
                  </button>
                )}
              </div>
            ))
          )}
          {goodsReceipts.length > 0 && (
            <div className="p-5 bg-slate-50 dark:bg-slate-950/50">
              <h4 className="text-xs font-bold text-slate-700 dark:text-slate-300 mb-2 flex items-center gap-1.5">
                <PackageCheck className="w-4 h-4 text-emerald-600" /> Recent Goods Received Notes
              </h4>
              <div className="space-y-1.5 text-xs text-slate-600 dark:text-slate-400">
                {goodsReceipts.slice(0, 5).map((gr) => (
                  <div key={gr.id} className="flex justify-between">
                    <span>{gr.grnNumber} ({gr.poNumber}) — Verified by {gr.verifiedBy}</span>
                    <span className="tabular-nums font-semibold">Accepted {gr.totalAccepted}/{gr.totalOrdered}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      ) : activeTab === 'suppliers' ? (
        <div className="rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-900/80 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
              <tr>
                <th className="py-3 px-4 font-semibold">Supplier</th>
                <th className="py-3 px-4 font-semibold">Category</th>
                <th className="py-3 px-4 font-semibold">Contact</th>
                <th className="py-3 px-4 font-semibold">Contract Ref</th>
                <th className="py-3 px-4 font-semibold">Status</th>
                <th className="py-3 px-4 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {suppliers.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-500 dark:text-slate-400">
                    No suppliers registered yet.
                  </td>
                </tr>
              ) : (
                suppliers.map((s) => (
                  <tr key={s.id}>
                    <td className="py-3 px-4 font-bold text-slate-900 dark:text-white">{s.name}</td>
                    <td className="py-3 px-4 text-slate-600 dark:text-slate-300">{s.category}</td>
                    <td className="py-3 px-4 text-slate-600 dark:text-slate-300">{s.contactPerson} {s.phone ? `· ${s.phone}` : ''}</td>
                    <td className="py-3 px-4 font-mono text-slate-500">{s.contractRef || '—'}</td>
                    <td className="py-3 px-4 font-semibold">{s.status}</td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={async () => {
                          await enterpriseV15Api.updateSupplier(s.id, { status: s.status === 'Blacklisted' ? 'Active' : 'Blacklisted' });
                          loadData();
                        }}
                        className="text-xs font-semibold text-blue-700 dark:text-blue-400 hover:underline cursor-pointer"
                      >
                        {s.status === 'Blacklisted' ? 'Reactivate' : 'Blacklist'}
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="p-6 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 space-y-4">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <ShoppingCart className="w-4 h-4 text-blue-600" /> Departmental Spend &amp; Budget Linkage
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-xs">
            <div className="space-y-2">
              <p className="font-semibold text-slate-500 dark:text-slate-400">Spend by Department</p>
              {Object.entries(analytics.byDepartment || {}).length === 0 ? (
                <p className="text-slate-500">No departmental requests recorded yet.</p>
              ) : (
                Object.entries(analytics.byDepartment || {}).map(([dept, amt]) => (
                  <div key={dept} className="flex justify-between py-1.5 border-b border-slate-100 dark:border-slate-800">
                    <span className="font-semibold text-slate-800 dark:text-slate-200">{dept}</span>
                    <span className="font-bold tabular-nums">{formatUGX(Number(amt))}</span>
                  </div>
                ))
              )}
            </div>
            <div className="space-y-2">
              <p className="font-semibold text-slate-500 dark:text-slate-400">Linked School Budgets</p>
              {budgets.length === 0 ? (
                <p className="text-slate-500">No institutional budget lines configured.</p>
              ) : (
                budgets.slice(0, 6).map((b: any) => (
                  <div key={b.id} className="flex justify-between py-1.5 border-b border-slate-100 dark:border-slate-800">
                    <span>{b.department || b.category || b.title}</span>
                    <span className="tabular-nums font-semibold">
                      Spent {formatUGX(b.actualSpentUGX || 0)} / {formatUGX(b.allocatedAmountUGX || 0)}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* New Purchase Request Modal */}
      <Modal isOpen={showReqModal} onClose={() => setShowReqModal(false)} title="Submit Purchase Request">
        <form onSubmit={handleCreateRequest} className="space-y-4 text-xs">
          <div>
            <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Request Title</label>
            <input required value={reqTitle} onChange={(e) => setReqTitle(e.target.value)} placeholder="e.g. Science Lab Reagents Term 2" className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Department</label>
              <input value={reqDept} onChange={(e) => setReqDept(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white" />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Preferred Supplier</label>
              <select value={reqSupplierId} onChange={(e) => setReqSupplierId(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white">
                <option value="">Select later</option>
                {suppliers.filter((s) => s.status !== 'Blacklisted').map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Budget Line (Optional)</label>
            <select value={reqBudgetId} onChange={(e) => setReqBudgetId(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white">
              <option value="">None</option>
              {budgets.map((b: any) => (
                <option key={b.id} value={b.id}>{b.department || b.title || b.category}</option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Item Name</label>
              <input required value={itemName} onChange={(e) => setItemName(e.target.value)} placeholder="Item" className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white" />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Qty</label>
              <input type="number" min={1} value={itemQty} onChange={(e) => setItemQty(Number(e.target.value))} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white" />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Unit UGX</label>
              <input type="number" min={0} value={itemPrice} onChange={(e) => setItemPrice(Number(e.target.value))} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white" />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setShowReqModal(false)} className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700">Cancel</button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-blue-700 text-white font-semibold">Submit Request</button>
          </div>
        </form>
      </Modal>

      {/* Add Supplier Modal */}
      <Modal isOpen={showSupModal} onClose={() => setShowSupModal(false)} title="Register Institutional Supplier">
        <form onSubmit={handleCreateSupplier} className="space-y-3 text-xs">
          <input required placeholder="Supplier Name" value={supForm.name} onChange={(e) => setSupForm({ ...supForm, name: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white" />
          <div className="grid grid-cols-2 gap-2">
            <input placeholder="Category (e.g. Stationery)" value={supForm.category} onChange={(e) => setSupForm({ ...supForm, category: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white" />
            <input placeholder="Contract Ref" value={supForm.contractRef} onChange={(e) => setSupForm({ ...supForm, contractRef: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white" />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <input placeholder="Contact Person" value={supForm.contactPerson} onChange={(e) => setSupForm({ ...supForm, contactPerson: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white" />
            <input placeholder="Phone" value={supForm.phone} onChange={(e) => setSupForm({ ...supForm, phone: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setShowSupModal(false)} className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700">Cancel</button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-blue-700 text-white font-semibold">Save Supplier</button>
          </div>
        </form>
      </Modal>

      {/* Verify PO Delivery Modal */}
      <Modal isOpen={Boolean(receivingPo)} onClose={() => setReceivingPo(null)} title={`Verify Delivery · ${receivingPo?.poNumber || ''}`}>
        <form onSubmit={handleReceivePo} className="space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold mb-1">Accepted Quantity</label>
              <input type="number" min={0} value={acceptQty} onChange={(e) => setAcceptQty(Number(e.target.value))} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900" />
            </div>
            <div>
              <label className="block font-semibold mb-1">Rejected / Damaged Qty</label>
              <input type="number" min={0} value={rejectQty} onChange={(e) => setRejectQty(Number(e.target.value))} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900" />
            </div>
          </div>
          <textarea rows={2} placeholder="Inspection / discrepancy notes" value={discrepancyNotes} onChange={(e) => setDiscrepancyNotes(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900" />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setReceivingPo(null)} className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700">Cancel</button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-emerald-700 text-white font-semibold">Log Verification</button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
