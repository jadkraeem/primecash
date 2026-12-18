// =========================================================
// أدوات برايم كاش: من يراها (الدور)، وأي وحدة في الاشتراك تفتحها، ولأي نوع نشاط.
// القفل الحقيقي في القاعدة (has_module + RLS)؛ هذه القائمة للعرض فقط.
// =========================================================
import type { LucideIcon } from 'lucide-react';
import {
  LayoutDashboard, ReceiptText, ChefHat, Wallet, ChartColumn, Trophy, BriefcaseBusiness, Package, BookOpen,
  BadgePercent, DollarSign, Printer, History, BellRing, ScanEye, Users, Store, Ticket, Wifi, Nfc, DatabaseBackup,
  HandCoins, CalendarClock, Clock, Truck, GraduationCap, Settings, CircleHelp, Headset, Hand, Scale, QrCode, ShieldCheck,
} from 'lucide-react';
import { identityOf } from '../business/identity';
import type { BusinessKind, BusinessProfile } from '../business/profiles';
import type { Business, Role } from '../session/types';

export type Group = 'sell' | 'customers' | 'stock' | 'money' | 'team' | 'admin';
export const GROUP_LABEL: Record<Group, string> = { sell: 'البيع اليومي', customers: 'الزبائن والتسويق', stock: 'المخزون والأصناف', money: 'المحاسبة', team: 'الفريق', admin: 'النظام' };
/** عنوان المجموعة حسب النوع: «المنيو والمخزون» للمقهى والمطعم، «المخزون والمنتجات» للمتجر، «المشتريات» للمدرسة */
export const groupLabel = (g: Group, p: BusinessProfile) =>
  g !== 'stock' ? GROUP_LABEL[g] : p.kind === 'school' ? 'المشتريات' : p.dineIn ? 'المنيو والمخزون' : `المخزون وال${identityOf(p.kind).items}`;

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
  /** صلاحية تفتح الأداة للكاشير إن منحها المالك (صفحة «الصلاحيات») */
  perm?: string;
}

// المطبخ: شاشة الطلبات وحدها (تحضير ← جاهز + ورقة المطبخ)، ولا يرى أي أداة أخرى
const ALL: Role[] = ['owner', 'manager', 'cashier', 'kitchen'];
const STAFF: Role[] = ['owner', 'manager', 'cashier'];
const BOSS: Role[] = ['owner', 'manager'];

