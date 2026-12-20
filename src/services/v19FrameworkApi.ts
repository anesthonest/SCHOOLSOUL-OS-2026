import { apiClient, API_BASE } from './api';
import { db } from '../db/indexedDB';

async function parseJsonOrThrow(res: Response) {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

// Public onboarding catalogs
export async function fetchPublicV19Countries() {
  const res = await fetch(`${API_BASE}/v19/countries/public`);
  return parseJsonOrThrow(res);
}

export async function fetchPublicV19Languages() {
  const res = await fetch(`${API_BASE}/v19/languages/public`);
  return parseJsonOrThrow(res);
}

// Country Packs & Institution Country Config
export async function fetchV19CountryPacks() {
  return parseJsonOrThrow(await apiClient.get('/v19/countries'));
}

export async function createV19CountryPack(payload: any) {
  return parseJsonOrThrow(await apiClient.post('/v19/countries', payload));
}

export async function versionV19CountryPack(countryCode: string, payload: any) {
  return parseJsonOrThrow(await apiClient.put(`/v19/countries/${encodeURIComponent(countryCode)}/version`, payload));
}

export async function fetchV19SchoolCountryConfig() {
  const data = await parseJsonOrThrow(await apiClient.get('/v19/school-config'));
  try {
    if (data?.config) {
      await db.v19CountryCache.put({
        id: data.config.schoolId,
        schoolId: data.config.schoolId,
        countryCode: data.config.countryCode,
        preferredLanguage: data.config.preferredLanguage,
        countryPack: data.countryPack,
        schoolConfig: data.config,
        syncedAt: new Date().toISOString(),
      });
    }
  } catch {}
  return data;
}

export async function updateV19SchoolCountryConfig(payload: any) {
  return parseJsonOrThrow(await apiClient.put('/v19/school-config', payload));
}

// Language Packs & User Preference
export async function fetchV19Languages() {
  const data = await parseJsonOrThrow(await apiClient.get('/v19/languages'));
  try {
    if (Array.isArray(data?.languages)) {
      await db.v19LanguagePacks.bulkPut(data.languages);
    }
  } catch {}
  return data;
}

export async function registerV19LanguagePack(payload: any) {
  return parseJsonOrThrow(await apiClient.post('/v19/languages', payload));
}

export async function saveV19LanguagePreference(languageCode: string) {
  return parseJsonOrThrow(await apiClient.put('/v19/languages/preference', { languageCode }));
}

export async function fetchV19AuditLogs() {
  return parseJsonOrThrow(await apiClient.get('/v19/audit'));
}

// Qualification Frameworks & Mapping
export async function fetchV19QualificationFrameworks() {
  return parseJsonOrThrow(await apiClient.get('/v19/frameworks'));
}

export async function createV19QualificationFramework(payload: any) {
  return parseJsonOrThrow(await apiClient.post('/v19/frameworks', payload));
}

export async function fetchV19QualificationMappings() {
  return parseJsonOrThrow(await apiClient.get('/v19/qualifications/mappings'));
}

export async function evaluateV19QualificationMapping(payload: any) {
  return parseJsonOrThrow(await apiClient.post('/v19/qualifications/map', payload));
}

export async function reviewV19QualificationMapping(id: string, payload: { decisionStatus: string; reviewerNotes?: string }) {
  return parseJsonOrThrow(await apiClient.post(`/v19/qualifications/mappings/${encodeURIComponent(id)}/review`, payload));
}

// Cross-Border Mobility 2.0
export async function fetchV19MobilityCases() {
  return parseJsonOrThrow(await apiClient.get('/v19/mobility-v2/cases'));
}

export async function createV19MobilityCase(payload: any) {
  return parseJsonOrThrow(await apiClient.post('/v19/mobility-v2/cases', payload));
}

export async function approveV19MobilityCase(id: string) {
  return parseJsonOrThrow(await apiClient.post(`/v19/mobility-v2/cases/${encodeURIComponent(id)}/receive-approve`, {}));
}

// Global Institutional Verification
export async function fetchV19VerificationOverview() {
  return parseJsonOrThrow(await apiClient.get('/v19/verification'));
}

export async function submitV19Verification(payload: any) {
  return parseJsonOrThrow(await apiClient.post('/v19/verification/submit', payload));
}

export async function reviewV19Verification(id: string, payload: { targetStatus: string; reviewNote: string; accessReason: string }) {
  return parseJsonOrThrow(await apiClient.post(`/v19/verification/${encodeURIComponent(id)}/review`, payload));
}

// Global Multi-Currency Finance & FX
export async function fetchV19FinanceOverview() {
  return parseJsonOrThrow(await apiClient.get('/v19/finance/overview'));
}

export async function updateV19ExchangeRate(payload: { currencyCode: string; ratePerUSD: number; rateSource?: string }) {
  return parseJsonOrThrow(await apiClient.put('/v19/finance/exchange-rates', payload));
}

export async function createV19MultiCurrencyInvoice(payload: any) {
  return parseJsonOrThrow(await apiClient.post('/v19/finance/invoices', payload));
}

export async function issueV19MultiCurrencyReceipt(invoiceId: string) {
  return parseJsonOrThrow(await apiClient.post(`/v19/finance/invoices/${encodeURIComponent(invoiceId)}/receipt`, {}));
}

// Country-Aware Authority Adapters
export async function fetchV19AuthorityOverview() {
  return parseJsonOrThrow(await apiClient.get('/v19/authority/overview'));
}

export async function prepareV19AuthoritySubmission(payload: { adapterId: string; reportingPeriod: string; format?: string }) {
  return parseJsonOrThrow(await apiClient.post('/v19/authority/submissions/prepare', payload));
}

export async function dispatchV19AuthoritySubmission(id: string) {
  return parseJsonOrThrow(await apiClient.post(`/v19/authority/submissions/${encodeURIComponent(id)}/dispatch`, {}));
}

export async function acknowledgeV19AuthoritySubmission(id: string, payload: { decision: 'ACKNOWLEDGED' | 'REJECTED'; externalReceiptNumber?: string; errorNote?: string }) {
  return parseJsonOrThrow(await apiClient.post(`/v19/authority/submissions/${encodeURIComponent(id)}/acknowledge`, payload));
}

// Continental Benchmarking & Offline Bootstrap
export async function fetchV19IntelligenceBenchmark(countryCode?: string) {
  const qs = countryCode ? `?countryCode=${encodeURIComponent(countryCode)}` : '';
  return parseJsonOrThrow(await apiClient.get(`/v19/intelligence/benchmarking${qs}`));
}

export async function syncV19OfflineBootstrap() {
  const data = await parseJsonOrThrow(await apiClient.get('/v19/offline/bootstrap'));
  try {
    if (data?.schoolConfig) {
      await db.v19CountryCache.put({
        id: data.schoolConfig.schoolId,
        schoolId: data.schoolConfig.schoolId,
        countryCode: data.schoolConfig.countryCode,
        preferredLanguage: data.schoolConfig.preferredLanguage,
        countryPack: data.countryPack,
        schoolConfig: data.schoolConfig,
        syncedAt: data.syncedAt,
      });
    }
    if (Array.isArray(data?.languagePacks)) {
      await db.v19LanguagePacks.bulkPut(data.languagePacks);
    }
  } catch {}
  return data;
}
