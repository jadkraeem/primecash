// =========================================================
// أدوات برايم كاش: من يراها (الدور)، وأي وحدة في الاشتراك تفتحها، ولأي نوع نشاط.
// القفل الحقيقي في القاعدة (has_module + RLS)؛ هذه القائمة للعرض فقط.
// =========================================================
import type { LucideIcon } from 'lucide-react';
import {
  LayoutDashboard, ReceiptText, ChefHat, Wallet, ChartColumn, Trophy, BriefcaseBusiness, Package, BookOpen,
  BadgePercent, DollarSign, Printer, History, BellRing, ScanEye, Users, Store, Ticket, Wifi, Nfc, DatabaseBackup,
  HandCoins, CalendarClock, Clock, Truck, GraduationCap, Settings, CircleHelp, KeyRound, Hand,
} from 'lucide-react';
import { identityOf } from '../business/identity';
import type { BusinessKind, BusinessProfile } from '../business/profiles';
import type { Business, Role } from '../session/types';

export type Group = 'sell' | 'money' | 'stock' | 'admin';
export const GROUP_LABEL: Record<Group, string> = { sell: 'البيع', money: 'المحاسبة', stock: 'المخزون والأصناف', admin: 'الإدارة' };
/** عنوان المجموعة حسب النوع: «المخزون والمنتجات» للمتجر، و«المشتريات» للمدرسة (بلا مخزون) */
export const groupLabel = (g: Group, p: BusinessProfile) =>
  g !== 'stock' ? GROUP_LABEL[g] : p.kind === 'school' ? 'المشتريات' : `المخزون وال${identityOf(p.kind).items}`;

export interface Tool {
  id: string;
  group: Group;
  icon: LucideIcon;
  label: (p: BusinessProfile) => string;
  /** وحدة الاشتراك التي تفتح الأداة؛ null = متاحة لكل اشتراك */
  module: string | null;
  roles: Role[];
  /** للأنشطة ذات الطاولات والمطبخ فقط */
  dineIn?: boolean;
  /** أنواع النشاط التي تناسبها الأداة (غيابها: كلها) */
  kinds?: BusinessKind[];
  path: string;
}

// المطبخ: شاشة الطلبات وحدها (تحضير ← جاهز + ورقة المطبخ)، ولا يرى أي أداة أخرى
const ALL: Role[] = ['owner', 'manager', 'cashier', 'kitchen'];
const STAFF: Role[] = ['owner', 'manager', 'cashier'];
const BOSS: Role[] = ['owner', 'manager'];

