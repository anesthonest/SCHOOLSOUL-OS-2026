import React, { useState, useEffect } from 'react';
import { Sparkles, Tag, ArrowRight } from 'lucide-react';
import type { MarketplaceBanner } from '../../types';
import { fetchMarketBanners } from '../../services/marketplaceApi';

interface Props {
  onSelectCategory?: (category: string) => void;
  onOpenCreateListing?: () => void;
}

export const MarketBannerCarousel: React.FC<Props> = ({
  onSelectCategory,
  onOpenCreateListing,
}) => {
  const [banners, setBanners] = useState<MarketplaceBanner[]>([]);
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    fetchMarketBanners().then((res) => {
      if (res.success && res.data && res.data.length > 0) {
        setBanners(res.data);
      } else {
        setBanners([
          {
            id: 'banner-default-1',
            schoolId: 'school-001',
            title: 'Student Innovation & Vocational Showcase',
            subtitle: 'Support young student entrepreneurs, organic science apiary honey, handcrafted arts, and robotics prototypes!',
            badge: 'Annual Enterprise Fair',
            actionText: 'Explore Inventions',
            actionCategory: 'Innovation Product',
            bgColor: 'from-amber-600 to-amber-900',
            isActive: true,
          },
          {
            id: 'banner-default-2',
            schoolId: 'school-001',
            title: 'School Canteen Fast Pass',
            subtitle: 'Pre-order healthy hot lunches and break snacks. Skip long queues with verified QR pickup at the canteen counter.',
            badge: 'Break & Lunch Fast Track',
            actionText: 'Order Canteen Snacks',
            actionCategory: 'School Canteen & Snacks',
            bgColor: 'from-emerald-700 to-teal-950',
            isActive: true,
          },
        ]);
      }
    });
  }, []);

  if (banners.length === 0) return null;

  const currentBanner = banners[activeIndex] || banners[0];

  return (
    <div className="relative overflow-hidden rounded-2xl bg-white dark:bg-[#0b1429] border border-slate-200 dark:border-slate-800">
      <div className="p-6 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
        <div className="max-w-2xl space-y-2.5">
          {currentBanner.badge && (
            <div className="inline-flex items-center gap-1.5 text-amber-600 dark:text-amber-400 text-xs font-semibold uppercase tracking-wider">
              <Sparkles className="w-3.5 h-3.5" />
              <span>{currentBanner.badge}</span>
            </div>
          )}

          <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white leading-tight">
            {currentBanner.title}
          </h2>

          <p className="text-slate-600 dark:text-slate-300 text-xs sm:text-sm leading-relaxed">
            {currentBanner.subtitle}
          </p>

          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            {currentBanner.actionText && (
              <button
                type="button"
                onClick={() => {
                  if (currentBanner.actionCategory && onSelectCategory) {
                    onSelectCategory(currentBanner.actionCategory);
                  }
                }}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-xs transition-colors cursor-pointer"
              >
                <span>{currentBanner.actionText}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            )}

            {onOpenCreateListing && (
              <button
                type="button"
                onClick={onOpenCreateListing}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-white font-medium text-xs border border-slate-200 dark:border-slate-700 transition-colors cursor-pointer"
              >
                <Tag className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                <span>Sell Student Product</span>
              </button>
            )}
          </div>
        </div>

        {banners.length > 1 && (
          <div className="flex md:flex-col items-center gap-2 self-center md:self-auto">
            {banners.map((_, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => setActiveIndex(idx)}
                aria-label={`Slide ${idx + 1}`}
                className={`transition-all rounded-full cursor-pointer ${
                  idx === activeIndex
                    ? 'w-7 h-2 bg-amber-500'
                    : 'w-2 h-2 bg-slate-300 dark:bg-slate-700 hover:bg-slate-400 dark:hover:bg-slate-600'
                }`}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
