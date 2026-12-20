export type SupportedLanguageCode = 'en' | 'sw' | 'fr' | 'ar' | 'pt' | string;

export interface LanguagePackDefinition {
  code: SupportedLanguageCode;
  name: string;
  nativeName: string;
  direction: 'ltr' | 'rtl';
  isFallback?: boolean;
  translations: Record<string, string>;
}

const EN_TRANSLATIONS: Record<string, string> = {
  'app.name': 'SchoolSoul OS',
  'nav.overview': 'School Overview',
  'nav.globalFramework': 'Global Country & Language Config',
  'nav.qualificationMapping': 'Qualification Mapping & Frameworks',
  'nav.institutionVerification': 'Institution Verification & Identity',
  'nav.globalFinance': 'Multi-Currency & Global Finance',
  'nav.studentMobility': 'Cross-Border Student Mobility',
  'nav.authorityInterop': 'National Authority Interoperability',
  'nav.benchmarking': 'Continental Benchmarking',
  'header.language': 'Language',
  'header.searchPlaceholder': 'Search students, staff, classes, subjects, receipts...',
  'header.online': 'Online',
  'header.offline': 'Offline',
  'header.synced': 'Synced',
  'header.syncing': 'Syncing',
  'header.signOut': 'Sign Out',
  'header.profile': 'My Profile',
  'onboarding.welcome': 'Select Education Sector & Country',
  'onboarding.sectorLockedNote': 'Operating sector remains server-locked even across country configuration updates.',
  'onboarding.preferredLanguage': 'Preferred Institutional Language',
  'onboarding.country': 'Operating Country',
  'academic.learner': 'Learner',
  'academic.learners': 'Learners',
  'academic.gradingScale': 'Grading Scale',
  'academic.calendar': 'Academic Calendar',
  'academic.qualification': 'Qualification Framework',
  'academic.equivalency': 'Equivalency Review',
  'finance.invoice': 'Invoice',
  'finance.receipt': 'Official Receipt',
  'finance.currency': 'Currency',
  'finance.exchangeRate': 'Exchange Rate Snapshot',
  'finance.schoolFeesLedger': 'Institutional School Fees Ledger',
  'finance.saasSeparateNote': 'Strictly separated from SchoolSoul platform SaaS subscription billing.',
  'mobility.transferPackage': 'Cross-Border Transfer Package',
  'mobility.consentRequired': 'Guardian or adult learner consent required',
  'mobility.subjectCreditMap': 'Subject & Credit Equivalency Map',
  'authority.exportReady': 'Export Ready (Manual Portal Upload)',
  'authority.providerUnconfigured': 'External Authority API Unconfigured',
  'authority.submitted': 'Submitted to Authority',
  'authority.acknowledged': 'Acknowledged by Authority',
  'verification.unverified': 'Unverified',
  'verification.underReview': 'Under Review',
  'verification.verified': 'SchoolSoul Network Verified',
  'verification.govtDisclaimer': 'SchoolSoul Network Verification is distinct from Official Government Accreditation.',
  'common.save': 'Save Changes',
  'common.create': 'Create',
  'common.approve': 'Approve',
  'common.reject': 'Reject',
  'common.cancel': 'Cancel',
  'common.loading': 'Loading...',
  'common.disclaimerCompliance': 'Requires country regulatory & legal confirmation before official statutory reliance.',
};

