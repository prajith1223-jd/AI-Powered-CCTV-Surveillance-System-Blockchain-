export const THEMES = [
  { id: 'dark', label: 'Dark (SOC Slate)' },
  { id: 'light', label: 'Light (Daylight)' },
  { id: 'midnight', label: 'Midnight (Obsidian)' },
  { id: 'contrast', label: 'High Contrast' },
];

export const LANGUAGES = [
  { id: 'en', label: 'English' },
  { id: 'hi', label: 'हिन्दी (Hindi)' },
  { id: 'kn', label: 'ಕನ್ನಡ (Kannada)' },
  { id: 'ta', label: 'தமிழ் (Tamil)' },
  { id: 'es', label: 'Español' },
];

export const TIMEZONES = [
  { id: 'Asia/Kolkata', label: 'IST (Asia/Kolkata)', short: 'IST' },
  { id: 'UTC', label: 'UTC', short: 'UTC' },
  { id: 'Europe/London', label: 'London (GMT/BST)', short: 'LDN' },
  { id: 'America/New_York', label: 'New York (ET)', short: 'ET' },
  { id: 'America/Los_Angeles', label: 'Los Angeles (PT)', short: 'PT' },
  { id: 'Asia/Singapore', label: 'Singapore (SGT)', short: 'SGT' },
  { id: 'Asia/Tokyo', label: 'Tokyo (JST)', short: 'JST' },
];

export function formatDateTime(iso, timeZone = 'Asia/Kolkata') {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  try {
    return new Intl.DateTimeFormat(undefined, {
      timeZone,
      year: 'numeric',
      month: 'short',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    }).format(d);
  } catch {
    return d.toLocaleString();
  }
}

