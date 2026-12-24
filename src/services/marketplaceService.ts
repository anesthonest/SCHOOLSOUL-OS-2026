import { logAuditEvent } from './api';
import { processRealPayment, PaymentInitiationRequest } from './paymentAdapterService';
import {
  MarketCacheScope,
  MarketCacheSector,
  readMarketCache,
  writeMarketCache,
  resolveMarketCacheScope,
} from './marketplaceCache';
import type { MarketplaceItem, MarketplaceOrder, User, Student } from '../types';

export type ScopedMarketplaceItem = MarketplaceItem & {
  sector?: MarketCacheSector;
};

export interface VerifiedProjectOrder extends MarketplaceOrder {
  orderNumber: string;
  itemId: string;
  itemTitle: string;
  itemCategory: string;
  unitPrice: number;
  paymentReference: string;
  paymentMethod: string;
  paymentStatus: 'PAID_VERIFIED' | 'PENDING_BURSAR_VERIFICATION' | 'FAILED';
  schoolCommissionAmount: number;
  studentEarnedAmount: number;
  createdAt: string;
  qrCollectionToken: string;
  schoolId?: string;
  sector?: MarketCacheSector;
}

export const DEFAULT_MARKETPLACE_ITEMS: MarketplaceItem[] = [
  {
    id: 'mkt-prod-1',
    title: 'School Apiary Pure Organic Honey (500g Jar)',
    category: 'Agricultural Produce',
    price: 25000,
    currency: 'UGX',
    inventoryCount: 18,
    studentCreator: 'Senior 3 Agri Club',
    grade: 'Senior 3 Science & Agriculture',
    description: '100% natural, raw wildflower honey harvested sustainably from the school biology bee farm apiary.',
    status: 'Active',
    qrCode: 'SCH-MKT-QR-HONEY-500',
    orders: [],
  },
  {
    id: 'mkt-prod-2',
    title: 'Handcrafted African Sisal Basket & Table Mat Set',
    category: 'Art & Crafts',
    price: 35000,
    currency: 'UGX',
    inventoryCount: 7,
    studentCreator: 'Amina K. (Art Club Leader)',
    grade: 'Form 4 Arts & Design',
    description: 'Eco-friendly traditional woven sisal crafts made with botanical dyes from indigenous avocado and marigold extracts.',
    status: 'Active',
    qrCode: 'SCH-MKT-QR-SISAL-002',
    orders: [],
  },
  {
    id: 'mkt-prod-3',
    title: 'Solar-Powered Classroom Study Lamp Prototype',
    category: 'Innovation Product',
    price: 50000,
    currency: 'UGX',
    inventoryCount: 4,
    studentCreator: 'Robotics & STEM Team',
    grade: 'Senior 4 Physics Stream',
    description: 'Rechargeable LED desk lamp assembled with recycled lithium-ion cells and 5W solar micro-panel.',
    status: 'Active',
    qrCode: 'SCH-MKT-QR-SOLAR-003',
    orders: [],
  },
];

function cloneDefaultItemsForScope(scope: MarketCacheScope): ScopedMarketplaceItem[] {
  return DEFAULT_MARKETPLACE_ITEMS.map((item) => ({
    ...item,
    schoolId: scope.schoolId,
    sector: scope.sector,
    orders: Array.isArray(item.orders) ? item.orders.map((o) => ({ ...o })) : [],
  }));
}

function getEffectiveScope(
  scope?: Partial<MarketCacheScope> | null,
  fallbackUser?: {
    id?: string | null;
    schoolId?: string | null;
    sector?: string | null;
    educationSector?: string | null;
  } | null
): MarketCacheScope {
  return resolveMarketCacheScope({
    schoolId: scope?.schoolId,
    sector: scope?.sector,
    userId: scope?.userId,
    user: fallbackUser,
  });
}

function anonymizeStudentName(student: Student): string {
  const first = String(student.firstName || '').trim() || 'Student';
  const lastInitial = String(student.lastName || '').trim().charAt(0);
  return lastInitial ? `${first} ${lastInitial}.` : first;
}

/**
 * Get all marketplace items strictly scoped to institution & sector.
 * Returns fresh cloned seed items when no scoped cache exists (never mutating globals).
 */
