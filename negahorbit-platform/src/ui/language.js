const STORAGE_KEY = 'negahorbit_language';

const persian = {
  'NegahOrbit — Intelligent Banking AI Platform': 'نگاه اوربیت — پلتفرم هوش مصنوعی بانکی',
  'NegahOrbit Interactive 3D Stage': 'صحنه تعاملی سه‌بعدی نگاه اوربیت',
  'NegahOrbit Home': 'صفحه اصلی نگاه اوربیت',
  'NegahOrbit': 'نگاه اوربیت',
  'AI Banking Orbit': 'مدار هوش بانکی',
  'Color palette switcher': 'انتخاب پالت رنگ',
  'Primary actions': 'عملیات اصلی',
  'Search': 'جست‌وجو',
  'Orbits': 'مدارها',
  'Contact': 'تماس',
  'Open Orbits Navigation': 'باز کردن فهرست مدارها',
  'Drag 3D · Press T for Palette': 'چرخاندن صحنه با کشیدن · تغییر پالت با کلید T',
  'NegahOrbit chapter navigation': 'پیمایش بخش‌های نگاه اوربیت',
  'Quick service search': 'جست‌وجوی سریع سرویس‌ها',
  'Search NegahOrbit services, IP endpoints, or palettes...': 'جست‌وجوی سرویس، نشانی IP یا پالت رنگ…',
  '↑↓ Navigate · ↵ Jump & Morph': '↑↓ پیمایش · ↵ رفتن به مدار',
  '8 Satellites Indexed': '۸ سرویس در فهرست',
  'Services JSON Manager': 'مدیریت فایل سرویس‌ها',
  'NegahOrbit Registry': 'فهرست سرویس‌های نگاه اوربیت',
  'Close [×]': 'بستن [×]',
  'Visual Editor': 'ویرایشگر دیداری',
  'Raw JSON': 'JSON خام',
  'Copy': 'کپی',
  'Export .json': 'خروجی JSON',
  'Import': 'ورود فایل',
  'Reset': 'بازنشانی',
  'NegahOrbit navigation': 'پیمایش نگاه اوربیت',
  'NegahOrbit Map': 'نقشه نگاه اوربیت',
  'HERO / NEGAHORBIT': 'صفحه اصلی / نگاه اوربیت',
  'ORBIT 01 — CHATBOTS': 'مدار ۰۱ — چت‌بات‌ها',
  'ORBIT 02 — ASR (STT & TTS)': 'مدار ۰۲ — پردازش گفتار',
  'ORBIT 03 — AGENTIC ASSISTANT': 'مدار ۰۳ — دستیار هوشمند',
  'ORBIT 04 — OCR VISION': 'مدار ۰۴ — خوانش اسناد',
  'NEGAHORBIT — ENTERPRISE BANKING INTELLIGENCE': 'نگاه اوربیت — هوش مصنوعی بانکی سازمانی',
  '100% OFFLINE · GPU-ACCELERATED': 'کاملاً آفلاین · با شتاب‌دهی پردازنده گرافیکی',
  'Contact NegahOrbit': 'تماس با نگاه اوربیت',
  'CONNECT WITH': 'تماس با',
  'NEGAHORBIT': 'نگاه اوربیت',
  'Request enterprise integration access for Chatbots, ASR, Agentic Banking Assistant, or OCR.': 'برای یکپارچه‌سازی سازمانی چت‌بات‌ها، پردازش گفتار، دستیار هوشمند بانکی یا خوانش اسناد، درخواست دسترسی بدهید.',
  'Name': 'نام',
  'Your full name': 'نام و نام خانوادگی',
  'Work Email': 'ایمیل کاری',
  'Primary Orbit': 'مدار موردنظر',
  'Orbit 01 — Chatbots (Hibot, NegahBoom, CRM, Document)': 'مدار ۰۱ — چت‌بات‌ها (های‌بات، نگاه‌بوم، CRM، اسناد)',
  'Orbit 02 — ASR (STT & TTS)': 'مدار ۰۲ — تبدیل گفتار به متن و متن به گفتار',
  'Orbit 03 — Agentic Banking Assistant': 'مدار ۰۳ — دستیار هوشمند بانکی',
  'Orbit 04 — OCR & Document Vision': 'مدار ۰۴ — خوانش و پردازش اسناد',
  'Full NegahOrbit Platform': 'کل پلتفرم نگاه اوربیت',
  'Request Access': 'درخواست دسترسی',
  'Request received — the NegahOrbit AI engineering team will follow up shortly.': 'درخواست شما دریافت شد. تیم مهندسی هوش مصنوعی نگاه اوربیت به‌زودی پیگیری می‌کند.',

  '00 / NegahOrbit Platform': '۰۰ / پلتفرم نگاه اوربیت',
  'BANKING AI': 'هوش بانکی',
  'Eight enterprise AI satellites—Chatbots, ASR, Agentic Banking, and OCR—orchestrated in one unified financial orbit.': 'هشت سرویس هوش مصنوعی سازمانی در یک پلتفرم مالی یکپارچه: چت‌بات‌ها، پردازش گفتار، دستیار بانکی و خوانش اسناد.',
  'Explore Orbits': 'کاوش مدارها',
  'Quick Jump': 'دسترسی سریع',
  'Scroll to Chatbots orbit': 'رفتن به مدار چت‌بات‌ها',
  'SCROLL': 'پیمایش',
  'Hero Orbit': 'مدار اصلی',
  'CHATBOTS': 'چت‌بات‌ها',
  'ASR': 'پردازش گفتار',
  'AGENTIC': 'دستیار',
  'ASSISTANT': 'هوشمند',
  'AGENTIC ASSISTANT': 'دستیار هوشمند',
  'OCR': 'خوانش اسناد',
  'Orbit 01 — Conversational Intelligence': 'مدار ۰۱ — هوش مکالمه‌ای',
  'Orbit 02 — Acoustic & Voice Engines': 'مدار ۰۲ — پردازش صدا و گفتار',
  'Orbit 03 — Autonomous Banking Core': 'مدار ۰۳ — بانکداری خودکار',
  'Orbit 04 — Optical Document Vision': 'مدار ۰۴ — خوانش نوری اسناد',
  'Orbit': 'مدار',
  'Hibot': 'های‌بات',
  'NegahBoom': 'نگاه‌بوم',
  'Document': 'اسناد',
  'STT': 'گفتار به متن',
  'TTS': 'متن به گفتار',
  'Agentic Assistant': 'دستیار هوشمند',
  'Chatbot': 'چت‌بات',
  'Speech-to-Text': 'تبدیل گفتار به متن',
  'Text-to-Speech': 'تبدیل متن به گفتار',
  'Banking App': 'برنامه بانکی',
  'Document Vision': 'پردازش اسناد',
  'A friendly assistant that answers questions about Negah services in plain language.': 'دستیاری که پرسش‌های شما درباره سرویس‌های نگاه را به زبان ساده پاسخ می‌دهد.',
  'Conversational guidance tailored for NegahBoom ecosystem services and customer inquiries.': 'راهنمای گفت‌وگومحور برای استفاده از سرویس‌های نگاه‌بوم و پاسخ‌گویی به پرسش‌های مشتریان.',
  'An intelligent copilot connected to CRM workflows to accelerate support and customer resolution.': 'دستیار هوشمند متصل به فرایندهای CRM برای پشتیبانی سریع‌تر و رفع مشکلات مشتریان.',
  'Grounded Q&A over internal manuals, policies, and banking documents with instant citations.': 'پاسخ به پرسش‌ها بر پایه راهنماها، سیاست‌ها و اسناد داخلی بانک، همراه با ارجاع به منابع.',
  'Real-time speech recognition that transcribes voice commands and calls with high accuracy.': 'تشخیص گفتار در لحظه و تبدیل دقیق فرمان‌های صوتی و تماس‌ها به متن.',
  'Natural, expressive neural voice synthesis built for banking assistants and voice channels.': 'تولید گفتار با صدای طبیعی و بیان روان برای دستیارهای بانکی و کانال‌های صوتی.',
  'An autonomous banking copilot that plans and executes multi-step financial actions inside the app.': 'دستیار بانکی خودکاری که عملیات مالی چندمرحله‌ای را در برنامه برنامه‌ریزی و اجرا می‌کند.',
  'Instant optical character recognition and structured extraction for IDs, checks, and forms.': 'خوانش نوری فوری و استخراج داده‌های ساختاریافته از کارت‌های شناسایی، چک‌ها و فرم‌ها.',
  'LIVE': 'فعال',
  'BETA': 'آزمایشی',
  'SOON': 'به‌زودی',
  'Launch Service ↗': 'اجرای سرویس ↗',
  'Configure IP / URL ↗': 'تنظیم نشانی سرویس ↗',
  'Unconfigured endpoint': 'نشانی تنظیم نشده',
  '3D:': 'سه‌بعدی:',
  'HERO ORBIT': 'مدار اصلی',
  'ORBIT {chapter}': 'مدار {chapter}',
  'GPU · {fps} FPS': 'پردازنده گرافیکی · {fps} فریم‌برثانیه',
  'ambient-void': 'فضای آغازین',
  'speech-bubbles': 'حباب‌های گفت‌وگو',
  'ecosystem-globe': 'کره زیست‌بوم',
  'crm-constellation': 'صورت فلکی CRM',
  'rag-documents': 'اسناد بازیابی‌شده',
  'microphone-wave': 'موج میکروفون',
  'speaker-synthesis': 'تولید گفتار',
  'agentic-card-orbit': 'مدار کارت بانکی',
  'ocr-scanner': 'اسکنر اسناد',
  'Click to interact with NegahOrbit Agent': 'برای تعامل با دستیار نگاه اوربیت کلیک کنید',

  'No matching services or themes': 'سرویس یا پالت منطبق یافت نشد',
  'Palette: {name}': 'پالت: {name}',
  'Switch NegahOrbit theme immediately': 'تغییر فوری پالت نگاه اوربیت',
  'THEME': 'پالت',
  'theme palette': 'تم پالت رنگ',
  'Launch ↗': 'اجرا ↗',
  'Wire ↗': 'تنظیم نشانی ↗',
  'Obsidian & Champagne': 'ابسیدین و شامپاینی',
  'Slate & Platinum': 'سنگ لوح و پلاتینی',
  'Espresso & Copper': 'اسپرسو و مسی',
  'Architectural Stone': 'سنگ معماری',
  '{name} (Press T to cycle)': '{name} (تغییر با کلید T)',
  'Switch to {name} palette': 'تغییر به پالت {name}',

  'Enter an IP:port or URL (then export services.json to persist on disk).': 'نشانی سرویس را وارد کنید. برای ذخیره روی دیسک، از فایل services.json خروجی بگیرید.',
  'Apply Raw JSON': 'اعمال JSON خام',
  'Preview 3D': 'پیش‌نمایش سه‌بعدی',
  'Address (URL or IP:Port)': 'نشانی (URL یا IP:Port)',
  'http://192.168.10.25:8001 or https://...': 'http://192.168.10.25:8001 یا https://...',
  'Open In': 'باز کردن در',
  'same-tab': 'همین زبانه',
  'new-tab': 'زبانه جدید',
  'Status': 'وضعیت',
  'live': 'فعال',
  'beta': 'آزمایشی',
  'coming-soon': 'به‌زودی',
  'Tagline': 'توضیح کوتاه',
  'Copied services.json to clipboard.': 'فایل services.json در کلیپ‌بورد کپی شد.',
  'Copied services.json': 'فایل services.json کپی شد',
  'Clipboard blocked — use Export .json instead.': 'کلیپ‌بورد در دسترس نیست. از دکمه خروجی JSON استفاده کنید.',
  'Exported services.json — place it in the project root.': 'فایل services.json آماده شد. آن را در پوشه اصلی پروژه قرار دهید.',
  'Reloaded from services.json.': 'فهرست از فایل services.json بارگذاری شد.',
  'Reset to default registry.': 'فهرست سرویس‌ها به حالت پیش‌فرض برگشت.',
  'Applied raw JSON to NegahOrbit.': 'JSON خام در نگاه اوربیت اعمال شد.',
  'JSON must include a "services" array.': 'فایل JSON باید آرایه‌ای با نام services داشته باشد.',
  'Invalid JSON: {error}': 'JSON نامعتبر: {error}',
  'Imported {file}.': 'فایل {file} وارد شد.',
  'Import failed: {error}': 'ورود فایل ناموفق بود: {error}',
};