export function formatClock(date, timeZone = 'Asia/Kolkata') {
  try {
    return new Intl.DateTimeFormat(undefined, {
      timeZone,
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).format(date);
  } catch {
    return date.toLocaleTimeString();
  }
}

export function getTimeZoneShort(timeZone) {
  return TIMEZONES.find((tz) => tz.id === timeZone)?.short || timeZone;
}

const TRANSLATIONS = {
  en: {
    brandSub: 'CCTV Security Suite',
    groups: {
      operations: 'Operations',
      intelligence: 'Intelligence & Audit',
      admin: 'Administration',
    },
    nav: {
      overview: 'Command Center',
      alerts: 'Live Alert Triage',
      livefeeds: 'Live Feeds (TN)',
      map: 'Hotspot Map & GIS',
      analytics: 'Analytics & Reports',
      ledger: 'Blockchain Ledger',
      cameras: 'Camera Registry',
      simulator: 'Simulator & Detector',
      settings: 'System & Settings',
    },
    actions: {
      refresh: 'Refresh',
      soundOn: 'Sound: ON',
      soundOff: 'Sound: OFF',
      seedDemo: 'Seed Demo Data',
    },
    kpi: {
      totalFlagged: 'Total Flagged',
      pendingReview: 'Pending Review',
      verified: 'Verified Incidents',
      investigating: 'Under Investigation',
      falseAlarms: 'False Alarms Excluded',
      activeZones: 'Active Hotspot Zones',
      camerasOnline: 'Cameras Online',
    },
    sidebar: {
      reviewerRole: 'Human Reviewer',
      quickPrefs: 'Display & Locale',
      theme: 'Theme',
      language: 'Language',
      timeZone: 'Time Zone',
    },
    settings: {
      lead: 'Operator identity, theme, language, time zone, live diagnostics, and Fabric switch instructions.',
      operatorTitle: 'Operator Preferences',
      displayTitle: 'Theme, Language & Time Zone',
      diagnosticsTitle: 'System Diagnostics',
      reviewerLabel: 'Default Reviewer / Officer ID (persisted locally)',
      chimeTitle: 'Alert Notification Chime',
      chimeSub: 'Play a subtle Web Audio tone on incoming SSE alerts',
      previewTime: 'Current clock preview',
    },
  },
  hi: {
    brandSub: 'सीसीटीवी सुरक्षा सूट',
    groups: {
      operations: 'संचालन',
      intelligence: 'विश्लेषण और ऑडिट',
      admin: 'प्रशासन',
    },
    nav: {
      overview: 'कमांड सेंटर',
      alerts: 'लाइव अलर्ट समीक्षा',
      livefeeds: 'लाइव फ़ीड (TN)',
      map: 'हॉटस्पॉट मानचित्र',
      analytics: 'विश्लेषण और रिपोर्ट',
      ledger: 'ब्लॉकचेन लेज़र',
      cameras: 'कैमरा रजिस्ट्री',
      simulator: 'सिम्युलेटर और डिटेक्टर',
      settings: 'सिस्टम और सेटिंग्स',
    },
    actions: {
      refresh: 'रिफ्रेश',
      soundOn: 'ध्वनि: चालू',
      soundOff: 'ध्वनि: बंद',
      seedDemo: 'डेमो डेटा भरें',
    },
    kpi: {
      totalFlagged: 'कुल फ्लैग किए गए',
      pendingReview: 'समीक्षा लंबित',
      verified: 'सत्यापित घटनाएँ',
      investigating: 'जाँच में',
      falseAlarms: 'झूठे अलार्म हटाए गए',
      activeZones: 'सक्रिय हॉटस्पॉट क्षेत्र',
      camerasOnline: 'ऑनलाइन कैमरे',
    },
    sidebar: {
      reviewerRole: 'मानव समीक्षक',
      quickPrefs: 'थीम और भाषा',
      theme: 'थीम',
      language: 'भाषा',
      timeZone: 'समय क्षेत्र',
    },
    settings: {
      lead: 'ऑपरेटर पहचान, थीम, भाषा, समय क्षेत्र, सिस्टम स्थिति और Fabric सेटअप।',
      operatorTitle: 'ऑपरेटर प्राथमिकताएँ',
      displayTitle: 'थीम, भाषा और समय क्षेत्र',
      diagnosticsTitle: 'सिस्टम डायग्नोस्टिक्स',
      reviewerLabel: 'डिफ़ॉल्ट समीक्षक / अधिकारी आईडी',
      chimeTitle: 'अलर्ट ध्वनि सूचना',
      chimeSub: 'नए SSE अलर्ट आने पर हल्की ध्वनि बजाएँ',
      previewTime: 'वर्तमान समय पूर्वावलोकन',
    },
  },
  kn: {
    brandSub: 'ಸಿಸಿಟಿವಿ ಭದ್ರತಾ ಸೂಟ್',
    groups: {
      operations: 'ಕಾರ್ಯಾಚರಣೆಗಳು',
      intelligence: 'ವಿಶ್ಲೇಷಣೆ ಮತ್ತು ಆಡಿಟ್',
      admin: 'ಆಡಳಿತ',
    },
    nav: {
      overview: 'ಕಮಾಂಡ್ ಸೆಂಟರ್',
      alerts: 'ಲೈವ್ ಅಲರ್ಟ್ ಪರಿಶೀಲನೆ',
      livefeeds: 'ಲೈವ್ ಫೀಡ್‌ಗಳು (TN)',
      map: 'ಹಾಟ್‌ಸ್ಪಾಟ್ ನಕ್ಷೆ',
      analytics: 'ವಿಶ್ಲೇಷಣೆ ಮತ್ತು ವರದಿ',
      ledger: 'ಬ್ಲಾಕ್‌ಚೈನ್ ಲೆಡ್ಜರ್',
      cameras: 'ಕ್ಯಾಮೆರಾ ಪಟ್ಟಿ',
      simulator: 'ಸಿಮ್ಯುಲೇಟರ್ ಮತ್ತು ಡಿಟೆಕ್ಟರ್',
      settings: 'ಸಿಸ್ಟಮ್ ಮತ್ತು ಸೆಟ್ಟಿಂಗ್ಸ್',
    },
    actions: {
      refresh: 'ರಿಫ್ರೆಶ್',
      soundOn: 'ಶಬ್ದ: ಆನ್',
      soundOff: 'ಶಬ್ದ: ಆಫ್',
      seedDemo: 'ಡೆಮೋ ಡೇಟಾ ಸೇರಿಸಿ',
    },
    kpi: {
      totalFlagged: 'ಒಟ್ಟು ಫ್ಲಾಗ್ ಮಾಡಲಾದವು',
      pendingReview: 'ಪರಿಶೀಲನೆ ಬಾಕಿ',
      verified: 'ಪರಿಶೀಲಿಸಿದ ಘಟನೆಗಳು',
      investigating: 'ತನಿಖೆಯಲ್ಲಿ',
      falseAlarms: 'ಸುಳ್ಳು ಅಲರ್ಟ್‌ಗಳು',
      activeZones: 'ಸಕ್ರಿಯ ಹಾಟ್‌ಸ್ಪಾಟ್‌ಗಳು',
      camerasOnline: 'ಆನ್‌ಲೈನ್ ಕ್ಯಾಮೆರಾಗಳು',
    },
    sidebar: {
      reviewerRole: 'ಮಾನವ ಪರಿಶೀಲಕರು',
      quickPrefs: 'ಥೀಮ್ ಮತ್ತು ಭಾಷೆ',
      theme: 'ಥೀಮ್',
      language: 'ಭಾಷೆ',
      timeZone: 'ಸಮಯ ವಲಯ',
    },
    settings: {
      lead: 'ಆಪರೇಟರ್ ಗುರುತು, ಥೀಮ್, ಭಾಷೆ, ಸಮಯ ವಲಯ ಮತ್ತು ಸಿಸ್ಟಮ್ ಮಾಹಿತಿ.',
      operatorTitle: 'ಆಪರೇಟರ್ ಆದ್ಯತೆಗಳು',
      displayTitle: 'ಥೀಮ್, ಭಾಷೆ ಮತ್ತು ಸಮಯ ವಲಯ',
      diagnosticsTitle: 'ಸಿಸ್ಟಮ್ ಡಯಾಗ್ನೋಸ್ಟಿಕ್ಸ್',
      reviewerLabel: 'ಡೀಫಾಲ್ಟ್ ಪರಿಶೀಲಕರ ಐಡಿ',
      chimeTitle: 'ಅಲರ್ಟ್ ಶಬ್ದ ಸೂಚನೆ',
      chimeSub: 'ಹೊಸ SSE ಅಲರ್ಟ್ ಬಂದಾಗ ಸಣ್ಣ ಶಬ್ದ ಪ್ಲೇ ಮಾಡಿ',
      previewTime: 'ಪ್ರಸ್ತುತ ಸಮಯ ಮುನ್ನೋಟ',
    },
  },
  ta: {
    brandSub: 'சிசிடிவி பாதுகாப்பு அமைப்பு',
    groups: {
      operations: 'செயல்பாடுகள்',
      intelligence: 'பகுப்பாய்வு மற்றும் தணிக்கை',
      admin: 'நிர்வாகம்',
    },
    nav: {
      overview: 'கட்டளை மையம்',
      alerts: 'நேரடி எச்சரிக்கைகள்',
      livefeeds: 'நேரடி கேமரா (TN)',
      map: 'ஹாட்ஸ்பாட் வரைபடம்',
      analytics: 'பகுப்பாய்வு & அறிக்கை',
      ledger: 'பிளாக்செயின் லெட்ஜர்',
      cameras: 'கேமரா பதிவு',
      simulator: 'சிமுலேட்டர் & டிடெக்டர்',
      settings: 'அமைப்புகள்',
    },
    actions: {
      refresh: 'புதுப்பி',
      soundOn: 'ஒலி: இயக்கத்தில்',
      soundOff: 'ஒலி: நிறுத்தப்பட்டது',
      seedDemo: 'டெமோ தரவு',
    },
    kpi: {
      totalFlagged: 'மொத்த எச்சரிக்கைகள்',
      pendingReview: 'மதிப்பாய்வு நிலுவையில்',
      verified: 'சரிபார்க்கப்பட்டவை',
      investigating: 'விசாரணையில்',
      falseAlarms: 'தவறான எச்சரிக்கைகள்',
      activeZones: 'செயலில் உள்ள பகுதிகள்',
      camerasOnline: 'ஆன்லைன் கேமராக்கள்',
    },
    sidebar: {
      reviewerRole: 'மனித மதிப்பாய்வாளர்',
      quickPrefs: 'தீம் மற்றும் மொழி',
      theme: 'தீம்',
      language: 'மொழி',
      timeZone: 'நேர மண்டலம்',
    },
    settings: {
      lead: 'ஆபரேட்டர் விவரம், தீம், மொழி, நேர மண்டலம் மற்றும் அமைப்பு நிலை.',
      operatorTitle: 'ஆபரேட்டர் விருப்பங்கள்',
      displayTitle: 'தீம், மொழி & நேர மண்டலம்',
      diagnosticsTitle: 'அமைப்பு நிலை',
      reviewerLabel: 'இயல்புநிலை அதிகாரி ஐடி',
      chimeTitle: 'எச்சரிக்கை ஒலி',
      chimeSub: 'புதிய SSE எச்சரிக்கை வரும்போது ஒலி எழுப்பவும்',
      previewTime: 'தற்போதைய நேர முன்னோட்டம்',
    },
  },
  es: {
    brandSub: 'Suite de Seguridad CCTV',
    groups: {
      operations: 'Operaciones',
      intelligence: 'Inteligencia y Auditoría',
      admin: 'Administración',
    },
    nav: {
      overview: 'Centro de Control',
      alerts: 'Alertas en Vivo',
      livefeeds: 'Cámaras Públicas (TN)',
      map: 'Mapa de Calor GIS',
      analytics: 'Analítica e Informes',
      ledger: 'Libro Blockchain',
      cameras: 'Registro de Cámaras',
      simulator: 'Simulador y Detector',
      settings: 'Sistema y Ajustes',
    },
    actions: {
      refresh: 'Actualizar',
      soundOn: 'Sonido: ON',
      soundOff: 'Sonido: OFF',
      seedDemo: 'Cargar Demo',
    },
    kpi: {
      totalFlagged: 'Total Detectados',
      pendingReview: 'Pendientes',
      verified: 'Verificados',
      investigating: 'En Investigación',
      falseAlarms: 'Falsas Alarmas',
      activeZones: 'Zonas Activas',
      camerasOnline: 'Cámaras en Línea',
    },
    sidebar: {
      reviewerRole: 'Revisor Humano',
      quickPrefs: 'Tema e Idioma',
      theme: 'Tema',
      language: 'Idioma',
      timeZone: 'Zona Horaria',
    },
    settings: {
      lead: 'Identidad del operador, tema, idioma, zona horaria y diagnóstico del sistema.',
      operatorTitle: 'Preferencias del Operador',
      displayTitle: 'Tema, Idioma y Zona Horaria',
      diagnosticsTitle: 'Diagnóstico del Sistema',
      reviewerLabel: 'ID de Revisor / Oficial',
      chimeTitle: 'Sonido de Alerta',
      chimeSub: 'Reproducir un tono sutil con alertas SSE entrantes',
      previewTime: 'Vista previa del reloj',
    },
  },
};

export function getTranslations(lang) {
  return TRANSLATIONS[lang] || TRANSLATIONS.en;
}