export const TOOLS: Tool[] = [
  // ---------- البيع اليومي ----------
  { id: 'dashboard', group: 'sell', icon: LayoutDashboard, label: () => 'نظرة عامة', module: 'accounting', roles: BOSS, perm: 'reports', path: '/' },
  { id: 'orders', group: 'sell', icon: ReceiptText, label: (p) => `${p.sales} والبيع`, module: 'orders', roles: STAFF, path: '/orders' },
  { id: 'kitchen', group: 'sell', icon: ChefHat, label: () => 'شاشة المطبخ', module: 'kitchen', roles: ALL, dineIn: true, path: '/kitchen' },
  { id: 'tables', group: 'sell', icon: QrCode, label: () => 'الطاولات ورموز QR', module: 'orders', roles: STAFF, dineIn: true, path: '/tables' },
  { id: 'calls', group: 'sell', icon: Hand, label: () => 'نداءات المنيو', module: 'orders', roles: STAFF, dineIn: true, path: '/calls' },
  { id: 'preorders', group: 'sell', icon: CalendarClock, label: () => 'الطلبات المسبقة والتوصيل', module: 'preorders', roles: STAFF, kinds: ['cafe', 'restaurant', 'shop', 'pharmacy', 'library', 'flowers'], path: '/preorders' },
  { id: 'schedule', group: 'sell', icon: Clock, label: (p) => (p.dineIn ? 'المواعيد وحجز الطاولات' : 'المواعيد والحجوزات'), module: 'booking', roles: STAFF, kinds: ['cafe', 'restaurant', 'shop', 'pharmacy', 'library', 'flowers'], path: '/schedule' },
  { id: 'approvals', group: 'sell', icon: BellRing, label: () => 'الموافقات', module: null, roles: STAFF, path: '/approvals' },

  // ---------- الزبائن والتسويق ----------
  { id: 'loyalty', group: 'customers', icon: Ticket, label: () => 'بطاقة الولاء', module: 'loyalty', roles: STAFF, kinds: ['cafe', 'restaurant', 'shop', 'pharmacy', 'library', 'flowers'], path: '/loyalty' },
  { id: 'promo', group: 'customers', icon: BadgePercent, label: () => 'العروض والفعاليات', module: 'menu', roles: STAFF, kinds: ['cafe', 'restaurant', 'shop', 'pharmacy', 'library', 'flowers'], path: '/promo' },
  { id: 'credit', group: 'customers', icon: HandCoins, label: () => 'العملاء والديون', module: 'credit', roles: STAFF, path: '/credit' },

  // ---------- المنيو والمخزون ----------
  { id: 'catalog', group: 'stock', icon: BookOpen, label: (p) => `إدارة ${p.catalog}`, module: 'menu', roles: STAFF, kinds: ['cafe', 'restaurant', 'shop', 'pharmacy', 'library', 'flowers', 'warehouse'], path: '/catalog' },
  { id: 'recipes', group: 'stock', icon: Scale, label: () => 'المقادير والكلفة', module: 'inventory', roles: BOSS, perm: 'inventory', kinds: ['cafe', 'restaurant'], path: '/recipes' },
  { id: 'inventory', group: 'stock', icon: Package, label: () => 'المخزون والجرد', module: 'inventory', roles: STAFF, kinds: ['cafe', 'restaurant', 'shop', 'pharmacy', 'library', 'flowers', 'warehouse'], path: '/inventory' },
  { id: 'suppliers', group: 'stock', icon: Truck, label: () => 'الموردون والمشتريات', module: 'suppliers', roles: BOSS, perm: 'suppliers', path: '/suppliers' },
  { id: 'fx', group: 'stock', icon: DollarSign, label: () => 'سعر الدولار', module: 'menu', roles: ['owner'], perm: 'fx', kinds: ['cafe', 'restaurant', 'shop', 'pharmacy', 'library', 'flowers'], path: '/fx' },

  // ---------- المحاسبة ----------
  { id: 'cash', group: 'money', icon: Wallet, label: () => 'الصندوق والورديات', module: 'accounting', roles: STAFF, path: '/cash' },
  { id: 'reports', group: 'money', icon: ChartColumn, label: () => 'التقارير', module: 'accounting', roles: BOSS, perm: 'reports', path: '/reports' },
  { id: 'items', group: 'money', icon: Trophy, label: (p) => `تقرير ال${identityOf(p.kind).items}`, module: 'accounting', roles: BOSS, perm: 'reports', kinds: ['cafe', 'restaurant', 'shop', 'pharmacy', 'library', 'flowers', 'warehouse'], path: '/items' },
  { id: 'payroll', group: 'money', icon: BriefcaseBusiness, label: () => 'الرواتب', module: 'accounting', roles: STAFF, path: '/payroll' },
  { id: 'school', group: 'money', icon: GraduationCap, label: () => 'الطلاب والأقساط', module: 'school', roles: STAFF, kinds: ['school'], path: '/school' },

  // ---------- الفريق ----------
  { id: 'team', group: 'team', icon: Users, label: () => 'الفريق والدوام', module: null, roles: BOSS, path: '/team' },
  { id: 'audit', group: 'team', icon: ScanEye, label: () => 'سجل التتبع', module: null, roles: BOSS, perm: 'audit', path: '/audit' },
  { id: 'perms', group: 'team', icon: ShieldCheck, label: () => 'الصلاحيات', module: null, roles: ['owner'], path: '/permissions' },
  { id: 'branches', group: 'team', icon: Store, label: () => 'الفروع', module: 'branch', roles: ['owner'], path: '/branches' },

  // ---------- النظام ----------
  { id: 'settings', group: 'admin', icon: Settings, label: () => 'الإعدادات', module: null, roles: STAFF, path: '/settings' },
  { id: 'printer', group: 'admin', icon: Printer, label: () => 'إعدادات الطباعة', module: 'orders', roles: STAFF, path: '/printer' },
  { id: 'printlog', group: 'admin', icon: History, label: () => 'سجل الطباعة', module: 'orders', roles: STAFF, path: '/printlog' },
  { id: 'wifi', group: 'admin', icon: Wifi, label: () => 'شبكة الواي فاي', module: 'orders', roles: STAFF, dineIn: true, path: '/wifi' },
  { id: 'nfc', group: 'admin', icon: Nfc, label: () => 'ملصقات NFC', module: 'nfc', roles: BOSS, dineIn: true, path: '/nfc' },
  { id: 'backup', group: 'admin', icon: DatabaseBackup, label: () => 'النسخة الاحتياطية', module: null, roles: ['owner'], path: '/backup' },
  { id: 'help', group: 'admin', icon: CircleHelp, label: () => 'المساعدة', module: null, roles: STAFF, path: '/help' },
  { id: 'support', group: 'admin', icon: Headset, label: () => 'خدمة العملاء', module: null, roles: BOSS, path: '/support' },
];

/** أداة ليست من أقسام الدور لكن صاحب العمل منحها لهذا الحساب (صفحة «الصلاحيات»: الكاشير، والمدير لسعر الدولار) */
export const granted = (b: Pick<Business, 'role' | 'perms'>, t: Tool) =>
  (b.role === 'cashier' || b.role === 'manager') && !!t.perm && !!b.perms?.includes(t.perm);

/** الأدوات المفتوحة لهذا الحساب ولدوره ولنوع نشاطه، وضمن ما اختارته الإدارة له (المساعدة والإعدادات دائماً) */
export const toolsFor = (b: Business, p: BusinessProfile) =>
  TOOLS.filter((t) => (!t.module || b.modules?.[t.module]) && (t.roles.includes(b.role) || granted(b, t)) && (!t.dineIn || p.dineIn) && (!t.kinds || t.kinds.includes(p.kind))
    && (!b.tools || t.id === 'help' || t.id === 'settings' || b.tools.includes(t.id) || (!t.roles.includes(b.role) && granted(b, t)))
    // مشروع خاص: أدواته في تطبيقه، وهنا الفريق والإعدادات والمساعدة فقط
    && (!b.external || t.id === 'team' || t.id === 'settings' || t.id === 'help'));