const originals = new WeakMap();

export function t(source, values) {
  const language = document.documentElement.lang;
  const message = language === 'fa' && Object.hasOwn(persian, source) ? persian[source] : source;
  return values ? message.replace(/\{(\w+)\}/g, (_, key) => t(values[key])) : message;
}

// Translate only marked text nodes and attributes, keeping controls and their state in place.
export function localize(root) {
  for (const element of root.querySelectorAll('[data-i18n]')) {
    if (element.dataset.i18n) {
      const attributes = element.dataset.i18n.split(' ');
      if (!originals.has(element)) {
        originals.set(element, attributes.map(name => [name, element.getAttribute(name)]));
      }
      for (const [name, source] of originals.get(element)) {
        element.setAttribute(name, t(source));
      }
    } else {
      for (const node of element.childNodes) {
        if (node.nodeType !== Node.TEXT_NODE || !node.nodeValue.trim()) continue;
        if (!originals.has(node)) originals.set(node, node.nodeValue);
        const source = originals.get(node);
        const label = source.trim();
        const translation = t(label);
        const displayed = label === translation ? label : `\u2067${translation}\u2069`;
        const value = source.replace(label, () => displayed);
        if (node.nodeValue !== value) node.nodeValue = value;
      }
    }
  }
}

export function setLanguage(language) {
  document.documentElement.lang = language;
  const button = document.getElementById('language-toggle');
  const nextIsPersian = language === 'en';
  button.textContent = nextIsPersian ? 'فارسی' : 'EN';
  button.lang = nextIsPersian ? 'fa' : 'en';
  button.setAttribute('aria-label', nextIsPersian ? 'تغییر زبان به فارسی' : 'Switch to English');
  localize(document);
}

export function savedLanguage() {
  try {
    if (localStorage.getItem(STORAGE_KEY) === 'fa') return 'fa';
  } catch (_) {}
  return 'en';
}

export function toggleLanguage() {
  const next = document.documentElement.lang === 'fa' ? 'en' : 'fa';
  setLanguage(next);
  try { localStorage.setItem(STORAGE_KEY, next); } catch (_) {}
}
