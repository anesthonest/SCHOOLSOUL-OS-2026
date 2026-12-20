import React, { useEffect, useState } from 'react';
import { X, Globe, MapPin, Award, Search, ShieldCheck } from 'lucide-react';
import { fetchPublicEcosystemDirectory } from '../../services/v18EcosystemApi';

interface PublicEcosystemDirectoryModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const PublicEcosystemDirectoryModal: React.FC<PublicEcosystemDirectoryModalProps> = ({ isOpen, onClose }) => {
  const [loading, setLoading] = useState(false);
  const [query, setQuery] = useState('');
  const [sector, setSector] = useState('');
  const [data, setData] = useState<any>({
    institutions: [],
    publicOpportunities: [],
    mapPinsCount: 0,
    coordinatesPolicy: '',
  });

  const loadDirectory = async () => {
    setLoading(true);
    try {
      const res = await fetchPublicEcosystemDirectory({ q: query, sector });
      setData(res);
    } catch {
      // ignore fetch issue quietly
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      loadDirectory();
    }
  }, [isOpen, sector]);

  if (!isOpen) return null;

  const mapInstitutions = (data.institutions || []).filter((i: any) => i.verifiedCoordinates);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/80 backdrop-blur-sm overflow-y-auto">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Public Education Network & Verified Map"
        className="w-full max-w-5xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl p-5 sm:p-6 my-8 space-y-5"
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-4">
          <div>
            <h2 className="text-lg sm:text-xl font-black text-slate-900 dark:text-white flex items-center gap-2">
              <Globe className="w-5 h-5 text-blue-600 dark:text-blue-400" />
              Public Education Network, Verified Map & Open Opportunities
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              {data.coordinatesPolicy || 'Only institutions that explicitly set profileVisibility=public are listed. Zero learner or financial PII exposed.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Public Network Directory"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-800 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Search & Filter */}
        <div className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3.5" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search verified public schools, universities, TVET..."
              className="w-full min-h-[44px] pl-9 pr-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
            />
          </div>
          <select
            value={sector}
            onChange={(e) => setSector(e.target.value)}
            className="min-h-[44px] px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
          >
            <option value="">All Sectors</option>
            <option value="PRIMARY">Primary & Nursery</option>
            <option value="SECONDARY">Secondary</option>
            <option value="HIGHER_EDUCATION">Higher Education & TVET</option>
          </select>
          <button
            type="button"
            onClick={loadDirectory}
            className="min-h-[44px] px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold cursor-pointer"
          >
            Search Directory
          </button>
        </div>

        {loading ? (
          <div className="p-8 text-center text-xs text-slate-500">Loading public education directory...</div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            {/* Verified Coordinate Map Visualizer */}
            <div className="bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                  <MapPin className="w-4 h-4 text-blue-600" /> Verified Discovery Map
                </h3>
                <span className="text-[11px] font-bold text-slate-500 tabular-nums">{mapInstitutions.length} Pins</span>
              </div>
              {mapInstitutions.length === 0 ? (
                <div className="p-6 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 text-center text-xs text-slate-500">
                  No verified institution coordinates published yet. Coordinates are never fabricated or guessed.
                </div>
              ) : (
                <div className="space-y-2">
                  <svg viewBox="0 0 300 180" className="w-full h-40 rounded-lg bg-slate-200/70 dark:bg-slate-900 border border-slate-300 dark:border-slate-800">
                    <line x1="0" y1="90" x2="300" y2="90" stroke="currentColor" className="text-slate-300 dark:text-slate-700" strokeDasharray="3 3" />
                    <line x1="150" y1="0" x2="150" y2="180" stroke="currentColor" className="text-slate-300 dark:text-slate-700" strokeDasharray="3 3" />
                    {mapInstitutions.map((inst: any, i: number) => {
                      const cx = Math.max(16, Math.min(284, ((Number(inst.verifiedCoordinates.lng) + 180) / 360) * 300));
                      const cy = Math.max(16, Math.min(164, ((90 - Number(inst.verifiedCoordinates.lat)) / 180) * 180));
                      return (
                        <g key={inst.id || i}>
                          <circle cx={cx} cy={cy} r={6} className="fill-blue-600 stroke-white dark:stroke-slate-900" strokeWidth={2} />
                        </g>
                      );
                    })}
                  </svg>
                  <div className="space-y-1.5 max-h-40 overflow-y-auto">
                    {mapInstitutions.map((inst: any) => (
                      <div key={inst.id} className="p-2 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-[11px]">
                        <p className="font-bold text-slate-900 dark:text-white">{inst.institutionName}</p>
                        <p className="text-slate-500 font-mono">
                          Lat {inst.verifiedCoordinates.lat}, Lng {inst.verifiedCoordinates.lng}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Public Verified Institutions & Opportunities */}
            <div className="lg:col-span-2 space-y-4">
              <div className="space-y-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                  Public Institutions ({data.institutions?.length || 0})
                </h3>
                {data.institutions?.length === 0 ? (
                  <p className="text-xs text-slate-500 p-4 rounded-xl border border-slate-200 dark:border-slate-800">
                    No institutions have published public directory profiles matching your filter yet.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-60 overflow-y-auto">
                    {data.institutions.map((inst: any) => (
                      <div key={inst.id} className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-xs text-slate-900 dark:text-white truncate">{inst.institutionName}</span>
                          {inst.verificationStatus === 'VERIFIED' && (
                            <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                          )}
                        </div>
                        <p className="text-[11px] text-slate-500">{inst.operatingSector} · {inst.country}</p>
                        <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-2">{inst.summary}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="space-y-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                  <Award className="w-3.5 h-3.5 text-amber-600" /> Public Scholarships & Exchange Opportunities ({data.publicOpportunities?.length || 0})
                </h3>
                {data.publicOpportunities?.length === 0 ? (
                  <p className="text-xs text-slate-500 p-4 rounded-xl border border-slate-200 dark:border-slate-800">
                    No public open opportunities currently listed.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-44 overflow-y-auto">
                    {data.publicOpportunities.map((op: any) => (
                      <div key={op.id} className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs">
                        <p className="font-bold text-slate-900 dark:text-white">{op.title}</p>
                        <p className="text-[11px] text-slate-500">{op.category} · {op.sponsorName}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