export function getMarketplaceItems(
  scope?: Partial<MarketCacheScope> | null,
  options?: { storage?: Storage | null; includeSeedDefaults?: boolean }
): ScopedMarketplaceItem[] {
  const resolved = getEffectiveScope(scope);
  const cached = readMarketCache<ScopedMarketplaceItem[]>('items', resolved, { storage: options?.storage });
  if (Array.isArray(cached)) {
    return cached.filter(
      (item) =>
        (!item.schoolId || item.schoolId === resolved.schoolId) &&
        (!item.sector || item.sector === resolved.sector)
    );
  }
  if (options?.includeSeedDefaults === false) {
    return [];
  }
  return cloneDefaultItemsForScope(resolved);
}

/**
 * Get all verified marketplace orders strictly scoped to institution & sector.
 */
export function getMarketplaceOrders(
  scope?: Partial<MarketCacheScope> | null,
  options?: { storage?: Storage | null }
): VerifiedProjectOrder[] {
  const resolved = getEffectiveScope(scope);
  const cached = readMarketCache<VerifiedProjectOrder[]>('orders', resolved, { storage: options?.storage });
  if (!Array.isArray(cached)) return [];
  return cached.filter(
    (order) =>
      (!order.schoolId || order.schoolId === resolved.schoolId) &&
      (!order.sector || order.sector === resolved.sector)
  );
}

/**
 * Student creates/proposes a new project or product (scoped to institution & sector)
 */
