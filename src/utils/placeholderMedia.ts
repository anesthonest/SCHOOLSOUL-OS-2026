const CATEGORY_COLORS: Record<string, { bg: string; fg: string; accent: string }> = {
  'School Canteen & Snacks': { bg: '#ecfdf5', fg: '#065f46', accent: '#10b981' },
  'Agricultural Produce': { bg: '#fefce8', fg: '#854d0e', accent: '#eab308' },
  'Tech Projects': { bg: '#eff6ff', fg: '#1e40af', accent: '#3b82f6' },
  'Innovation Product': { bg: '#eef2ff', fg: '#3730a3', accent: '#6366f1' },
  'Art & Crafts': { bg: '#fdf2f8', fg: '#9d174d', accent: '#ec4899' },
  'Books & Stationery': { bg: '#f8fafc', fg: '#1e293b', accent: '#475569' },
};

export function getMarketPlaceholderDataUri(title: string, category?: string): string {
  const palette = (category && CATEGORY_COLORS[category]) || {
    bg: '#f1f5f9',
    fg: '#0f172a',
    accent: '#2563eb',
  };
  const safeTitle = (title || 'SchoolSoul Enterprise')
    .replace(/[<>&"']/g, '')
    .slice(0, 28);
  const safeCat = (category || 'School Enterprise')
    .replace(/[<>&"']/g, '')
    .slice(0, 26);

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="450" viewBox="0 0 600 450"><rect width="600" height="450" fill="${palette.bg}"/><rect x="36" y="36" width="528" height="378" rx="20" fill="#ffffff" fill-opacity="0.72" stroke="${palette.accent}" stroke-opacity="0.25" stroke-width="2"/><circle cx="300" cy="175" r="46" fill="${palette.accent}" fill-opacity="0.14"/><path d="M276 175h48M300 151v48" stroke="${palette.accent}" stroke-width="4" stroke-linecap="round"/><text x="300" y="264" text-anchor="middle" font-family="system-ui, -apple-system, sans-serif" font-size="14" font-weight="700" fill="${palette.accent}">${safeCat}</text><text x="300" y="294" text-anchor="middle" font-family="system-ui, -apple-system, sans-serif" font-size="18" font-weight="700" fill="${palette.fg}">${safeTitle}</text></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