const SW_TRANSLATIONS: Record<string, string> = {
  'app.name': 'SchoolSoul OS',
  'nav.overview': 'Muhtasari wa Shule',
  'nav.globalFramework': 'Usanidi wa Nchi na Lugha',
  'nav.qualificationMapping': 'Ramani ya Vyeti na Sifa',
  'nav.institutionVerification': 'Uthibitishaji wa Taasisi',
  'nav.globalFinance': 'Fedha za Kigeni na Malipo',
  'nav.studentMobility': 'Uhamisho wa Wanafunzi Kimataifa',
  'nav.authorityInterop': 'Mamlaka ya Elimu ya Taifa',
  'nav.benchmarking': 'Ulinganisho wa Utendaji',
  'header.language': 'Lugha',
  'header.searchPlaceholder': 'Tafuta wanafunzi, walimu, madarasa, masomo, risiti...',
  'header.online': 'Mtandaoni',
  'header.offline': 'Nje ya Mtandao',
  'header.synced': 'Imesawazishwa',
  'header.syncing': 'Inasawazisha',
  'header.signOut': 'Ondoka',
  'header.profile': 'Wasifu Wangu',
  'onboarding.welcome': 'Chagua Sekta ya Elimu na Nchi',
  'onboarding.sectorLockedNote': 'Sekta ya uendeshaji hubaki imefungwa na seva hata ukibadilisha usanidi wa nchi.',
  'onboarding.preferredLanguage': 'Lugha Kuu ya Taasisi',
  'onboarding.country': 'Nchi ya Uendeshaji',
  'academic.learner': 'Mwanafunzi',
  'academic.learners': 'Wanafunzi',
  'academic.gradingScale': 'Kipimo cha Alama',
  'academic.calendar': 'Kalenda ya Masomo',
  'academic.qualification': 'Mfumo wa Sifa za Elimu',
  'academic.equivalency': 'Tathmini ya Ulinganifu',
  'finance.invoice': 'Ankara',
  'finance.receipt': 'Risiti Rasmi',
  'finance.currency': 'Sarafu',
  'finance.exchangeRate': 'Kiwango cha Kubadilisha Fedha',
  'finance.schoolFeesLedger': 'Daftari la Ada za Shule',
  'finance.saasSeparateNote': 'Imetenganishwa na malipo ya usajili wa mfumo wa SchoolSoul.',
  'mobility.transferPackage': 'Kifurushi cha Uhamisho wa Kimataifa',
  'mobility.consentRequired': 'Idhini ya mzazi au mwanafunzi mzima inahitajika',
  'mobility.subjectCreditMap': 'Ulinganifu wa Masomo na Alama',
  'authority.exportReady': 'Tayari Kuhamishwa (Upakiaji wa Mwongozo)',
  'authority.providerUnconfigured': 'API ya Mamlaka Haijasanidiwa',
  'authority.submitted': 'Imewasilishwa kwa Mamlaka',
  'authority.acknowledged': 'Imepokelewa na Mamlaka',
  'verification.unverified': 'Haijathibitishwa',
  'verification.underReview': 'Inakaguliwa',
  'verification.verified': 'Imethibitishwa na Mtandao wa SchoolSoul',
  'verification.govtDisclaimer': 'Uthibitishaji wa SchoolSoul ni tofauti na Ithibati Rasmi ya Serikali.',
  'common.save': 'Hifadhi Mabadiliko',
  'common.create': 'Unda',
  'common.approve': 'Idhinisha',
  'common.reject': 'Kataa',
  'common.cancel': 'Ghairi',
  'common.loading': 'Inapakia...',
  'common.disclaimerCompliance': 'Inahitaji uthibitisho wa kisheria wa nchi husika kabla ya matumizi rasmi ya kiserikali.',
};

