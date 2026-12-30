'use strict';
/**
 * Centralized Translation & RTL Localization Registry.
 * User-entered business names, customer data, and legal records are NEVER
 * auto-translated. Only UI chrome/labels use translation keys.
 */
const LANGUAGES = [
  { code: 'en', name: 'English', nativeName: 'English', dir: 'ltr', locale: 'en-US' },
  { code: 'hi', name: 'Hindi', nativeName: 'हिन्दी', dir: 'ltr', locale: 'hi-IN' },
  { code: 'gu', name: 'Gujarati', nativeName: 'ગુજરાતી', dir: 'ltr', locale: 'gu-IN' },
  { code: 'ar', name: 'Arabic', nativeName: 'العربية', dir: 'rtl', locale: 'ar-AE' },
  { code: 'fr', name: 'French', nativeName: 'Français', dir: 'ltr', locale: 'fr-FR' },
  { code: 'de', name: 'German', nativeName: 'Deutsch', dir: 'ltr', locale: 'de-DE' },
  { code: 'es', name: 'Spanish', nativeName: 'Español', dir: 'ltr', locale: 'es-ES' },
  { code: 'pt', name: 'Portuguese', nativeName: 'Português', dir: 'ltr', locale: 'pt-BR' },
  { code: 'ja', name: 'Japanese', nativeName: '日本語', dir: 'ltr', locale: 'ja-JP' },
  { code: 'zh', name: 'Chinese (Simplified)', nativeName: '简体中文', dir: 'ltr', locale: 'zh-CN' }
];

