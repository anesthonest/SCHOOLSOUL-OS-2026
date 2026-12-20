import React, { useEffect, useState } from 'react';
import { Globe, Languages, Lock, Plus, RefreshCw, ShieldAlert, CheckCircle2 } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { Select } from '../../components/ui/Select';
import { useToast } from '../../context/ToastContext';
import { useLocalization } from '../../context/LocalizationContext';
import {
  createV19CountryPack,
  fetchV19CountryPacks,
  fetchV19Languages,
  fetchV19SchoolCountryConfig,
  registerV19LanguagePack,
  saveV19LanguagePreference,
  syncV19OfflineBootstrap,
  updateV19SchoolCountryConfig,
  versionV19CountryPack,
} from '../../services/v19FrameworkApi';

export const GlobalCountryConfigPage: React.FC = () => {
  const { showSuccess, showError } = useToast();
  const { t, language, direction, setLanguage, registerPack } = useLocalization();

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string>('');
  const [packs, setPacks] = useState<any[]>([]);
  const [config, setConfig] = useState<any>(null);
  const [activeSector, setActiveSector] = useState<string>('SECONDARY');
  const [languages, setLanguages] = useState<any[]>([]);

  // Active settings form
  const [selectedCountry, setSelectedCountry] = useState('UG');
  const [selectedLang, setSelectedLang] = useState(language);
  const [currencyCode, setCurrencyCode] = useState('UGX');
  const [timeZone, setTimeZone] = useState('Africa/Kampala');
  const [retentionDays, setRetentionDays] = useState('2555');
  const [saving, setSaving] = useState(false);

  // Create custom country pack form
  const [showNewPack, setShowNewPack] = useState(false);
  const [newCC, setNewCC] = useState('');
  const [newCountryName, setNewCountryName] = useState('');
  const [newAuthority, setNewAuthority] = useState('');
  const [newCurrCode, setNewCurrCode] = useState('USD');

  // Create custom language pack form
  const [showNewLang, setShowNewLang] = useState(false);
  const [langCode, setLangCode] = useState('');
  const [langName, setLangName] = useState('');
  const [langNative, setLangNative] = useState('');
  const [langDir, setLangDir] = useState<'ltr' | 'rtl'>('ltr');

  const loadAll = async () => {
    setLoading(true);
    setLoadError('');
    try {
      const [pRes, cRes, lRes] = await Promise.all([
        fetchV19CountryPacks(),
        fetchV19SchoolCountryConfig(),
        fetchV19Languages(),
      ]);
      setPacks(pRes.countryPacks || []);
      setConfig(cRes.config || null);
      setActiveSector(cRes.activeSector || 'SECONDARY');
      if (cRes.config) {
        setSelectedCountry(cRes.config.countryCode || 'UG');
        setSelectedLang(cRes.config.preferredLanguage || 'en');
        setCurrencyCode(cRes.config.currencyCode || 'UGX');
        setTimeZone(cRes.config.timeZone || 'Africa/Kampala');
        setRetentionDays(String(cRes.config.retentionDays || 2555));
      }
      const loadedLangs = lRes.languages || [];
      setLanguages(loadedLangs);
      for (const lp of loadedLangs) {
        if (lp?.code && lp?.name) {
          registerPack({
            code: lp.code,
            name: lp.name,
            nativeName: lp.nativeName || lp.name,
            direction: lp.direction === 'rtl' ? 'rtl' : 'ltr',
            translations: lp.translations || {},
          });
        }
      }
    } catch (err: any) {
      const msg = err.message || 'Failed to load Global Country Configuration';
      setLoadError(msg);
      showError(msg);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const handleSaveSchoolConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await updateV19SchoolCountryConfig({
        countryCode: selectedCountry,
        preferredLanguage: selectedLang,
        currencyCode,
        timeZone,
        retentionDays: Number(retentionDays || 2555),
      });
      await saveV19LanguagePreference(selectedLang).catch(() => {});
      setLanguage(selectedLang);
      setConfig(res.config);
      showSuccess(`Saved country config (${res.config.countryCode} / ${res.config.currencyCode}). Operating sector remains locked: ${res.activeSector}.`);
    } catch (err: any) {
      showError(err.message || 'Failed to update country configuration');
    } finally {
      setSaving(false);
    }
  };

  const handleCreateCustomPack = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await createV19CountryPack({
        countryCode: newCC,
        countryName: newCountryName,
        nationalEducationAuthority: newAuthority,
        currency: { code: newCurrCode, symbol: newCurrCode, name: newCurrCode, decimalDigits: 2, localeFormat: 'en-US' },
      });
      showSuccess(`Custom country pack ${newCC.toUpperCase()} added with version 2026.19.0`);
      setShowNewPack(false);
      setNewCC('');
      setNewCountryName('');
      setNewAuthority('');
      loadAll();
    } catch (err: any) {
      showError(err.message);
    }
  };

  const handleBumpVersion = async (cc: string, curVer: string) => {
    try {
      const nextVer = `${curVer.split('.').slice(0, 2).join('.')}.${Number(curVer.split('.')[2] || 0) + 1}`;
      await versionV19CountryPack(cc, {
        newVersion: nextVer,
        changeSummary: 'Reviewed national calendar & grading configuration',
      });
      showSuccess(`${cc} Country Pack bumped to v${nextVer}`);
      loadAll();
    } catch (err: any) {
      showError(err.message);
    }
  };

  const handleCreateLanguage = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await registerV19LanguagePack({
        code: langCode,
        name: langName,
        nativeName: langNative,
        direction: langDir,
        translations: { 'nav.globalFramework': `${langName} — Country & Language` },
      });
      registerPack({
        code: res.languagePack.code,
        name: res.languagePack.name,
        nativeName: res.languagePack.nativeName,
        direction: res.languagePack.direction,
        translations: res.languagePack.translations || {},
      });
      showSuccess(`Language pack '${res.languagePack.name}' (${res.languagePack.direction.toUpperCase()}) registered.`);
      setShowNewLang(false);
      setLangCode('');
      setLangName('');
      setLangNative('');
      loadAll();
    } catch (err: any) {
      showError(err.message);
    }
  };

  const handleCacheOffline = async () => {
    try {
      const bundle = await syncV19OfflineBootstrap();
      showSuccess(`Cached offline pack (${bundle.countryPack?.countryCode || 'UG'}) & ${bundle.languagePacks?.length || 0} language packs locally.`);
    } catch (err: any) {
      showError(err.message);
    }
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-10">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2.5">
            <Globe className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0" />
            <span>{t('nav.globalFramework', 'Global Country & Multilingual Framework')}</span>
          </h2>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 mt-1">
            Configure country education frameworks, national calendars, grading scales, multilingual UI ({direction.toUpperCase()}), and data retention rules.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <Button variant="secondary" onClick={handleCacheOffline} className="min-h-[44px]">
            <RefreshCw className="w-4 h-4 mr-1.5" />
            Sync Offline Cache
          </Button>
          <Button onClick={() => setShowNewPack(!showNewPack)} className="min-h-[44px]">
            <Plus className="w-4 h-4 mr-1.5" />
            Add Custom Country Pack
          </Button>
        </div>
      </div>

      {loadError && (
        <div className="bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3 text-xs text-rose-800 dark:text-rose-200">
          <span>{loadError}</span>
          <Button size="sm" variant="secondary" onClick={loadAll} className="min-h-[38px]">
            Retry Loading
          </Button>
        </div>
      )}

      {/* Regulatory & Sector Lock Notice */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 flex items-start gap-3">
          <Lock className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
          <div className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
            <p className="font-bold text-slate-900 dark:text-slate-100">V17 Sector Isolation Enforced: {activeSector}</p>
            <p className="mt-0.5">{t('onboarding.sectorLockedNote')}</p>
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 flex items-start gap-3">
          <ShieldAlert className="w-5 h-5 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
          <div className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
            <p className="font-bold text-slate-900 dark:text-slate-100">Country Regulatory Confirmation Notice</p>
            <p className="mt-0.5">{t('common.disclaimerCompliance')}</p>
          </div>
        </div>
      </div>

      {showNewPack && (
        <form onSubmit={handleCreateCustomPack} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 items-end">
          <Input label="ISO Code (e.g. MZ)" value={newCC} onChange={(e) => setNewCC(e.target.value)} required placeholder="MZ" />
          <Input label="Country Name" value={newCountryName} onChange={(e) => setNewCountryName(e.target.value)} required placeholder="Mozambique" />
          <Input label="National Authority" value={newAuthority} onChange={(e) => setNewAuthority(e.target.value)} required placeholder="MINEDH" />
          <Input label="Primary Currency" value={newCurrCode} onChange={(e) => setNewCurrCode(e.target.value)} required placeholder="MZN" />
          <div className="flex gap-2">
            <Button type="submit" className="min-h-[44px] flex-1">Create Pack</Button>
            <Button type="button" variant="secondary" onClick={() => setShowNewPack(false)} className="min-h-[44px]">Cancel</Button>
          </div>
        </form>
      )}

      {/* Institution Active Country & Multilingual Settings */}
      <form onSubmit={handleSaveSchoolConfig} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-5">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">Active Institution Country & Localization Profile</h3>
          {config?.countryPackVersion && (
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
              Pack v{config.countryPackVersion} · TZ: {config.timeZone}
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
          <Select
            label={t('onboarding.country', 'Operating Country')}
            value={selectedCountry}
            onChange={(e) => {
              const cc = e.target.value;
              setSelectedCountry(cc);
              const found = packs.find((p) => p.countryCode === cc);
              if (found) {
                setCurrencyCode(found.currency?.code || 'USD');
                setTimeZone(found.timeZone || 'UTC');
                setSelectedLang(found.defaultLanguageCode || 'en');
              }
            }}
            options={packs.map((p) => ({ value: p.countryCode, label: `${p.countryCode} — ${p.countryName}` }))}
          />
          <Select
            label={t('onboarding.preferredLanguage', 'Preferred Language')}
            value={selectedLang}
            onChange={(e) => setSelectedLang(e.target.value)}
            options={languages.map((l) => ({ value: l.code, label: `${l.nativeName} (${l.code.toUpperCase()} · ${l.direction.toUpperCase()})` }))}
          />
          <Input label="Primary Currency" value={currencyCode} onChange={(e) => setCurrencyCode(e.target.value.toUpperCase())} />
          <Input label="Time Zone" value={timeZone} onChange={(e) => setTimeZone(e.target.value)} />
          <Input label="Data Retention (Days)" type="number" value={retentionDays} onChange={(e) => setRetentionDays(e.target.value)} />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Active UI Direction: <strong className="text-slate-900 dark:text-slate-100">{direction.toUpperCase()}</strong> ({language.toUpperCase()})
          </p>
          <Button type="submit" disabled={saving || loading} className="min-h-[44px]">
            {saving ? 'Saving...' : t('common.save', 'Save Configuration')}
          </Button>
        </div>
      </form>

      {/* Multilingual Catalog & Extensibility */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between flex-wrap gap-3">
          <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Languages className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <span>Multilingual Language Packs & RTL Support</span>
          </h3>
          <Button variant="secondary" onClick={() => setShowNewLang(!showNewLang)} className="min-h-[44px]">
            <Plus className="w-4 h-4 mr-1.5" />
            Register Language Pack
          </Button>
        </div>

        {showNewLang && (
          <form onSubmit={handleCreateLanguage} className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
            <Input label="Code (e.g. om)" value={langCode} onChange={(e) => setLangCode(e.target.value)} required placeholder="om" />
            <Input label="Language Name" value={langName} onChange={(e) => setLangName(e.target.value)} required placeholder="Afaan Oromo" />
            <Input label="Native Label" value={langNative} onChange={(e) => setLangNative(e.target.value)} required placeholder="Oromiffa" />
            <Select
              label="Text Direction"
              value={langDir}
              onChange={(e) => setLangDir(e.target.value as 'ltr' | 'rtl')}
              options={[{ value: 'ltr', label: 'LTR (Left-to-Right)' }, { value: 'rtl', label: 'RTL (Right-to-Left)' }]}
            />
            <Button type="submit" className="min-h-[44px]">Save Pack</Button>
          </form>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          {languages.map((lp) => {
            const isActive = language === lp.code;
            return (
              <button
                key={lp.code}
                type="button"
                onClick={() => setLanguage(lp.code)}
                className={`text-left p-4 rounded-xl border transition-colors min-h-[44px] cursor-pointer ${
                  isActive
                    ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/30 dark:border-blue-500'
                    : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-sm text-slate-900 dark:text-slate-100">{lp.nativeName}</span>
                  <span className="text-[11px] font-semibold uppercase text-slate-500 dark:text-slate-400">{lp.direction}</span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">{lp.name} ({lp.code.toUpperCase()})</p>
                {isActive && (
                  <p className="text-[11px] font-semibold text-blue-600 dark:text-blue-400 mt-1.5 flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5" /> Active Language
                  </p>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Country Education Packs Registry */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-4">
        <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
          Configured Country Education Packs ({packs.length})
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {packs.map((pack) => (
            <div key={pack.countryCode} className="border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-2.5 flex flex-col justify-between">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="font-bold text-sm text-slate-900 dark:text-slate-100">
                    {pack.countryName} ({pack.countryCode})
                  </h4>
                  <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">v{pack.version}</span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-2">{pack.nationalEducationAuthority}</p>
                <div className="grid grid-cols-2 gap-2 text-[11px] text-slate-700 dark:text-slate-300 pt-1">
                  <div>Currency: <strong>{pack.currency?.code}</strong></div>
                  <div>Levels: <strong className="tabular-nums">{pack.educationLevels?.length || 0}</strong></div>
                  <div>Default Lang: <strong>{pack.defaultLanguageCode?.toUpperCase()}</strong></div>
                  <div>Period: <strong>{pack.calendar?.academicPeriodSystem}</strong></div>
                </div>
                <p className="text-[11px] text-amber-700 dark:text-amber-300 pt-1">
                  {pack.approvalStatus === 'REFERENCE_ENVIRONMENT'
                    ? 'Reference Environment (UG)'
                    : 'Requires Country Regulatory Confirmation'}
                </p>
              </div>
              <div className="flex items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => handleBumpVersion(pack.countryCode, pack.version)}
                  className="min-h-[40px] flex-1"
                >
                  New Version Snapshot
                </Button>
                <Button
                  size="sm"
                  onClick={() => {
                    setSelectedCountry(pack.countryCode);
                    setCurrencyCode(pack.currency?.code || 'USD');
                    setTimeZone(pack.timeZone || 'UTC');
                    setSelectedLang(pack.defaultLanguageCode || 'en');
                  }}
                  className="min-h-[40px]"
                >
                  Stage
                </Button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
