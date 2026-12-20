import React, { useEffect, useState } from 'react';
import {
  Handshake,
  Key,
  Webhook,
  Upload,
  Download,
  Building2,
  Plus,
  CheckCircle2,
  AlertCircle,
  Ban,
} from 'lucide-react';
import { enterpriseV15Api } from '../../services/enterpriseV15Api';
import { formatUGX } from '../../services/financeApi';
import { Modal } from '../../components/common/Modal';

interface EcosystemIntegrationsPageProps {
  initialSection?: 'ecosystem' | 'integrations';
}

export const EcosystemIntegrationsPage: React.FC<EcosystemIntegrationsPageProps> = ({ initialSection = 'ecosystem' }) => {
  const [section, setSection] = useState<'ecosystem' | 'integrations'>(initialSection);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Ecosystem state
  const [partnerships, setPartnerships] = useState<any[]>([]);
  const [placements, setPlacements] = useState<any[]>([]);
  const [sponsors, setSponsors] = useState<any[]>([]);
  const [campuses, setCampuses] = useState<any[]>([]);
  const [multiCampusGov, setMultiCampusGov] = useState<any>({});

  // Integrations state
  const [apiKeys, setApiKeys] = useState<any[]>([]);
  const [webhooks, setWebhooks] = useState<any[]>([]);
  const [importJobs, setImportJobs] = useState<any[]>([]);
  const [newRawKey, setNewRawKey] = useState<string | null>(null);
  const [newWebhookSecret, setNewWebhookSecret] = useState<string | null>(null);

  // Import preview state
  const [importEntity, setImportEntity] = useState<'inventory' | 'assets' | 'students'>('inventory');
  const [importCsv, setImportCsv] = useState('name,category,quantityOnHand,unit\nWhiteboard Markers,Stationery,24,Boxes');
  const [previewResult, setPreviewResult] = useState<any | null>(null);

  // Modals
  const [showPartnerModal, setShowPartnerModal] = useState(false);
  const [partnerForm, setPartnerForm] = useState({ partnerName: '', partnerType: 'University', contactName: '', contactEmail: '' });
  const [showKeyModal, setShowKeyModal] = useState(false);
  const [keyLabel, setKeyLabel] = useState('');
  const [keyScopes, setKeyScopes] = useState('read:students,read:assets');

  useEffect(() => {
    setSection(initialSection);
  }, [initialSection]);

  const loadData = async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const [eco, integ] = await Promise.all([
        enterpriseV15Api.getPartnershipsOverview().catch(() => null),
        enterpriseV15Api.getIntegrationsOverview().catch(() => null),
      ]);
      if (eco) {
        setPartnerships(eco.partnerships || []);
        setPlacements(eco.employerPlacements || []);
        setSponsors(eco.sponsorCommitments || []);
        setCampuses(eco.campuses || []);
        setMultiCampusGov(eco.multiCampusGovernance || {});
      }
      if (integ) {
        setApiKeys(integ.apiKeys || []);
        setWebhooks(integ.webhooks || []);
        setImportJobs(integ.importJobs || []);
      }
    } catch (err: any) {
      setErrorMsg(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  return (
    <div className="space-y-6">
      <div className="p-6 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-blue-700 dark:text-blue-400">
            External Ecosystem &amp; Enterprise Developer Platform
          </p>
          <h1 className="text-2xl font-black text-slate-900 dark:text-white mt-1">
            {section === 'ecosystem' ? 'Partnerships, Placements & Multi-Campus' : 'Developer API, Webhooks & Bulk Import/Export'}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-2xl">
            Coordinate partner universities, employer attachments, donor commitments, multi-campus governance boundaries, SHA-256 scoped API credentials, HMAC webhooks, and safe duplicate-checked bulk imports.
          </p>
        </div>

        <div className="flex flex-wrap gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setSection('ecosystem')}
            className={`px-3.5 py-2 min-h-[40px] rounded-xl text-xs font-semibold whitespace-nowrap cursor-pointer ${
              section === 'ecosystem' ? 'bg-blue-700 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
            }`}
          >
            Ecosystem &amp; Campuses
          </button>
          <button
            type="button"
            onClick={() => setSection('integrations')}
            className={`px-3.5 py-2 min-h-[40px] rounded-xl text-xs font-semibold whitespace-nowrap cursor-pointer ${
              section === 'integrations' ? 'bg-blue-700 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
            }`}
          >
            Developer API &amp; Import
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4" /> <span>{errorMsg}</span>
        </div>
      )}
      {successMsg && (
        <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 text-xs flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4" /> <span>{successMsg}</span>
        </div>
      )}

      {loading ? (
        <div className="p-8 text-center text-xs text-slate-500">Loading workspace...</div>
      ) : section === 'ecosystem' ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="p-5 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold flex items-center gap-2"><Handshake className="w-4 h-4 text-blue-600" /> External Partners ({partnerships.length})</h3>
              <button type="button" onClick={() => setShowPartnerModal(true)} className="px-3 py-1.5 rounded-lg bg-blue-700 text-white text-xs font-semibold flex items-center gap-1 cursor-pointer">
                <Plus className="w-3.5 h-3.5" /> Add Partner
              </button>
            </div>
            {partnerships.length === 0 ? (
              <p className="text-xs text-slate-500">No university, NGO, employer, or sponsor partners registered yet.</p>
            ) : (
              partnerships.map((p) => (
                <div key={p.id} className="py-2.5 border-b border-slate-100 dark:border-slate-800 text-xs flex justify-between">
                  <div>
                    <p className="font-bold text-slate-900 dark:text-white">{p.partnerName}</p>
                    <p className="text-slate-500">{p.partnerType} · {p.contactName || 'Partner Liaison'}</p>
                  </div>
                  <span className="font-semibold text-emerald-700 dark:text-emerald-400">{p.agreementStatus}</span>
                </div>
              ))
            )}
          </div>

          <div className="p-5 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 space-y-3">
            <h3 className="text-sm font-bold flex items-center gap-2"><Building2 className="w-4 h-4 text-blue-600" /> Multi-Campus Governance &amp; Placements</h3>
            <div className="text-xs space-y-1.5 pb-3 border-b border-slate-100 dark:border-slate-800">
              <p>Operating Mode: <strong>{multiCampusGov.mode || 'SINGLE_INSTITUTION'}</strong> ({campuses.length} campus record(s))</p>
              <p className="text-slate-500">Centralized Finance: {multiCampusGov.centralizedFinance ? 'Enabled' : 'Local'} · Centralized Rules: {multiCampusGov.centralizedPolicy ? 'Enabled' : 'Local'}</p>
            </div>
            <div className="text-xs space-y-2">
              <p className="font-semibold text-slate-500">Employer Placements ({placements.length}) &amp; Sponsor Commitments ({sponsors.length})</p>
              {placements.map((pl) => (
                <div key={pl.id} className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800">
                  <span>{pl.employerName} ({pl.programmeOrTrade})</span>
                  <span className="tabular-nums">{pl.slotsAvailable} slots</span>
                </div>
              ))}
              {sponsors.map((sp) => (
                <div key={sp.id} className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800">
                  <span>{sp.sponsorName} — {sp.commitmentTitle}</span>
                  <span className="tabular-nums font-semibold">{formatUGX(sp.totalCommittedUGX || 0)}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          {newRawKey && (
            <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-700 text-xs space-y-1">
              <p className="font-bold text-amber-900 dark:text-amber-200">Copy API Key Now (Shown Once Only):</p>
              <code className="block font-mono bg-white dark:bg-slate-900 p-2 rounded border border-amber-200 dark:border-amber-800 select-all">{newRawKey}</code>
            </div>
          )}
          {newWebhookSecret && (
            <div className="p-4 rounded-xl bg-blue-50 dark:bg-blue-950/40 border border-blue-300 dark:border-blue-700 text-xs space-y-1">
              <p className="font-bold">Webhook HMAC-SHA256 Signing Secret:</p>
              <code className="block font-mono bg-white dark:bg-slate-900 p-2 rounded border select-all">{newWebhookSecret}</code>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* API Keys */}
            <div className="p-5 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold flex items-center gap-2"><Key className="w-4 h-4 text-blue-600" /> Scoped API Keys ({apiKeys.length})</h3>
                <button type="button" onClick={() => setShowKeyModal(true)} className="px-3 py-1.5 rounded-lg bg-blue-700 text-white text-xs font-semibold cursor-pointer">
                  + Generate API Key
                </button>
              </div>
              {apiKeys.length === 0 ? (
                <p className="text-xs text-slate-500">No external API credentials issued yet.</p>
              ) : (
                apiKeys.map((k) => (
                  <div key={k.id} className="py-2.5 border-b border-slate-100 dark:border-slate-800 text-xs flex justify-between items-center">
                    <div>
                      <p className="font-bold text-slate-900 dark:text-white">{k.label} <span className="font-mono text-slate-500">({k.keyPrefix})</span></p>
                      <p className="text-slate-500">Scopes: {(k.scopes || []).join(', ')} · {k.status}</p>
                    </div>
                    {k.status === 'Active' && (
                      <button
                        type="button"
                        onClick={async () => {
                          await enterpriseV15Api.revokeApiKey(k.id);
                          loadData();
                        }}
                        className="text-rose-600 font-semibold flex items-center gap-1 cursor-pointer"
                      >
                        <Ban className="w-3.5 h-3.5" /> Revoke
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>

            {/* Webhooks */}
            <div className="p-5 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold flex items-center gap-2"><Webhook className="w-4 h-4 text-blue-600" /> Signed Event Webhooks ({webhooks.length})</h3>
                <button
                  type="button"
                  onClick={async () => {
                    const res = await enterpriseV15Api.createWebhook({ name: 'Institutional Event Hook', targetUrl: 'https://hooks.institution.local/events' });
                    setNewWebhookSecret(res.signingSecret);
                    loadData();
                  }}
                  className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-semibold cursor-pointer"
                >
                  + Register Webhook
                </button>
              </div>
              {webhooks.length === 0 ? (
                <p className="text-xs text-slate-500">No outbound webhooks configured.</p>
              ) : (
                webhooks.map((w) => (
                  <div key={w.id} className="py-2.5 border-b border-slate-100 dark:border-slate-800 text-xs">
                    <p className="font-bold">{w.name}</p>
                    <p className="font-mono text-slate-500 truncate">{w.targetUrl}</p>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Safe Bulk Import & Export */}
          <div className="p-5 rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800 space-y-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="text-sm font-bold flex items-center gap-2"><Upload className="w-4 h-4 text-blue-600" /> Validated Bulk Import &amp; Structured Exports</h3>
              <div className="flex flex-wrap gap-2">
                {(['assets', 'inventory', 'procurement', 'service_tickets'] as const).map((ent) => (
                  <button
                    key={ent}
                    type="button"
                    onClick={() => enterpriseV15Api.exportStructuredCsv(ent)}
                    className="px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 font-semibold flex items-center gap-1 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" /> CSV: {ent}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-3">
              <select value={importEntity} onChange={(e) => setImportEntity(e.target.value as any)} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900">
                <option value="inventory">Inventory Items</option>
                <option value="assets">Fixed Assets</option>
                <option value="students">Students</option>
              </select>
              <button
                type="button"
                onClick={async () => {
                  const res = await enterpriseV15Api.previewBulkImport({ entity: importEntity, csvText: importCsv });
                  setPreviewResult(res);
                }}
                className="px-4 py-2 rounded-lg bg-blue-700 text-white font-semibold cursor-pointer"
              >
                Preview &amp; Check Duplicates
              </button>
            </div>
            <textarea rows={3} value={importCsv} onChange={(e) => setImportCsv(e.target.value)} className="w-full font-mono p-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950" />

            {previewResult && (
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
                <span className="tabular-nums">
                  Valid: <strong>{previewResult.validCount}</strong> · Duplicates Blocked: <strong>{previewResult.duplicateCount}</strong> · Invalid: <strong>{previewResult.invalidCount}</strong>
                </span>
                {previewResult.validCount > 0 && (
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await enterpriseV15Api.commitBulkImport({ entity: importEntity, rows: previewResult.validRows });
                      setPreviewResult(null);
                      setSuccessMsg(`Imported ${res.job?.importedCount || 0} validated record(s); skipped ${res.job?.skippedDuplicates || 0} duplicates.`);
                      loadData();
                    }}
                    className="px-3 py-1.5 rounded-lg bg-emerald-700 text-white font-semibold cursor-pointer"
                  >
                    Commit {previewResult.validCount} Valid Row(s)
                  </button>
                )}
              </div>
            )}
            {importJobs.length > 0 && (
              <p className="text-slate-500">Latest Import: {importJobs[0].entity} — {importJobs[0].importedCount} imported</p>
            )}
          </div>
        </div>
      )}

      {/* Partner Modal */}
      <Modal isOpen={showPartnerModal} onClose={() => setShowPartnerModal(false)} title="Add Ecosystem Partner">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            await enterpriseV15Api.createPartnership(partnerForm);
            setShowPartnerModal(false);
            setPartnerForm({ partnerName: '', partnerType: 'University', contactName: '', contactEmail: '' });
            loadData();
          }}
          className="space-y-3 text-xs"
        >
          <input required placeholder="Organization / Partner Name" value={partnerForm.partnerName} onChange={(e) => setPartnerForm({ ...partnerForm, partnerName: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900" />
          <select value={partnerForm.partnerType} onChange={(e) => setPartnerForm({ ...partnerForm, partnerType: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900">
            <option>University</option>
            <option>Employer</option>
            <option>NGO</option>
            <option>Donor / Sponsor</option>
            <option>Supplier</option>
          </select>
          <input placeholder="Contact Person" value={partnerForm.contactName} onChange={(e) => setPartnerForm({ ...partnerForm, contactName: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900" />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowPartnerModal(false)} className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700">Cancel</button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-blue-700 text-white font-semibold">Save Partner</button>
          </div>
        </form>
      </Modal>

      {/* API Key Modal */}
      <Modal isOpen={showKeyModal} onClose={() => setShowKeyModal(false)} title="Issue Scoped API Key">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const res = await enterpriseV15Api.createApiKey({
              label: keyLabel,
              scopes: keyScopes.split(',').map((s) => s.trim()).filter(Boolean),
            });
            setNewRawKey(res.plaintextKey);
            setShowKeyModal(false);
            setKeyLabel('');
            loadData();
          }}
          className="space-y-3 text-xs"
        >
          <input required placeholder="Integration Label (e.g. Finance ERP Sync)" value={keyLabel} onChange={(e) => setKeyLabel(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900" />
          <input placeholder="Scopes (comma-separated)" value={keyScopes} onChange={(e) => setKeyScopes(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900" />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowKeyModal(false)} className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700">Cancel</button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-blue-700 text-white font-semibold">Generate Key</button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
