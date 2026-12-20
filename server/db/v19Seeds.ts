import { CountryFrameworkRegistry } from '../../src/framework/countryRegistry';

export function buildV19CountryPackRecords(now = new Date().toISOString()) {
  const packs = CountryFrameworkRegistry.getAllCountryPacks();
  return packs.map((pack) => {
    const isUg = pack.countryCode === 'UG';
    return {
      id: `v19-cpack-${pack.countryCode}`,
      countryCode: pack.countryCode,
      countryName: pack.countryName,
      officialFlagEmoji: pack.officialFlagEmoji,
      isoNumericCode:
        pack.countryCode === 'UG' ? '800' :
        pack.countryCode === 'KE' ? '404' :
        pack.countryCode === 'TZ' ? '834' :
        pack.countryCode === 'RW' ? '646' :
        pack.countryCode === 'BI' ? '108' :
        pack.countryCode === 'CD' ? '180' :
        pack.countryCode === 'SS' ? '728' :
        pack.countryCode === 'ET' ? '231' :
        pack.countryCode === 'GH' ? '288' :
        pack.countryCode === 'NG' ? '566' :
        pack.countryCode === 'ZA' ? '710' : '000',
      version: pack.packageVersion || '2026.19.0',
      status: 'ACTIVE',
      approvalStatus: isUg ? 'REFERENCE_ENVIRONMENT' : 'REQUIRES_COUNTRY_REGULATORY_CONFIRMATION',
      regulatoryConfirmationNote: isUg
        ? 'Initial reference environment; institution-specific examination & authority submissions still require institutional registration.'
        : 'Configurable country education pack. Official ministry/regulator compliance requires local country regulatory confirmation.',
      nationalEducationAuthority: pack.nationalEducationAuthority,
      defaultLanguage: pack.defaultLanguage,
      defaultLanguageCode: pack.supportedLanguages?.[0]?.code || 'en',
      supportedLanguages: pack.supportedLanguages || [{ code: 'en', name: 'English', isOfficial: true }],
      timeZone: pack.timeZone,
      currency: pack.currency,
      calendar: pack.calendar,
      educationLevels: pack.educationLevels,
      availableCurricula: pack.availableCurricula,
      gradingSystems: pack.gradingSystems,
      terminology: pack.terminology,
      paymentGateways: pack.paymentGateways,
      governmentReporting: pack.governmentReporting,
      dataPrivacyPolicy: {
        ...pack.dataPrivacyPolicy,
        legalComplianceVerified: false,
        requiresLocalLegalReview: true,
      },
      auditLog: [
        {
          version: pack.packageVersion || '2026.19.0',
          action: 'SEEDED_PACK',
          actor: 'V19 Migration Engine',
          timestamp: now,
        },
      ],
      createdAt: now,
      updatedAt: now,
    };
  });
}

export function buildV19LanguagePacks(now = new Date().toISOString()) {
  return [
    {
      id: 'lang-en',
      code: 'en',
      name: 'English',
      nativeName: 'English',
      direction: 'ltr',
      isFallback: true,
      coveragePercent: 100,
      status: 'ACTIVE',
      updatedAt: now,
    },
    {
      id: 'lang-sw',
      code: 'sw',
      name: 'Swahili',
      nativeName: 'Kiswahili',
      direction: 'ltr',
      isFallback: false,
      coveragePercent: 100,
      status: 'ACTIVE',
      updatedAt: now,
    },
    {
      id: 'lang-fr',
      code: 'fr',
      name: 'French',
      nativeName: 'Français',
      direction: 'ltr',
      isFallback: false,
      coveragePercent: 100,
      status: 'ACTIVE',
      updatedAt: now,
    },
    {
      id: 'lang-ar',
      code: 'ar',
      name: 'Arabic',
      nativeName: 'العربية',
      direction: 'rtl',
      isFallback: false,
      coveragePercent: 100,
      status: 'ACTIVE',
      updatedAt: now,
    },
    {
      id: 'lang-pt',
      code: 'pt',
      name: 'Portuguese',
      nativeName: 'Português',
      direction: 'ltr',
      isFallback: false,
      coveragePercent: 100,
      status: 'ACTIVE',
      updatedAt: now,
    },
  ];
}