const FR_TRANSLATIONS: Record<string, string> = {
  'app.name': 'SchoolSoul OS',
  'nav.overview': "Vue d'ensemble de l'établissement",
  'nav.globalFramework': 'Configuration Pays & Langues',
  'nav.qualificationMapping': 'Équivalences & Diplômes',
  'nav.institutionVerification': "Vérification d'Identité",
  'nav.globalFinance': 'Finance Multi-Devises',
  'nav.studentMobility': 'Mobilité Transfrontalière',
  'nav.authorityInterop': 'Autorités Éducatives Nationales',
  'nav.benchmarking': 'Analyse Comparative Continentale',
  'header.language': 'Langue',
  'header.searchPlaceholder': 'Rechercher élèves, personnel, classes, matières, reçus...',
  'header.online': 'En ligne',
  'header.offline': 'Hors ligne',
  'header.synced': 'Synchronisé',
  'header.syncing': 'Synchronisation',
  'header.signOut': 'Déconnexion',
  'header.profile': 'Mon Profil',
  'onboarding.welcome': "Sélectionner le Secteur et le Pays",
  'onboarding.sectorLockedNote': "Le secteur d'activité reste verrouillé côté serveur même lors des mises à jour pays.",
  'onboarding.preferredLanguage': "Langue Principale de l'Établissement",
  'onboarding.country': "Pays d'Opération",
  'academic.learner': 'Apprenant',
  'academic.learners': 'Apprenants',
  'academic.gradingScale': 'Échelle de Notation',
  'academic.calendar': 'Calendrier Académique',
  'academic.qualification': 'Cadre de Certifications',
  'academic.equivalency': "Évaluation d'Équivalence",
  'finance.invoice': 'Facture',
  'finance.receipt': 'Reçu Officiel',
  'finance.currency': 'Devise',
  'finance.exchangeRate': 'Taux de Change Capturé',
  'finance.schoolFeesLedger': 'Grand Livre des Frais Scolaires',
  'finance.saasSeparateNote': 'Strictement séparé de la facturation SaaS SchoolSoul.',
  'mobility.transferPackage': 'Dossier de Mobilité Transfrontalière',
  'mobility.consentRequired': "Consentement parental ou de l'apprenant majeur requis",
  'mobility.subjectCreditMap': 'Correspondance Matières & Crédits',
  'authority.exportReady': 'Prêt à Exporter (Téléversement Manuel)',
  'authority.providerUnconfigured': 'API Officielle Non Configurée',
  'authority.submitted': "Soumis à l'Autorité",
  'authority.acknowledged': "Accusé de Réception de l'Autorité",
  'verification.unverified': 'Non Vérifié',
  'verification.underReview': "En Cours d'Examen",
  'verification.verified': 'Vérifié Réseau SchoolSoul',
  'verification.govtDisclaimer': "La vérification SchoolSoul est distincte de l'accréditation gouvernementale officielle.",
  'common.save': 'Enregistrer',
  'common.create': 'Créer',
  'common.approve': 'Approuver',
  'common.reject': 'Rejeter',
  'common.cancel': 'Annuler',
  'common.loading': 'Chargement...',
  'common.disclaimerCompliance': 'Nécessite une confirmation réglementaire et juridique nationale avant usage officiel.',
};

const AR_TRANSLATIONS: Record<string, string> = {
  'app.name': 'SchoolSoul OS',
  'nav.overview': 'نظرة عامة على المؤسسة',
  'nav.globalFramework': 'إعدادات الدولة واللغة',
  'nav.qualificationMapping': 'معادلة المؤهلات والأطر التعليمية',
  'nav.institutionVerification': 'التحقق من هوية المؤسسة',
  'nav.globalFinance': 'المالية متعددة العملات',
  'nav.studentMobility': 'حركة الطلاب عبر الحدود',
  'nav.authorityInterop': 'التكامل مع الجهات التعليمية',
  'nav.benchmarking': 'المقارنة المرجعية القارية',
  'header.language': 'اللغة',
  'header.searchPlaceholder': 'ابحث عن الطلاب والمعلمين والفصول والمواد والإيصالات...',
  'header.online': 'متصل',
  'header.offline': 'غير متصل',
  'header.synced': 'تمت المزامنة',
  'header.syncing': 'جارٍ المزامنة',
  'header.signOut': 'تسجيل الخروج',
  'header.profile': 'ملفي الشخصي',
  'onboarding.welcome': 'اختر قطاع التعليم والدولة',
  'onboarding.sectorLockedNote': 'يظل قطاع التعليم مقفلاً من الخادم حتى عند تحديث إعدادات الدولة.',
  'onboarding.preferredLanguage': 'اللغة المفضلة للمؤسسة',
  'onboarding.country': 'دولة التشغيل',
  'academic.learner': 'متعلم',
  'academic.learners': 'متعلمون',
  'academic.gradingScale': 'سلم الدرجات',
  'academic.calendar': 'التقويم الأكاديمي',
  'academic.qualification': 'إطار المؤهلات',
  'academic.equivalency': 'تقييم المعادلة',
  'finance.invoice': 'فاتورة',
  'finance.receipt': 'إيصال رسمي',
  'finance.currency': 'العملة',
  'finance.exchangeRate': 'سعر الصرف المحفوظ',
  'finance.schoolFeesLedger': 'دفتر الرسوم المدرسية للمؤسسة',
  'finance.saasSeparateNote': 'منفصل تماماً عن اشتراكات منصة SchoolSoul.',
  'mobility.transferPackage': 'ملف النقل الأكاديمي عبر الحدود',
  'mobility.consentRequired': 'موافقة ولي الأمر أو الطالب البالغ مطلوبة',
  'mobility.subjectCreditMap': 'خريطة معادلة المواد والساعات المعتمدة',
  'authority.exportReady': 'جاهز للتصدير (رفع يدوي للبوابة)',
  'authority.providerUnconfigured': 'واجهة الجهة الرسمية غير مهيأة',
  'authority.submitted': 'تم التقديم للجهة الرسمية',
  'authority.acknowledged': 'تم الاستلام من الجهة الرسمية',
  'verification.unverified': 'غير موثق',
  'verification.underReview': 'قيد المراجعة',
  'verification.verified': 'موثق في شبكة SchoolSoul',
  'verification.govtDisclaimer': 'التحقق عبر شبكة SchoolSoul يختلف عن الاعتماد الحكومي الرسمي.',
  'common.save': 'حفظ التغييرات',
  'common.create': 'إنشاء',
  'common.approve': 'اعتماد',
  'common.reject': 'رفض',
  'common.cancel': 'إلغاء',
  'common.loading': 'جارٍ التحميل...',
  'common.disclaimerCompliance': 'يتطلب تأكيداً تنظيمياً وقانونياً محلياً قبل الاعتماد الرسمي.',
};

