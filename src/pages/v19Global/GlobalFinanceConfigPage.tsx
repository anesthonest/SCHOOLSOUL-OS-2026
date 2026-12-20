import React, { useEffect, useState } from 'react';
import { Banknote, CheckCircle2, CreditCard, Receipt, RefreshCw, ShieldAlert } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { Select } from '../../components/ui/Select';
import { useToast } from '../../context/ToastContext';
import { useLocalization } from '../../context/LocalizationContext';
import {
  createV19MultiCurrencyInvoice,
  fetchV19FinanceOverview,
  issueV19MultiCurrencyReceipt,
  updateV19ExchangeRate,
} from '../../services/v19FrameworkApi';

export const GlobalFinanceConfigPage: React.FC = () => {
  const { showSuccess, showError } = useToast();
  const { t, formatCurrency, formatDate } = useLocalization();

  const [rates, setRates] = useState<any[]>([]);
  const [invoices, setInvoices] = useState<any[]>([]);
  const [gateways, setGateways] = useState<any[]>([]);
  const [instCurrency, setInstCurrency] = useState('UGX');
  const [loadError, setLoadError] = useState<string>('');

  // FX Rate form
  const [fxCode, setFxCode] = useState('KES');
  const [fxRate, setFxRate] = useState('129');

  // Invoice form
  const [studentName, setStudentName] = useState('');
  const [description, setDescription] = useState('Term Tuition Invoice');
  const [amount, setAmount] = useState('15000');
  const [invCurrency, setInvCurrency] = useState('KES');
  const [taxPct, setTaxPct] = useState('0');
  const [submitting, setSubmitting] = useState(false);

  const loadFinance = async () => {
    setLoadError('');
    try {
      const data = await fetchV19FinanceOverview();
      setRates(data.exchangeRates || []);
      setInvoices(data.invoices || []);
      setGateways(data.gateways || []);
      setInstCurrency(data.institutionCurrency || 'UGX');
    } catch (err: any) {
      const msg = err.message || 'Failed to load multi-currency finance overview';
      setLoadError(msg);
      showError(msg);
    }
  };

  useEffect(() => {
    loadFinance();
  }, []);

  const handleSaveFxRate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await updateV19ExchangeRate({ currencyCode: fxCode, ratePerUSD: Number(fxRate) });
      showSuccess(`Updated reference rate for ${fxCode}. Historical invoices remain unchanged.`);
      loadFinance();
    } catch (err: any) {
      showError(err.message);
    }
  };

  const handleCreateInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await createV19MultiCurrencyInvoice({
        studentName,
        description,
        amount: Number(amount),
        currencyCode: invCurrency,
        taxPercent: Number(taxPct || 0),
      });
      showSuccess(`Issued multi-currency invoice in ${invCurrency} with captured historical FX snapshot.`);
      setStudentName('');
      loadFinance();
    } catch (err: any) {
      showError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleIssueReceipt = async (id: string) => {
    try {
      await issueV19MultiCurrencyReceipt(id);
      showSuccess('Official localized receipt issued.');
      loadFinance();
    } catch (err: any) {
      showError(err.message);
    }
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-10">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6">
        <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2.5">
          <Banknote className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0" />
          <span>{t('nav.globalFinance', 'Global Multi-Currency Finance & FX Ledger')}</span>
        </h2>
        <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 mt-1">
          Issue multi-currency school fee invoices and receipts with immutable historical FX snapshots. Institution Primary Currency: <strong>{instCurrency}</strong>.
        </p>
      </div>

      {loadError && (
        <div className="bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3 text-xs text-rose-800 dark:text-rose-200">
          <span>{loadError}</span>
          <Button size="sm" variant="secondary" onClick={loadFinance} className="min-h-[38px]">
            Retry Loading
          </Button>
        </div>
      )}

      {/* Strict Fee vs SaaS Separation Banner */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 flex items-start gap-3">
        <ShieldAlert className="w-5 h-5 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
        <div className="text-xs text-slate-700 dark:text-slate-300">
          <p className="font-bold text-slate-900 dark:text-slate-100">{t('finance.schoolFeesLedger')}</p>
          <p className="mt-0.5">{t('finance.saasSeparateNote')}</p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Issue Multi-Currency Invoice */}
        <form onSubmit={handleCreateInvoice} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4">
          <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Receipt className="w-4 h-4 text-blue-600" />
            <span>Issue Multi-Currency Student Fee Invoice</span>
          </h3>
          <Input label="Student Full Name" value={studentName} onChange={(e) => setStudentName(e.target.value)} required placeholder="e.g. Amina Kwagala" />
          <Input label="Fee Description" value={description} onChange={(e) => setDescription(e.target.value)} required />
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Select
              label={t('finance.currency')}
              value={invCurrency}
              onChange={(e) => setInvCurrency(e.target.value)}
              options={rates.map((r) => ({ value: r.currencyCode, label: `${r.currencyCode} (${r.currencyName})` }))}
            />
            <Input label="Net Amount" type="number" value={amount} onChange={(e) => setAmount(e.target.value)} required />
            <Input label="Tax / Levy (%)" type="number" value={taxPct} onChange={(e) => setTaxPct(e.target.value)} />
          </div>
          {(() => {
            const matchedRate = rates.find((r) => r.currencyCode === invCurrency);
            const numericAmount = Number(amount || 0);
            const grossAmount = numericAmount * (1 + Number(taxPct || 0) / 100);
            if (!matchedRate || !matchedRate.ratePerUSD || numericAmount <= 0) return null;
            const usdPreview = (grossAmount / Number(matchedRate.ratePerUSD)).toFixed(2);
            return (
              <div className="text-xs text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3.5 py-2.5 tabular-nums">
                Estimated Gross: <strong>{formatCurrency(grossAmount, invCurrency)}</strong> · USD Equiv:{' '}
                <strong>${usdPreview}</strong> (at {matchedRate.ratePerUSD} {invCurrency}/USD)
              </div>
            );
          })()}
          <Button type="submit" disabled={submitting} className="min-h-[44px] w-full">
            {submitting ? 'Issuing Invoice...' : 'Issue Invoice with FX Snapshot'}
          </Button>
        </form>

        {/* Configurable FX Rate Table */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4">
          <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <RefreshCw className="w-4 h-4 text-amber-600" />
            <span>{t('finance.exchangeRate')} Table (1 USD =)</span>
          </h3>
          <form onSubmit={handleSaveFxRate} className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
            <Select
              label="Currency"
              value={fxCode}
              onChange={(e) => {
                setFxCode(e.target.value);
                const found = rates.find((r) => r.currencyCode === e.target.value);
                if (found) setFxRate(String(found.ratePerUSD));
              }}
              options={rates.map((r) => ({ value: r.currencyCode, label: r.currencyCode }))}
            />
            <Input label="Rate per 1 USD" type="number" step="0.01" value={fxRate} onChange={(e) => setFxRate(e.target.value)} required />
            <Button type="submit" variant="secondary" className="min-h-[44px]">Update Rate</Button>
          </form>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-48 overflow-y-auto pt-1">
            {rates.map((r) => (
              <div key={r.currencyCode} className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 text-xs">
                <span className="font-bold text-slate-900 dark:text-slate-100">{r.currencyCode}</span>
                <p className="text-slate-600 dark:text-slate-400 tabular-nums mt-0.5">{r.ratePerUSD} / USD</p>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Invoices Ledger with Immutable FX Snapshots */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-4">
        <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
          Multi-Currency Invoices & Receipts ({invoices.length})
        </h3>
        {invoices.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400">No multi-currency invoices issued yet.</p>
        ) : (
          <div className="space-y-3">
            {invoices.map((inv) => (
              <div key={inv.id} className="border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div className="space-y-1">
                  <p className="font-bold text-sm text-slate-900 dark:text-slate-100">
                    {inv.invoiceNumber} — {inv.studentName}
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-400">{inv.description} · Ledger: {inv.ledgerType}</p>
                  <p className="text-xs text-slate-700 dark:text-slate-300 tabular-nums">
                    Amount: <strong>{formatCurrency(inv.originalAmount, inv.originalCurrency)}</strong> · USD Equiv: <strong>${inv.exchangeRateSnapshot?.convertedUSDAmount}</strong> (Snapshot Rate: {inv.exchangeRateSnapshot?.ratePerUSD} {inv.originalCurrency}/USD on {formatDate(inv.exchangeRateSnapshot?.rateTimestamp || inv.createdAt)})
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {inv.receiptIssued ? (
                    <span className="text-xs font-bold text-emerald-700 dark:text-emerald-400 flex items-center gap-1">
                      <CheckCircle2 className="w-4 h-4" /> Receipt {inv.receiptNumber}
                    </span>
                  ) : (
                    <Button size="sm" onClick={() => handleIssueReceipt(inv.id)} className="min-h-[40px]">
                      Issue Localized Receipt
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Honest Gateway Readiness */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-3">
        <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
          <CreditCard className="w-4 h-4 text-slate-500" />
          <span>Country Payment Provider Readiness</span>
        </h3>
        {gateways.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400">No country-specific gateways configured; manual bank/cash receipts supported.</p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {gateways.map((gw, idx) => (
              <div key={gw.providerId || gw.id || `${gw.displayName || gw.providerName}-${idx}`} className="border border-slate-200 dark:border-slate-800 rounded-xl p-3.5 text-xs space-y-1">
                <p className="font-bold text-slate-900 dark:text-slate-100">{gw.displayName || gw.providerName}</p>
                <p className="text-slate-500 dark:text-slate-400">
                  {gw.type}
                  {gw.currencyCode ? ` · ${gw.currencyCode}` : ''}
                  {Array.isArray(gw.supportedCurrencies) && gw.supportedCurrencies.length > 0
                    ? ` · ${gw.supportedCurrencies.join(', ')}`
                    : Array.isArray(gw.supportedMethods) && gw.supportedMethods.length > 0
                    ? ` · ${gw.supportedMethods.join(', ')}`
                    : ''}
                </p>
                <p className="text-amber-700 dark:text-amber-300 font-semibold">{gw.credentialStatus}</p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