export function buildV19QualificationFrameworks(now = new Date().toISOString()) {
  return [
    {
      id: 'qf-acqf',
      code: 'ACQF',
      name: 'African Continental Qualifications Framework (ACQF)',
      scope: 'CONTINENTAL',
      countryCode: 'AFRICA',
      version: '2026.1',
      authority: 'African Union / ACQF Policy Framework (Reference)',
      levels: [
        { level: 1, title: 'Basic / Foundation Learning', sector: 'PRIMARY', typicalCredential: 'Primary Completion / PLE / KCPE / CPE' },
        { level: 2, title: 'Lower Secondary Certificate', sector: 'SECONDARY', typicalCredential: 'Lower Secondary / Basic Ed (S1-S3, JSS)' },
        { level: 3, title: 'Upper Secondary / Vocational Trade', sector: 'SECONDARY', typicalCredential: 'O-Level (UCE / KCSE / BECE / WASSCE)' },
        { level: 4, title: 'Advanced Secondary / Post-Secondary TVET', sector: 'SECONDARY', typicalCredential: 'A-Level (UACE) / TVET National Certificate / Matric' },
        { level: 5, title: 'Higher Certificate / Diploma / TVET Level 5', sector: 'HIGHER_EDUCATION', typicalCredential: 'Ordinary Diploma / Higher National Diploma' },
        { level: 6, title: "Bachelor's / Honours Degree (LMD Licence)", sector: 'HIGHER_EDUCATION', typicalCredential: "Bachelor's Degree (3-4 Years, 180-240 ECTS / 360+ Credits)" },
        { level: 7, title: "Master's Degree", sector: 'HIGHER_EDUCATION', typicalCredential: "Master's Degree (LMD Master)" },
        { level: 8, title: 'Doctoral / PhD', sector: 'HIGHER_EDUCATION', typicalCredential: 'Doctorate' },
      ],
      createdAt: now,
    },
    {
      id: 'qf-iucea-eac',
      code: 'IUCEA-EAC',
      name: 'East African Qualifications Framework for Education & Training',
      scope: 'REGIONAL',
      countryCode: 'EAC',
      version: '2026.1',
      authority: 'Inter-University Council for East Africa (IUCEA) Reference',
      levels: [
        { level: 1, title: 'Primary Completion', sector: 'PRIMARY', typicalCredential: 'PLE / KPSEA / PSLE / CPE' },
        { level: 3, title: 'Ordinary Level / Lower Secondary', sector: 'SECONDARY', typicalCredential: 'UCE / KCSE / CSEE / REB O-Level' },
        { level: 4, title: 'Advanced Level / National Certificate', sector: 'SECONDARY', typicalCredential: 'UACE / ACSEE / A-Level' },
        { level: 5, title: 'National Diploma', sector: 'HIGHER_EDUCATION', typicalCredential: 'TVET Diploma (120-240 Credit Units)' },
        { level: 6, title: 'Bachelor Degree', sector: 'HIGHER_EDUCATION', typicalCredential: 'Undergraduate Degree' },
      ],
      createdAt: now,
    },
    {
      id: 'qf-ug-nqf',
      code: 'UG-NQF',
      name: 'Uganda National Qualifications Framework (MoES / UNEB / NCHE / UVTAB)',
      scope: 'NATIONAL',
      countryCode: 'UG',
      version: '2026.1',
      authority: 'Ministry of Education and Sports / NCHE / UNEB / UVTAB',
      levels: [
        { level: 1, title: 'PLE (Primary 7)', sector: 'PRIMARY', typicalCredential: 'Primary Leaving Examination' },
        { level: 3, title: 'UCE (Senior 4 / O-Level)', sector: 'SECONDARY', typicalCredential: 'Uganda Certificate of Education' },
        { level: 4, title: 'UACE (Senior 6 / A-Level) / DIT Certificate', sector: 'SECONDARY', typicalCredential: 'Uganda Advanced Certificate of Education' },
        { level: 5, title: 'Diploma (NCHE / UVTAB)', sector: 'HIGHER_EDUCATION', typicalCredential: 'National Diploma' },
        { level: 6, title: "Bachelor's Degree (NCHE)", sector: 'HIGHER_EDUCATION', typicalCredential: 'Bachelor Degree (GPA 5.0)' },
      ],
      createdAt: now,
    },
    {
      id: 'qf-ke-knqf',
      code: 'KE-KNQF',
      name: 'Kenya National Qualifications Framework (KNQA / KICD / KNEC / TVETA)',
      scope: 'NATIONAL',
      countryCode: 'KE',
      version: '2026.1',
      authority: 'Kenya National Qualifications Authority (KNQA)',
      levels: [
        { level: 1, title: 'KPSEA / Primary (Grade 6)', sector: 'PRIMARY', typicalCredential: 'Kenya Primary School Education Assessment' },
        { level: 2, title: 'Junior School (Grade 7-9 / KJSEA)', sector: 'SECONDARY', typicalCredential: 'Junior Secondary Assessment' },
        { level: 4, title: 'Senior School (Grade 10-12 / KCSE) & Craft Cert', sector: 'SECONDARY', typicalCredential: 'KCSE / KNQF Level 4' },
        { level: 6, title: 'National Diploma / TVET Level 6', sector: 'HIGHER_EDUCATION', typicalCredential: 'Kenya National Diploma' },
        { level: 7, title: "Bachelor's Degree (CUE)", sector: 'HIGHER_EDUCATION', typicalCredential: 'Bachelor Degree' },
      ],
      createdAt: now,
    },
    {
      id: 'qf-za-nqf',
      code: 'ZA-NQF',
      name: 'South Africa National Qualifications Framework (SAQA / Umalusi / CHE)',
      scope: 'NATIONAL',
      countryCode: 'ZA',
      version: '2026.1',
      authority: 'South African Qualifications Authority (SAQA)',
      levels: [
        { level: 1, title: 'GET Band (Grade R-9)', sector: 'PRIMARY', typicalCredential: 'Senior Phase / GETC' },
        { level: 4, title: 'NSC Matric (Grade 12) / NCV Level 4', sector: 'SECONDARY', typicalCredential: 'National Senior Certificate' },
        { level: 6, title: 'National Diploma / Advanced Certificate', sector: 'HIGHER_EDUCATION', typicalCredential: 'SAQA NQF Level 6' },
        { level: 7, title: "Bachelor's Degree", sector: 'HIGHER_EDUCATION', typicalCredential: 'SAQA NQF Level 7' },
      ],
      createdAt: now,
    },
    {
      id: 'qf-intl-isced',
      code: 'INTL-ISCED-2011',
      name: 'UNESCO ISCED 2011 & Cambridge / IB International Equivalence Reference',
      scope: 'INTERNATIONAL',
      countryCode: 'INTL',
      version: '2011.2026',
      authority: 'UNESCO / Cambridge Assessment / IBO Reference',
      levels: [
        { level: 1, title: 'ISCED 1 — Primary Education', sector: 'PRIMARY', typicalCredential: 'Cambridge Primary / PYP' },
        { level: 2, title: 'ISCED 2 — Lower Secondary', sector: 'SECONDARY', typicalCredential: 'Cambridge Lower Secondary / MYP' },
        { level: 3, title: 'ISCED 3 — Upper Secondary', sector: 'SECONDARY', typicalCredential: 'IGCSE / A-Level / IB Diploma' },
        { level: 5, title: 'ISCED 5 — Short-Cycle Tertiary / TVET', sector: 'HIGHER_EDUCATION', typicalCredential: 'HND / Associate / Level 5' },
        { level: 6, title: 'ISCED 6 — Bachelor or Equivalent', sector: 'HIGHER_EDUCATION', typicalCredential: 'Bachelor Honours (180-240 ECTS)' },
      ],
      createdAt: now,
    },
  ];
}

