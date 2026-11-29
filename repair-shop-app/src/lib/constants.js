// Repair ticket workflow. Order matters: it is the path a device takes through the shop.
export const STATUSES = [
  { id: 'received', label: 'مستلم', short: 'مستلم', icon: 'inbox', tone: 'blue' },
  { id: 'checking', label: 'قيد الفحص', short: 'فحص', icon: 'search', tone: 'violet' },
  { id: 'repairing', label: 'قيد الإصلاح', short: 'إصلاح', icon: 'wrench', tone: 'amber' },
  { id: 'waiting_parts', label: 'بانتظار قطعة', short: 'قطعة', icon: 'clock', tone: 'orange' },
  { id: 'ready', label: 'جاهز للتسليم', short: 'جاهز', icon: 'check', tone: 'green' },
  { id: 'delivered', label: 'تم التسليم', short: 'مُسلّم', icon: 'handoff', tone: 'gray' },
  { id: 'cancelled', label: 'لم يُصلَح / مرتجع', short: 'مرتجع', icon: 'x', tone: 'red' },
];

export const STATUS = Object.fromEntries(STATUSES.map((s) => [s.id, s]));

// Statuses where the device is still in the shop.
export const OPEN_STATUSES = ['received', 'checking', 'repairing', 'waiting_parts', 'ready'];

export const DEVICE_TYPES = [
  { id: 'phone', label: 'موبايل' },
  { id: 'tablet', label: 'تابلت' },
  { id: 'laptop', label: 'لابتوب' },
  { id: 'watch', label: 'ساعة' },
  { id: 'other', label: 'أخرى' },
];

export const BRANDS = [
  'Samsung', 'Apple', 'Xiaomi', 'Redmi', 'Huawei', 'Honor', 'Oppo', 'Realme', 'Vivo',
  'Infinix', 'Tecno', 'itel', 'Nokia', 'OnePlus', 'Motorola', 'Google', 'Lenovo',
  'HP', 'Dell', 'Asus', 'Acer', 'Sony', 'ZTE',
];

export const COMMON_ISSUES = [
  'شاشة مكسورة', 'بطارية', 'منفذ الشحن', 'لا يشحن', 'لا يعمل', 'سوفتوير / تفليش',
  'فك قفل / حساب', 'سماعة', 'مايك', 'كاميرا', 'دخول ماء', 'أزرار', 'شبكة / إشارة',
  'واي فاي / بلوتوث', 'تعليق / بطء', 'زجاج خلفي',
];

export const ACCESSORIES = ['شاحن', 'كابل', 'كفر', 'شريحة', 'ذاكرة', 'علبة', 'سماعة', 'قلم', 'لا شيء'];

export const PRODUCT_CATEGORIES = ['قطع غيار', 'شاشات', 'بطاريات', 'إكسسوارات', 'شواحن وكابلات', 'كفرات وحمايات', 'سماعات', 'أجهزة', 'أخرى'];

export const EXPENSE_CATEGORIES = ['إيجار', 'كهرباء', 'إنترنت', 'رواتب', 'شراء قطع', 'مواصلات', 'صيانة المحل', 'أخرى'];

export const CURRENCIES = [
  { symbol: '$', label: 'دولار أمريكي ($)', decimals: 2 },
  { symbol: 'ل.س', label: 'ليرة سورية (ل.س)', decimals: 0 },
  { symbol: 'ل.ل', label: 'ليرة لبنانية (ل.ل)', decimals: 0 },
  { symbol: '₺', label: 'ليرة تركية (₺)', decimals: 2 },
  { symbol: 'د.أ', label: 'دينار أردني (د.أ)', decimals: 2 },
  { symbol: 'د.ع', label: 'دينار عراقي (د.ع)', decimals: 0 },
  { symbol: 'ج.م', label: 'جنيه مصري (ج.م)', decimals: 2 },
  { symbol: 'ر.س', label: 'ريال سعودي (ر.س)', decimals: 2 },
  { symbol: 'د.إ', label: 'درهم إماراتي (د.إ)', decimals: 2 },
  { symbol: 'د.ك', label: 'دينار كويتي (د.ك)', decimals: 3 },
  { symbol: 'د.ج', label: 'دينار جزائري (د.ج)', decimals: 2 },
  { symbol: 'د.م', label: 'درهم مغربي (د.م)', decimals: 2 },
  { symbol: 'د.ت', label: 'دينار تونسي (د.ت)', decimals: 3 },
  { symbol: 'د.ل', label: 'دينار ليبي (د.ل)', decimals: 2 },
  { symbol: '€', label: 'يورو (€)', decimals: 2 },
];

export const DEFAULT_TEMPLATES = {
  received:
    'مرحباً {name} 👋\nتم استلام جهازك {device} في {shop}.\nرقم الوصل: {no}\nالمشكلة: {issue}\nالتكلفة التقديرية: {cost}\nسنبلغك فور جاهزيته.',
  ready:
    'مرحباً {name} ✅\nجهازك {device} جاهز للاستلام من {shop}.\nرقم الوصل: {no}\nالمبلغ المتبقي: {remaining}\nبانتظارك.',
  debt:
    'مرحباً {name}\nنذكّرك بأن الرصيد المستحق لدى {shop} هو {remaining}.\nشكراً لتعاملك معنا.',
  installment:
    'مرحباً {name}\nنذكّرك بموعد القسط رقم {index} بقيمة {amount} بتاريخ {due} لدى {shop}.\nشكراً لك.',
};

export const DEFAULT_TERMS =
  'الجهاز غير المستلم خلال 30 يوماً من تاريخ الجاهزية لا يتحمل المحل مسؤوليته.\nالضمان يشمل القطعة المستبدلة فقط ولا يشمل الكسر أو دخول السوائل.\nيرجى إحضار هذا الوصل عند الاستلام.';