const PT_TRANSLATIONS: Record<string, string> = {
  'app.name': 'SchoolSoul OS',
  'nav.overview': 'Visão Geral da Instituição',
  'nav.globalFramework': 'Configuração de País e Idioma',
  'nav.qualificationMapping': 'Mapeamento de Qualificações',
  'nav.institutionVerification': 'Verificação Institucional',
  'nav.globalFinance': 'Finanças Multimoeda',
  'nav.studentMobility': 'Mobilidade Académica Internacional',
  'nav.authorityInterop': 'Autoridades Educativas Nacionais',
  'nav.benchmarking': 'Benchmarking Continental',
  'header.language': 'Idioma',
  'header.searchPlaceholder': 'Pesquisar alunos, professores, turmas, disciplinas, recibos...',
  'header.online': 'Online',
  'header.offline': 'Offline',
  'header.synced': 'Sincronizado',
  'header.syncing': 'A sincronizar',
  'header.signOut': 'Terminar Sessão',
  'header.profile': 'O Meu Perfil',
  'onboarding.welcome': 'Selecionar Setor e País',
  'onboarding.sectorLockedNote': 'O setor operacional permanece bloqueado pelo servidor mesmo ao atualizar o país.',
  'onboarding.preferredLanguage': 'Idioma Principal da Instituição',
  'onboarding.country': 'País de Operação',
  'academic.learner': 'Estudante',
  'academic.learners': 'Estudantes',
  'academic.gradingScale': 'Escala de Avaliação',
  'academic.calendar': 'Calendário Académico',
  'academic.qualification': 'Quadro de Qualificações',
  'academic.equivalency': 'Revisão de Equivalência',
  'finance.invoice': 'Fatura',
  'finance.receipt': 'Recibo Oficial',
  'finance.currency': 'Moeda',
  'finance.exchangeRate': 'Taxa de Câmbio Registada',
  'finance.schoolFeesLedger': 'Livro de Propinas Institucionais',
  'finance.saasSeparateNote': 'Estritamente separado da faturação SaaS da SchoolSoul.',
  'mobility.transferPackage': 'Pacote de Transferência Transfronteiriça',
  'mobility.consentRequired': 'Consentimento do encarregado ou aluno adulto obrigatório',
  'mobility.subjectCreditMap': 'Mapeamento de Disciplinas e Créditos',
  'authority.exportReady': 'Pronto para Exportar (Envio Manual)',
  'authority.providerUnconfigured': 'API da Autoridade Não Configurada',
  'authority.submitted': 'Submetido à Autoridade',
  'authority.acknowledged': 'Confirmado pela Autoridade',
  'verification.unverified': 'Não Verificado',
  'verification.underReview': 'Em Revisão',
  'verification.verified': 'Verificado na Rede SchoolSoul',
  'verification.govtDisclaimer': 'A verificação da rede SchoolSoul é distinta da acreditação governamental oficial.',
  'common.save': 'Guardar Alterações',
  'common.create': 'Criar',
  'common.approve': 'Aprovar',
  'common.reject': 'Rejeitar',
  'common.cancel': 'Cancelar',
  'common.loading': 'A carregar...',
  'common.disclaimerCompliance': 'Requer confirmação regulamentar e jurídica local antes de utilização oficial.',
};