export const TOOLS: Tool[] = [
  { id: 'dashboard', group: 'sell', icon: LayoutDashboard, label: () => 'نظرة عامة', module: 'accounting', roles: BOSS, path: '/' },
  { id: 'orders', group: 'sell', icon: ReceiptText, label: (p) => `${p.sales} والبيع`, module: 'orders', roles: STAFF, path: '/orders' },
  { id: 'kitchen', group: 'sell', icon: ChefHat, label: () => 'شاشة المطبخ', module: 'kitchen', roles: ALL, dineIn: true, path: '/kitchen' },
  { id: 'calls', group: 'sell', icon: Hand, label: () => 'نداءات المنيو', module: 'orders', roles: STAFF, dineIn: true, path: '/calls' },
  { id: 'preorders', group: 'sell', icon: CalendarClock, label: () => 'الطلبات المسبقة والتوصيل', module: 'preorders', roles: STAFF, kinds: ['cafe', 'restaurant', 'shop', 'pharmacy', 'library', 'flowers'], path: '/preorders' },
  { id: 'schedule', group: 'sell', icon: Clock, label: (p) => (p.dineIn ? 'المواعيد وحجز الطاولات' : 'المواعيد والحجوزات'), module: 'booking', roles: STAFF, kinds: ['cafe', 'restaurant', 'shop', 'pharmacy', 'library', 'flowers'], path: '/schedule' },
  { id: 'loyalty', group: 'sell', icon: Ticket, label: () => 'بطاقة الولاء', module: 'loyalty', roles: STAFF, kinds: ['cafe', 'restaurant', 'shop', 'pharmacy', 'library', 'flowers'], path: '/loyalty' },
  { id: 'promo', group: 'sell', icon: BadgePercent, label: () => 'العروض والفعاليات', module: 'menu', roles: STAFF, kinds: ['cafe', 'restaurant', 'shop', 'pharmacy', 'library', 'flowers'], path: '/promo' },

  { id: 'cash', group: 'money', icon: Wallet, label: () => 'الصندوق والورديات', module: 'accounting', roles: STAFF, path: '/cash' },
  { id: 'reports', group: 'money', icon: ChartColumn, label: () => 'التقارير', module: 'accounting', roles: BOSS, path: '/reports' },
  { id: 'items', group: 'money', icon: Trophy, label: (p) => `تقرير ${identityOf(p.kind).items}`, module: 'accounting', roles: BOSS, kinds: ['cafe', 'restaurant', 'shop', 'pharmacy', 'library', 'flowers', 'warehouse'], path: '/items' },
  { id: 'payroll', group: 'money', icon: BriefcaseBusiness, label: () => 'الرواتب', module: 'accounting', roles: STAFF, path: '/payroll' },
  { id: 'school', group: 'money', icon: GraduationCap, label: () => 'الطلاب والأقساط', module: 'school', roles: STAFF, kinds: ['school'], path: '/school' },
  { id: 'credit', group: 'money', icon: HandCoins, label: () => 'العملاء والديون', module: 'credit', roles: STAFF, path: '/credit' },
  { id: 'fx', group: 'money', icon: DollarSign, label: () => 'سعر الدولار', module: 'menu', roles: ['owner'], kinds: ['cafe', 'restaurant', 'shop', 'pharmacy', 'library', 'flowers'], path: '/fx' },

  { id: 'catalog', group: 'stock', icon: BookOpen, label: (p) => `إدارة ${p.catalog}`, module: 'menu', roles: STAFF, kinds: ['cafe', 'restaurant', 'shop', 'pharmacy', 'library', 'flowers', 'warehouse'], path: '/catalog' },
  { id: 'suppliers', group: 'stock', icon: Truck, label: () => 'الموردون والمشتريات', module: 'suppliers', roles: BOSS, path: '/suppliers' },
  { id: 'inventory', group: 'stock', icon: Package, label: () => 'المخزون والجرد', module: 'inventory', roles: STAFF, kinds: ['cafe', 'restaurant', 'shop', 'pharmacy', 'library', 'flowers', 'warehouse'], path: '/inventory' },

  { id: 'approvals', group: 'admin', icon: BellRing, label: () => 'الموافقات', module: null, roles: STAFF, path: '/approvals' },
  { id: 'audit', group: 'admin', icon: ScanEye, label: () => 'سجل التتبع', module: null, roles: BOSS, path: '/audit' },
  { id: 'codes', group: 'admin', icon: KeyRound, label: () => 'رموز الموظفين', module: 'orders', roles: ['owner'], dineIn: true, path: '/codes' },
  { id: 'staff', group: 'admin', icon: Users, label: () => 'الموظفون', module: null, roles: ['owner'], path: '/staff' },
  { id: 'branches', group: 'admin', icon: Store, label: () => 'الفروع', module: 'branch', roles: ['owner'], path: '/branches' },
  { id: 'printer', group: 'admin', icon: Printer, label: () => 'إعدادات الطباعة', module: 'orders', roles: STAFF, path: '/printer' },
  { id: 'printlog', group: 'admin', icon: History, label: () => 'سجل الطباعة', module: 'orders', roles: STAFF, path: '/printlog' },
  { id: 'wifi', group: 'admin', icon: Wifi, label: () => 'شبكة الواي فاي', module: 'orders', roles: STAFF, dineIn: true, path: '/wifi' },
  { id: 'nfc', group: 'admin', icon: Nfc, label: () => 'ملصقات NFC', module: 'nfc', roles: BOSS, dineIn: true, path: '/nfc' },
  { id: 'settings', group: 'admin', icon: Settings, label: () => 'الإعدادات', module: null, roles: STAFF, path: '/settings' },
  { id: 'backup', group: 'admin', icon: DatabaseBackup, label: () => 'النسخة الاحتياطية', module: null, roles: ['owner'], path: '/backup' },
  { id: 'help', group: 'admin', icon: CircleHelp, label: () => 'المساعدة', module: null, roles: STAFF, path: '/help' },
];

/** الأدوات المفتوحة لهذا الحساب ولدوره ولنوع نشاطه */
export const toolsFor = (b: Business, p: BusinessProfile) =>
  TOOLS.filter((t) => (!t.module || b.modules?.[t.module]) && t.roles.includes(b.role) && (!t.dineIn || p.dineIn) && (!t.kinds || t.kinds.includes(p.kind)));