export async function submitStudentProjectForApproval(
  student: Student,
  projectData: {
    title: string;
    category: MarketplaceItem['category'];
    price: number;
    inventoryCount: number;
    description: string;
  },
  scope?: Partial<MarketCacheScope> | null,
  options?: { storage?: Storage | null }
): Promise<MarketplaceItem> {
  const resolved = getEffectiveScope(scope, {
    schoolId: (student as any).schoolId,
    sector: (student as any).sector,
  });
  const items = getMarketplaceItems(resolved, { storage: options?.storage });
  const id = 'mkt-item-' + Date.now();
  const qrCode = `SCH-MKT-${Math.random().toString(36).substring(2, 8).toUpperCase()}`;

  // Safeguarding: Display only safe student identifier for minors
  const safeCreatorName =
    resolved.sector === 'HIGHER_EDUCATION'
      ? `${student.firstName} ${student.lastName}`.trim()
      : anonymizeStudentName(student);

  const nowIso = new Date().toISOString();
  const newItem: ScopedMarketplaceItem = {
    id,
    schoolId: resolved.schoolId,
    sector: resolved.sector,
    title: projectData.title,
    category: projectData.category,
    price: projectData.price,
    currency: 'UGX',
    inventoryCount: projectData.inventoryCount,
    studentCreator: safeCreatorName,
    grade: `${student.classGrade} ${student.stream}`,
    description: projectData.description,
    status: 'Pending Moderation',
    isPublished: false,
    qrCode,
    orders: [],
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  const nextItems = [newItem, ...items];
  writeMarketCache('items', resolved, nextItems, { storage: options?.storage, timestamp: nowIso, force: true });

  return newItem;
}

/**
 * Teacher or Headteacher Moderates and Approves/Rejects a Project
 */
export async function moderateMarketplaceItem(
  itemId: string,
  decision: 'Approve' | 'Reject' | 'Unlist',
  reviewer: User,
  scope?: Partial<MarketCacheScope> | null,
  options?: { storage?: Storage | null }
): Promise<{ success: boolean; message: string }> {
  const resolved = getEffectiveScope(scope, reviewer);
  const items = getMarketplaceItems(resolved, { storage: options?.storage });
  const idx = items.findIndex((i) => i.id === itemId);
  if (idx === -1) return { success: false, message: 'Item not found in this institution and sector' };

  const nowIso = new Date().toISOString();
  const updated: ScopedMarketplaceItem = {
    ...items[idx],
    schoolId: resolved.schoolId,
    sector: resolved.sector,
    status: decision === 'Approve' ? 'Active' : 'Unlisted',
    isPublished: decision === 'Approve',
    updatedAt: nowIso,
  };
  const nextItems = [...items];
  nextItems[idx] = updated;

  writeMarketCache('items', resolved, nextItems, { storage: options?.storage, timestamp: nowIso, force: true });

  await logAuditEvent(
    reviewer.id,
    reviewer.username,
    reviewer.role,
    'SETTINGS_UPDATE',
    `Student Marketplace Moderation (${resolved.schoolId}/${resolved.sector}): "${updated.title}" marked as [${updated.status}] by ${reviewer.fullName}`
  );

  return { success: true, message: `Product moderation complete: ${decision}d.` };
}

/**
 * Place a real marketplace order scoped strictly to institution & sector
 */
export async function placeMarketplaceOrderWithPayment(
  itemId: string,
  buyer: { name: string; phone: string; email?: string },
  quantity: number,
  paymentMethod: PaymentInitiationRequest['provider'],
  currentUser?: User | null,
  scope?: Partial<MarketCacheScope> | null,
  options?: { storage?: Storage | null }
): Promise<{ success: boolean; order?: VerifiedProjectOrder; message: string }> {
  const resolved = getEffectiveScope(scope, currentUser);
  const items = getMarketplaceItems(resolved, { storage: options?.storage });
  const idx = items.findIndex((i) => i.id === itemId);

  if (idx === -1) {
    return { success: false, message: 'Product not found in this institution and sector' };
  }

  const item = items[idx];
  if (item.inventoryCount < quantity) {
    return { success: false, message: `Insufficient inventory: only ${item.inventoryCount} units available.` };
  }

  const totalPrice = item.price * quantity;
  const year = new Date().getFullYear();
  const orderNumber = `ORD-SCH-${year}-${Math.floor(1000 + Math.random() * 9000)}`;

  // 1. Process payment via authoritative payment adapter
  const payResult = await processRealPayment(
    {
      orderOrFeeId: orderNumber,
      studentId: item.studentCreator,
      payerName: buyer.name,
      payerPhone: buyer.phone,
      payerEmail: buyer.email,
      amount: totalPrice,
      currency: item.currency || 'UGX',
      provider: paymentMethod,
      description: `Purchase: ${quantity}x ${item.title}`,
      itemType: 'StudentProjectOrder',
    },
    currentUser
  );

  if (payResult.status === 'FAILED') {
    return {
      success: false,
      message: `Order could not be completed: ${payResult.message}`,
    };
  }

  // 2. Decrement inventory on a cloned record (never mutating shared seed defaults)
  const nowIso = new Date().toISOString();
  const remaining = item.inventoryCount - quantity;
  const updatedItem: ScopedMarketplaceItem = {
    ...item,
    schoolId: resolved.schoolId,
    sector: resolved.sector,
    inventoryCount: remaining,
    status: remaining === 0 ? 'Sold Out' : item.status,
    updatedAt: nowIso,
  };
  const nextItems = [...items];
  nextItems[idx] = updatedItem;

  // School commission calculation (10% school development, 90% student enterprise club fund)
  const schoolCommission = Math.round(totalPrice * 0.1);
  const studentBenefit = totalPrice - schoolCommission;
  const qrCollectionToken = `QR-PICKUP-${orderNumber}-${Math.random().toString(36).substring(2, 6).toUpperCase()}`;

  const verifiedOrder: VerifiedProjectOrder = {
    id: 'ord-' + Date.now(),
    orderNumber,
    itemId: item.id,
    itemTitle: item.title,
    itemCategory: item.category,
    unitPrice: item.price,
    buyerName: buyer.name,
    buyerPhone: buyer.phone,
    quantity,
    totalPrice,
    paymentReference: payResult.referenceNumber,
    paymentMethod,
    paymentStatus: payResult.status === 'SUCCESS_VERIFIED' ? 'PAID_VERIFIED' : 'PENDING_BURSAR_VERIFICATION',
    schoolCommissionAmount: schoolCommission,
    studentEarnedAmount: studentBenefit,
    status: payResult.status === 'SUCCESS_VERIFIED' ? 'Approved & Scheduled' : 'Pending School Approval',
    collectionDate: new Date(Date.now() + 86400000 * 2).toISOString().split('T')[0],
    createdAt: nowIso,
    qrCollectionToken,
    schoolId: resolved.schoolId,
    sector: resolved.sector,
  };

  const orders = getMarketplaceOrders(resolved, { storage: options?.storage });
  const nextOrders = [verifiedOrder, ...orders];
  writeMarketCache('orders', resolved, nextOrders, { storage: options?.storage, timestamp: nowIso, force: true });
  writeMarketCache('items', resolved, nextItems, { storage: options?.storage, timestamp: nowIso, force: true });

  return {
    success: true,
    order: verifiedOrder,
    message: `Order #${orderNumber} placed successfully! ${payResult.message}`,
  };
}