export const BUILTIN_LANGUAGE_PACKS: Record<string, LanguagePackDefinition> = {
  en: { code: 'en', name: 'English', nativeName: 'English', direction: 'ltr', isFallback: true, translations: EN_TRANSLATIONS },
  sw: { code: 'sw', name: 'Swahili', nativeName: 'Kiswahili', direction: 'ltr', translations: SW_TRANSLATIONS },
  fr: { code: 'fr', name: 'French', nativeName: 'Français', direction: 'ltr', translations: FR_TRANSLATIONS },
  ar: { code: 'ar', name: 'Arabic', nativeName: 'العربية', direction: 'rtl', translations: AR_TRANSLATIONS },
  pt: { code: 'pt', name: 'Portuguese', nativeName: 'Português', direction: 'ltr', translations: PT_TRANSLATIONS },
};

const customRuntimePacks: Record<string, LanguagePackDefinition> = {};

export function registerCustomLanguagePack(pack: LanguagePackDefinition): void {
  const norm = String(pack.code || '').trim().toLowerCase();
  if (!norm) return;
  const builtin = BUILTIN_LANGUAGE_PACKS[norm];
  customRuntimePacks[norm] = builtin
    ? {
        ...builtin,
        ...pack,
        code: norm,
        translations: {
          ...builtin.translations,
          ...(pack.translations || {}),
        },
      }
    : { ...pack, code: norm };
}

export function getAllLanguagePacks(): LanguagePackDefinition[] {
  const byCode = new Map<string, LanguagePackDefinition>();
  for (const [key, pack] of Object.entries(BUILTIN_LANGUAGE_PACKS)) {
    byCode.set(key.toLowerCase(), pack);
  }
  for (const [key, pack] of Object.entries(customRuntimePacks)) {
    const norm = key.toLowerCase();
    byCode.set(norm, { ...pack, code: norm });
  }
  return Array.from(byCode.values());
}

export function getLanguagePack(code?: string | null): LanguagePackDefinition {
  const norm = String(code || 'en').trim().toLowerCase().split('-')[0];
  return customRuntimePacks[norm] || BUILTIN_LANGUAGE_PACKS[norm] || BUILTIN_LANGUAGE_PACKS.en;
}

export function getLanguageDirection(code?: string | null): 'ltr' | 'rtl' {
  return getLanguagePack(code).direction;
}

export function translateWithFallback(
  langCode: string | undefined | null,
  key: string,
  explicitFallback?: string
): string {
  const pack = getLanguagePack(langCode);
  if (pack.translations[key]) return pack.translations[key];
  if (BUILTIN_LANGUAGE_PACKS.en.translations[key]) return BUILTIN_LANGUAGE_PACKS.en.translations[key];
  return explicitFallback || key;
}

export function formatLocaleCurrency(
  amount: number,
  currencyCode = 'UGX',
  langCode = 'en'
): string {
  try {
    return new Intl.NumberFormat(langCode || 'en', {
      style: 'currency',
      currency: currencyCode || 'UGX',
      maximumFractionDigits: ['UGX', 'TZS', 'RWF', 'BIF', 'CDF', 'KES'].includes(currencyCode) ? 0 : 2,
    }).format(amount);
  } catch {
    return `${currencyCode} ${Number(amount || 0).toLocaleString()}`;
  }
}

export function formatLocaleDate(
  isoOrDate: string | Date,
  langCode = 'en',
  timeZone?: string
): string {
  try {
    const d = typeof isoOrDate === 'string' ? new Date(isoOrDate) : isoOrDate;
    return new Intl.DateTimeFormat(langCode || 'en', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      ...(timeZone ? { timeZone } : {}),
    }).format(d);
  } catch {
    return String(isoOrDate);
  }
}

export function formatLocaleNumber(value: number, langCode = 'en'): string {
  try {
    return new Intl.NumberFormat(langCode || 'en').format(value);
  } catch {
    return String(value);
  }
}