export function buildV19AuthorityAdapters(now = new Date().toISOString()) {
  const packs = CountryFrameworkRegistry.getAllCountryPacks();
  const adapters: any[] = [];
  for (const pack of packs) {
    for (const gr of pack.governmentReporting || []) {
      adapters.push({
        id: `v19-auth-${gr.adapterId}`,
        adapterId: gr.adapterId,
        countryCode: pack.countryCode,
        countryName: pack.countryName,
        authorityName: gr.authorityName,
        systemName: gr.systemName,
        supportedSectors: ['PRIMARY', 'SECONDARY', 'HIGHER_EDUCATION'],
        supportedFormats: gr.supportedFormats || ['JSON', 'CSV'],
        requiredFields: ['institutionName', 'countryCode', 'operatingSector', 'totalLearners', 'staffCount'],
        schedule: 'TERMLY_AND_ANNUAL',
        authType: 'NONE_UNCONFIGURED',
        apiConfigured: false,
        defaultStatus: 'PROVIDER_UNCONFIGURED',
        submissionMode: 'EXPORT_READY',
        version: gr.complianceVersion || '2026.19.0',
        regulatoryConfirmed: pack.countryCode === 'UG' ? false : false,
        createdAt: now,
      });
    }
  }
  return adapters;
}

export function buildV19ExchangeRates(now = new Date().toISOString()) {
  const baseRates: Array<{ currencyCode: string; countryCode: string; ratePerUSD: number; label: string }> = [
    { currencyCode: 'USD', countryCode: 'INTL', ratePerUSD: 1, label: 'US Dollar (Base Reference)' },
    { currencyCode: 'UGX', countryCode: 'UG', ratePerUSD: 3700, label: 'Ugandan Shilling' },
    { currencyCode: 'KES', countryCode: 'KE', ratePerUSD: 129, label: 'Kenyan Shilling' },
    { currencyCode: 'TZS', countryCode: 'TZ', ratePerUSD: 2680, label: 'Tanzanian Shilling' },
    { currencyCode: 'RWF', countryCode: 'RW', ratePerUSD: 1360, label: 'Rwandan Franc' },
    { currencyCode: 'BIF', countryCode: 'BI', ratePerUSD: 2900, label: 'Burundian Franc' },
    { currencyCode: 'CDF', countryCode: 'CD', ratePerUSD: 2850, label: 'Congolese Franc' },
    { currencyCode: 'SSP', countryCode: 'SS', ratePerUSD: 3200, label: 'South Sudanese Pound' },
    { currencyCode: 'ETB', countryCode: 'ET', ratePerUSD: 120, label: 'Ethiopian Birr' },
    { currencyCode: 'GHS', countryCode: 'GH', ratePerUSD: 15.8, label: 'Ghanaian Cedi' },
    { currencyCode: 'NGN', countryCode: 'NG', ratePerUSD: 1580, label: 'Nigerian Naira' },
    { currencyCode: 'ZAR', countryCode: 'ZA', ratePerUSD: 18.1, label: 'South African Rand' },
    { currencyCode: 'EUR', countryCode: 'INTL', ratePerUSD: 0.92, label: 'Euro' },
    { currencyCode: 'GBP', countryCode: 'INTL', ratePerUSD: 0.79, label: 'British Pound' },
  ];
  return baseRates.map((r) => ({
    id: `fx-${r.currencyCode}`,
    currencyCode: r.currencyCode,
    countryCode: r.countryCode,
    currencyName: r.label,
    ratePerUSD: r.ratePerUSD,
    rateSource: 'CONFIGURED_INSTITUTION_REFERENCE_RATE',
    isLiveFeed: false,
    effectiveAt: now,
    updatedBy: 'V19 Reference Baseline',
  }));
}
