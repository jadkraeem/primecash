// =========================================================
// أدوات برايم كاش: من يراها (الدور)، وأي وحدة في الاشتراك تفتحها، ولأي نوع نشاط.
// path = شاشة مبنية في برايم كاش. classic = شاشة ما زالت في تطبيق PrimeView وتُنقل مرحلة بعد مرحلة.
// القفل الحقيقي في القاعدة (has_module + RLS)؛ هذه القائمة للعرض فقط.
// =========================================================
import type { LucideIcon } from 'lucide-react';
import {
  LayoutDashboard, ReceiptText, ChefHat, Wallet, ChartColumn, Trophy, BriefcaseBusiness, Package, BookOpen,
  BadgePercent, DollarSign, Printer, History, BellRing, ScanEye, Users, Store, Ticket, Wifi, Nfc, DatabaseBackup,
  HandCoins, CalendarClock, Truck, GraduationCap,
} from 'lucide-react';
import type { BusinessProfile } from '../business/profiles';
import type { Business, Role } from '../session/types';
import { PRIMEVIEW_APP } from './config';

export type Group = 'sell' | 'money' | 'stock' | 'admin';
export const GROUP_LABEL: Record<Group, string> = { sell: 'البيع', money: 'المحاسبة', stock: 'المخزون والأصناف', admin: 'الإدارة' };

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
  path?: string;
  classic?: string;
}

const ALL: Role[] = ['owner', 'manager', 'cashier', 'kitchen'];
const STAFF: Role[] = ['owner', 'manager', 'cashier'];
const BOSS: Role[] = ['owner', 'manager'];

export const TOOLS: Tool[] = [
  { id: 'dashboard', group: 'sell', icon: LayoutDashboard, label: () => 'نظرة عامة', module: 'accounting', roles: BOSS, path: '/' },
  { id: 'orders', group: 'sell', icon: ReceiptText, label: (p) => `${p.sales} والبيع`, module: 'orders', roles: STAFF, classic: 'orders.html' },
  { id: 'kitchen', group: 'sell', icon: ChefHat, label: () => 'شاشة المطبخ', module: 'kitchen', roles: ALL, dineIn: true, classic: 'kitchen.html' },
  { id: 'preorders', group: 'sell', icon: CalendarClock, label: () => 'الطلبات المسبقة والتوصيل', module: 'preorders', roles: STAFF, path: '/preorders' },
  { id: 'loyalty', group: 'sell', icon: Ticket, label: () => 'بطاقة الولاء', module: 'loyalty', roles: STAFF, classic: 'loyalty.html' },
  { id: 'promo', group: 'sell', icon: BadgePercent, label: () => 'العروض والفعاليات', module: 'menu', roles: STAFF, classic: 'promo.html' },

  { id: 'cash', group: 'money', icon: Wallet, label: () => 'الصندوق والورديات', module: 'accounting', roles: STAFF, path: '/cash' },
  { id: 'reports', group: 'money', icon: ChartColumn, label: () => 'التقارير', module: 'accounting', roles: BOSS, path: '/reports' },
  { id: 'items', group: 'money', icon: Trophy, label: () => 'تقرير الأصناف', module: 'accounting', roles: BOSS, path: '/items' },
  { id: 'payroll', group: 'money', icon: BriefcaseBusiness, label: () => 'الرواتب', module: 'accounting', roles: STAFF, path: '/payroll' },
  { id: 'school', group: 'money', icon: GraduationCap, label: () => 'الطلاب والأقساط', module: 'school', roles: STAFF, path: '/school' },
  { id: 'credit', group: 'money', icon: HandCoins, label: () => 'العملاء والديون', module: 'credit', roles: STAFF, path: '/credit' },
  { id: 'fx', group: 'money', icon: DollarSign, label: () => 'سعر الدولار', module: 'menu', roles: ['owner'], path: '/fx' },

  { id: 'catalog', group: 'stock', icon: BookOpen, label: (p) => `إدارة ${p.catalog}`, module: 'menu', roles: ALL, classic: 'menu.html' },
  { id: 'suppliers', group: 'stock', icon: Truck, label: () => 'الموردون والمشتريات', module: 'suppliers', roles: BOSS, path: '/suppliers' },
  { id: 'inventory', group: 'stock', icon: Package, label: () => 'المخزون والجرد', module: 'inventory', roles: ALL, classic: 'inventory.html' },

  { id: 'approvals', group: 'admin', icon: BellRing, label: () => 'الموافقات', module: null, roles: STAFF, classic: 'approvals.html' },
  { id: 'audit', group: 'admin', icon: ScanEye, label: () => 'سجل التتبع', module: null, roles: BOSS, classic: 'audit.html' },
  { id: 'staff', group: 'admin', icon: Users, label: () => 'الموظفون', module: null, roles: ['owner'], classic: 'staff.html' },
  { id: 'branches', group: 'admin', icon: Store, label: () => 'الفروع', module: 'branch', roles: ['owner'], classic: 'branches.html' },
  { id: 'printer', group: 'admin', icon: Printer, label: () => 'إعدادات الطباعة', module: 'orders', roles: ALL, classic: 'printer.html' },
  { id: 'printlog', group: 'admin', icon: History, label: () => 'سجل الطباعة', module: 'orders', roles: STAFF, classic: 'print-log.html' },
  { id: 'wifi', group: 'admin', icon: Wifi, label: () => 'شبكة الواي فاي', module: 'orders', roles: STAFF, dineIn: true, classic: 'wifi.html' },
  { id: 'nfc', group: 'admin', icon: Nfc, label: () => 'ملصقات NFC', module: 'nfc', roles: BOSS, dineIn: true, classic: 'nfc.html' },
  { id: 'backup', group: 'admin', icon: DatabaseBackup, label: () => 'النسخة الاحتياطية', module: null, roles: ['owner'], classic: 'backup.html' },
];

/** الأدوات المفتوحة لهذا الحساب ولدوره ولنوع نشاطه */
export const toolsFor = (b: Business, p: BusinessProfile) =>
  TOOLS.filter((t) => (!t.module || b.modules?.[t.module]) && t.roles.includes(b.role) && (!t.dineIn || p.dineIn));

export const classicUrl = (t: Tool) => `${PRIMEVIEW_APP}${t.classic}`;