const MESSAGES = {
  en: {
    'nav.overview': 'Overview', 'nav.crm': 'CRM', 'nav.sales': 'Sales', 'nav.purchase': 'Purchase',
    'nav.inventory': 'Inventory', 'nav.accounts': 'Accounts', 'nav.hr': 'HR', 'nav.projects': 'Projects',
    'nav.service': 'Service', 'nav.reports': 'Reports', 'nav.admin': 'Administration',
    'common.save': 'Save', 'common.cancel': 'Cancel', 'common.create': 'Create', 'common.search': 'Search',
    'common.country': 'Country', 'common.currency': 'Currency', 'common.language': 'Language',
    'common.timezone': 'Time zone', 'common.phone': 'Phone number', 'common.address': 'Business address',
    'common.postalCode': 'Postal / ZIP code', 'common.taxStatus': 'Tax registration status',
    'localization.title': 'Global Localization & Compliance',
    'localization.subtitle': 'Countries, currencies, languages, tax modules, phone validation and provider limits'
  },
  hi: {
    'nav.overview': 'सारांश', 'nav.crm': 'सीआरएम', 'nav.sales': 'बिक्री', 'nav.purchase': 'खरीद',
    'nav.inventory': 'इन्वेंट्री', 'nav.accounts': 'खाते', 'nav.hr': 'मानव संसाधन', 'nav.projects': 'प्रोजेक्ट्स',
    'nav.service': 'सेवा', 'nav.reports': 'रिपोर्ट्स', 'nav.admin': 'प्रशासन',
    'common.save': 'सहेजें', 'common.cancel': 'रद्द करें', 'common.create': 'बनाएँ', 'common.search': 'खोजें',
    'common.country': 'देश', 'common.currency': 'मुद्रा', 'common.language': 'भाषा',
    'common.timezone': 'समय क्षेत्र', 'common.phone': 'फ़ोन नंबर', 'common.address': 'व्यावसायिक पता',
    'common.postalCode': 'पिन / पोस्टल कोड', 'common.taxStatus': 'कर पंजीकरण स्थिति',
    'localization.title': 'वैश्विक स्थानीयकरण और अनुपालन',
    'localization.subtitle': 'देश, मुद्राएँ, भाषाएँ, कर मॉड्यूल, फ़ोन सत्यापन और प्रदाता सीमाएँ'
  },
  gu: {
    'nav.overview': 'સારાંશ', 'nav.crm': 'સીઆરએમ', 'nav.sales': 'વેચાણ', 'nav.purchase': 'ખરીદી',
    'nav.inventory': 'ઇન્વેન્ટરી', 'nav.accounts': 'હિસાબો', 'nav.hr': 'માનવ સંસાધન', 'nav.projects': 'પ્રોજેક્ટ્સ',
    'nav.service': 'સેવા', 'nav.reports': 'રિપોર્ટ્સ', 'nav.admin': 'વહીવટ',
    'common.save': 'સાચવો', 'common.cancel': 'રદ કરો', 'common.create': 'બનાવો', 'common.search': 'શોધો',
    'common.country': 'દેશ', 'common.currency': 'ચલણ', 'common.language': 'ભાષા',
    'common.timezone': 'સમય ઝોન', 'common.phone': 'ફોન નંબર', 'common.address': 'વ્યવસાયનું સરનામું',
    'common.postalCode': 'પિન / પોસ્ટલ કોડ', 'common.taxStatus': 'કર નોંધણી સ્થિતિ',
    'localization.title': 'વૈશ્વિક સ્થાનિકીકરણ અને અનુપાલન',
    'localization.subtitle': 'દેશો, ચલણ, ભાષાઓ, કર મોડ્યુલ્સ અને ફોન ચકાસણી'
  },
  ar: {
    'nav.overview': 'نظرة عامة', 'nav.crm': 'إدارة العملاء', 'nav.sales': 'المبيعات', 'nav.purchase': 'المشتريات',
    'nav.inventory': 'المخزون', 'nav.accounts': 'الحسابات', 'nav.hr': 'الموارد البشرية', 'nav.projects': 'المشاريع',
    'nav.service': 'الخدمة', 'nav.reports': 'التقارير', 'nav.admin': 'الإدارة',
    'common.save': 'حفظ', 'common.cancel': 'إلغاء', 'common.create': 'إنشاء', 'common.search': 'بحث',
    'common.country': 'الدولة', 'common.currency': 'العملة', 'common.language': 'اللغة',
    'common.timezone': 'المنطقة الزمنية', 'common.phone': 'رقم الهاتف', 'common.address': 'عنوان العمل',
    'common.postalCode': 'الرمز البريدي', 'common.taxStatus': 'حالة التسجيل الضريبي',
    'localization.title': 'التعريب العالمي والامتثال',
    'localization.subtitle': 'الدول والعملات واللغات والوحدات الضريبية والتحقق من الهواتف'
  },
  fr: {
    'nav.overview': 'Aperçu', 'nav.crm': 'CRM', 'nav.sales': 'Ventes', 'nav.purchase': 'Achats',
    'nav.inventory': 'Stock', 'nav.accounts': 'Comptabilité', 'nav.hr': 'RH', 'nav.projects': 'Projets',
    'nav.service': 'Service', 'nav.reports': 'Rapports', 'nav.admin': 'Administration',
    'common.save': 'Enregistrer', 'common.cancel': 'Annuler', 'common.create': 'Créer', 'common.search': 'Rechercher',
    'common.country': 'Pays', 'common.currency': 'Devise', 'common.language': 'Langue',
    'common.timezone': 'Fuseau horaire', 'common.phone': 'Téléphone', 'common.address': 'Adresse professionnelle',
    'common.postalCode': 'Code postal', 'common.taxStatus': 'Statut fiscal',
    'localization.title': 'Localisation et conformité mondiales',
    'localization.subtitle': 'Pays, devises, langues, modules fiscaux et validation téléphonique'
  },
  de: {
    'nav.overview': 'Übersicht', 'nav.crm': 'CRM', 'nav.sales': 'Vertrieb', 'nav.purchase': 'Einkauf',
    'nav.inventory': 'Bestand', 'nav.accounts': 'Finanzen', 'nav.hr': 'Personal', 'nav.projects': 'Projekte',
    'nav.service': 'Service', 'nav.reports': 'Berichte', 'nav.admin': 'Verwaltung',
    'common.save': 'Speichern', 'common.cancel': 'Abbrechen', 'common.create': 'Erstellen', 'common.search': 'Suchen',
    'common.country': 'Land', 'common.currency': 'Währung', 'common.language': 'Sprache',
    'common.timezone': 'Zeitzone', 'common.phone': 'Telefonnummer', 'common.address': 'Geschäftsadresse',
    'common.postalCode': 'Postleitzahl', 'common.taxStatus': 'Steuerregistrierung',
    'localization.title': 'Globale Lokalisierung & Compliance',
    'localization.subtitle': 'Länder, Währungen, Sprachen, Steuermodule und Telefonprüfung'
  },
  es: {
    'nav.overview': 'Resumen', 'nav.crm': 'CRM', 'nav.sales': 'Ventas', 'nav.purchase': 'Compras',
    'nav.inventory': 'Inventario', 'nav.accounts': 'Contabilidad', 'nav.hr': 'RR. HH.', 'nav.projects': 'Proyectos',
    'nav.service': 'Servicio', 'nav.reports': 'Informes', 'nav.admin': 'Administración',
    'common.save': 'Guardar', 'common.cancel': 'Cancelar', 'common.create': 'Crear', 'common.search': 'Buscar',
    'common.country': 'País', 'common.currency': 'Moneda', 'common.language': 'Idioma',
    'common.timezone': 'Zona horaria', 'common.phone': 'Teléfono', 'common.address': 'Dirección comercial',
    'common.postalCode': 'Código postal', 'common.taxStatus': 'Estado fiscal',
    'localization.title': 'Localización y cumplimiento global',
    'localization.subtitle': 'Países, monedas, idiomas, impuestos y validación telefónica'
  },
  pt: {
    'nav.overview': 'Visão geral', 'nav.crm': 'CRM', 'nav.sales': 'Vendas', 'nav.purchase': 'Compras',
    'nav.inventory': 'Estoque', 'nav.accounts': 'Financeiro', 'nav.hr': 'RH', 'nav.projects': 'Projetos',
    'nav.service': 'Serviço', 'nav.reports': 'Relatórios', 'nav.admin': 'Administração',
    'common.save': 'Salvar', 'common.cancel': 'Cancelar', 'common.create': 'Criar', 'common.search': 'Pesquisar',
    'common.country': 'País', 'common.currency': 'Moeda', 'common.language': 'Idioma',
    'common.timezone': 'Fuso horário', 'common.phone': 'Telefone', 'common.address': 'Endereço comercial',
    'common.postalCode': 'Código postal', 'common.taxStatus': 'Situação fiscal',
    'localization.title': 'Localização e conformidade global',
    'localization.subtitle': 'Países, moedas, idiomas, impostos e validação de telefone'
  },
  ja: {
    'nav.overview': '概要', 'nav.crm': 'CRM', 'nav.sales': '営業', 'nav.purchase': '購買',
    'nav.inventory': '在庫', 'nav.accounts': '会計', 'nav.hr': '人事', 'nav.projects': 'プロジェクト',
    'nav.service': 'サービス', 'nav.reports': 'レポート', 'nav.admin': '管理',
    'common.save': '保存', 'common.cancel': 'キャンセル', 'common.create': '作成', 'common.search': '検索',
    'common.country': '国', 'common.currency': '通貨', 'common.language': '言語',
    'common.timezone': 'タイムゾーン', 'common.phone': '電話番号', 'common.address': '所在地',
    'common.postalCode': '郵便番号', 'common.taxStatus': '税務登録状況',
    'localization.title': 'グローバルローカライゼーション・コンプライアンス',
    'localization.subtitle': '国・通貨・言語・税制モジュール・電話番号検証'
  },
  zh: {
    'nav.overview': '总览', 'nav.crm': '客户管理', 'nav.sales': '销售', 'nav.purchase': '采购',
    'nav.inventory': '库存', 'nav.accounts': '财务', 'nav.hr': '人事', 'nav.projects': '项目',
    'nav.service': '服务', 'nav.reports': '报表', 'nav.admin': '管理',
    'common.save': '保存', 'common.cancel': '取消', 'common.create': '创建', 'common.search': '搜索',
    'common.country': '国家/地区', 'common.currency': '货币', 'common.language': '语言',
    'common.timezone': '时区', 'common.phone': '电话号码', 'common.address': '公司地址',
    'common.postalCode': '邮政编码', 'common.taxStatus': '税务登记状态',
    'localization.title': '全球本地化与合规设置',
    'localization.subtitle': '国家、货币、语言、税务模块与电话验证'
  }
};

function listLanguages() {
  return LANGUAGES;
}

function getLanguage(code) {
  const key = String(code || 'en').trim().toLowerCase().split('-')[0];
  return LANGUAGES.find(l => l.code === key) || LANGUAGES[0];
}

function getBundle(code) {
  const lang = getLanguage(code);
  return {
    ...lang,
    messages: { ...MESSAGES.en, ...(MESSAGES[lang.code] || {}) }
  };
}

module.exports = { LANGUAGES, listLanguages, getLanguage, getBundle };
