import type { CollectionStatus } from '../constants/collectionStatus';
import type { ActiveStatus } from '../constants/status';
import type { ProductSupplierRef } from './suppliers';

export type ProductCategory =
  | 'Ethnic Wear'
  | 'Modest Wear'
  | 'Party Wear'
  | 'Curated Sets'
  | 'Anarkalis'
  | 'Kurta Sets'
  | 'Dresses'
  | 'Western Wear'
  | 'Co-ord Sets'
  | 'Bridal Edit'
  | 'Occasion Wear'
  | 'Tops'
  | 'Bottoms'
  | 'Accessories';

export interface Category {
  id: string;
  name: string;
  slug: string;
  description?: string;
  /** Backend accepts only ACTIVE / INACTIVE; admin service normalises loaded values */
  status: ActiveStatus;
  image?: { url: string } | string; // backend sends object {url}, keep string fallback for local presets
  order?: number;
}

/** Backend-schema collection type used exclusively in the Admin portal */
export interface AdminCollection {
  id: string;
  name: string;
  slug?: string;
  /** Normalised by service/collection.ts — always ACTIVE or INACTIVE */
  status: CollectionStatus;
  createdAt?: string;
  updatedAt?: string;
  [key: string]: any;
}

/** Backend-schema product variant type used exclusively in the Admin portal */
export interface AdminProductVariant {
  id: string;
  productId: string;
  sku: string;
  barcode?: { value: string; type: string } | null;
  attributes: { color?: string; size?: string;[key: string]: any };
  pricing: { mrp: number; sellingPrice: number; costPrice?: number | null; currency: string };
  status: 'ACTIVE' | 'INACTIVE' | string;
  images?: { url: string; isPrimary?: boolean; alt?: string }[];
  createdAt?: string;
  updatedAt?: string;
  [key: string]: any;
}

/** Backend-schema product type used exclusively in the Admin portal */
export interface AdminProduct {
  id: string;
  name: string;
  sku: string;
  description?: string;
  shortDescription?: string;
  categoryId?: string;
  fabricDetails?: string;
  stitchingType?: StitchingType;
  additionalDetails?: ProductAdditionalDetail[];
  productNote?: string;
  careIcons?: CareIcon[];
  careInstructions?: string;
  returnsNote?: string;
  pricing: {
    mrp: number;
    sellingPrice: number;
    costPrice?: number | null;
    currency: string;
  };
  status: 'ACTIVE' | 'DRAFT' | 'ARCHIVED';
  images?: { url: string; isPrimary?: boolean }[];
  /** Admin responses only: populated supplier summary; missing when the product has no supplier */
  supplierId?: ProductSupplierRef | null;
  createdAt?: string;
  updatedAt?: string;
  [key: string]: any;
}

export type OccasionType = 'Bridal' | 'Festive' | 'Party Wear' | 'Modest Wear' | 'Ethnic' | 'Contemporary' | 'Reception';

export interface ProductColor {
  name: string;
  hex: string;
  image?: string;
}

export interface ProductVariant {
  id: string;
  sku: string;
  barcode: string;
  barcodeType?: 'EAN-13' | 'CODE128' | 'QR';
  color: ProductColor;
  size: string;
  price: number;
  mrp: number;
  costPrice?: number;
  /** Stock fields are undefined when the API didn't send them (the storefront endpoints don't) — unknown, not 0 */
  stockOnHand?: number;
  stockReserved?: number;
  stockAvailable?: number;
  lowStockThreshold?: number;
  images?: { url: string; isPrimary?: boolean; alt?: string }[];
}

export interface ProductSEO {
  metaTitle: string;
  metaDescription: string;
  keywords: string[];
  canonicalUrl?: string;
  robots?: string;
  ogTitle?: string;
  ogDescription?: string;
  ogImage?: string;
  twitterTitle?: string;
  twitterDescription?: string;
  structuredData?: string;
}

export type StitchingType = 'STITCHED' | 'SEMI_STITCHED' | 'UNSTITCHED';

export type CareIcon =
  | 'HAND_WASH'
  | 'MACHINE_WASH'
  | 'DRY_CLEAN'
  | 'IRON_LOW_HEAT'
  | 'DO_NOT_BLEACH'
  | 'DRY_IN_SHADE'
  | 'DO_NOT_TUMBLE_DRY'
  | 'WASH_COLD'
  | 'GENTLE_WASH'
  | 'WASH_SEPARATELY'
  | 'WASH_INSIDE_OUT'
  | 'DO_NOT_WRING'
  | 'DRY_FLAT'
  | 'DO_NOT_IRON'
  | 'IRON_MEDIUM_HEAT'
  | 'IRON_REVERSE_SIDE'
  | 'DO_NOT_DRY_CLEAN';

export interface ProductAdditionalDetail {
  label: string;
  value: string;
}

export interface Product {
  id: string;
  slug: string;
  name: string;
  price: number;
  originalPrice?: number;
  costPrice?: number;
  category: ProductCategory | string;
  categoryId?: string;
  subcategory?: string;
  occasion: OccasionType | string;
  gender?: 'Women' | 'Unisex' | 'Girls';
  material?: string;
  fit?: string;
  fabric?: string;
  pattern?: string;
  rating: number;
  reviewsCount: number;
  isBestSeller?: boolean;
  isNewArrival?: boolean;
  isFeatured?: boolean;
  /** Indicates variants have differing prices, so price should display with "From " */
  hasPriceRange?: boolean;
  colors: ProductColor[];
  sizes: string[];
  variants?: ProductVariant[];
  /** Backend flag: the product is sold per variant (size / colour), so the cart needs a variantId */
  hasVariants?: boolean;
  inStock: boolean;
  stockCount?: number;
  images: {
    primary: string;
    secondary: string;
    thumbnail?: string;
    gallery?: string[];
  };
  description: string;
  shortDescription?: string;
  fabricDetails?: string;
  stitchingType?: StitchingType;
  additionalDetails?: ProductAdditionalDetail[];
  productNote?: string;
  careIcons?: CareIcon[];
  careInstructions?: string;
  returnsNote?: string;
  stylingTips: string;
  sku: string;
  barcode?: string;
  status?: 'Active' | 'Draft' | 'Archived';
  createdAt?: string;
  updatedAt?: string;
  seo?: ProductSEO;
}

export interface OccasionItem {
  id: string;
  title: string;
  subtitle: string;
  slug: string;
  image: string;
}

export interface CollectionItem {
  id: string;
  title: string;
  slug: string;
  tagline: string;
  description: string;
  image: string;
  banner?: string;
  itemCount: number;
  products?: string[];
  rules?: {
    type: 'manual' | 'automated';
    condition?: string;
  };
  seo?: ProductSEO;
  status?: 'Active' | 'Draft' | 'Archived';
}

export interface CartItem {
  /** Server cart line id (used for PATCH / DELETE /cart/items/{itemId}) */
  id?: string;
  variantId?: string;
  /** Price the server charges per unit; falls back to product.price */
  unitPrice?: number;
  product: Product;
  selectedSize: string;
  selectedColor: ProductColor;
  quantity: number;
}

export interface FilterState {
  category: string;
  occasion: string;
  colors: string[];
  sizes: string[];
  priceRange: [number, number];
  inStockOnly: boolean;
  sortBy: 'featured' | 'newest' | 'price-asc' | 'price-desc' | 'rating';
}

export interface LookbookItem {
  id: string;
  title: string;
  subtitle: string;
  image: string;
  category: string;
  hotspots: {
    x: number;
    y: number;
    product: Product;
  }[];
}

// Customer & Auth
export interface CustomerProfile {
  id: string;
  name: string;
  email: string;
  phone: string;
  avatar?: string;
  isCircleMember: boolean;
  circleTier?: 'Gold' | 'Platinum' | 'Privilege';
  addresses: SavedAddress[];
  sizePreferences?: {
    bust?: string;
    waist?: string;
    hip?: string;
    preferredSize?: string;
    height?: string;
  };
  totalSpent?: number;
  ordersCount?: number;
  currency?: string;
  createdDate?: string;
  lastOrderDate?: string;
}

export interface SavedAddress {
  id: string;
  label: string; // was type
  fullName: string; // was name
  phone: {
    countryCode: string;
    number: string;
  };
  addressLine1: string;
  addressLine2?: string;
  landmark?: string;
  city: string;
  state: string;
  postalCode: string; // was pincode
  country: string;
  isDefaultShipping: boolean;
  isDefaultBilling: boolean;
}

// Order & Shipment Management
export type OrderStatus =
  | 'Pending'
  | 'Confirmed'
  | 'Processing'
  | 'Packed'
  | 'Shipped'
  | 'Out for Delivery'
  | 'Delivered'
  | 'Cancelled'
  | 'Returned'
  | 'Refunded';

export type PaymentStatus = 'Pending' | 'Authorized' | 'Captured' | 'Paid' | 'Failed' | 'Refunded';

export interface OrderItem {
  product: Product;
  variantId?: string;
  /** False when the order didn't include an image (a placeholder is shown until the catalog fills it in) */
  hasImage?: boolean;
  selectedSize: string;
  selectedColor: ProductColor;
  quantity: number;
  unitPrice: number;
  /** Backend `finalPrice` for this line (after discounts), when the order API sends it */
  finalPrice?: number;
  mrp: number;
  sku: string;
}

export interface TrackingMilestone {
  status: string;
  location: string;
  timestamp: string;
  description: string;
  completed: boolean;
  current?: boolean;
}

export interface OrderTrackingInfo {
  awb: string;
  trackingNumber?: string;
  courier: string;
  shippingCarrier?: string;
  deliveryPartnerCode?: string;
  courierService: string;
  estimatedDelivery: string;
  currentStatus: string;
  trackingUrl?: string;
  milestones: TrackingMilestone[];
}

export interface Order {
  id: string;
  orderNumber: string;
  date: string;
  /** ISO timestamp from the backend */
  placedAt?: string;
  /** Backend status value (e.g. OUT_FOR_DELIVERY), used when sending status updates */
  rawStatus?: string;
  shippingCarrier?: string;
  deliveryPartnerCode?: string;
  trackingNumber?: string;
  trackingUrl?: string;
  customer: {
    id: string;
    name: string;
    email: string;
    phone: string;
  };
  shippingAddress: SavedAddress;
  billingAddress?: SavedAddress;
  items: OrderItem[];
  subtotal: number;
  shippingFee: number;
  discount: number;
  /** Discount split by source (coupon / promotion / product), when the backend sends the parts; sums to `discount` */
  discountLines?: { kind: 'coupon' | 'promotion' | 'product'; amount: number }[];
  couponCode?: string;
  tax: number;
  total: number;
  currency: string;
  invoiceNumber?: string;
  invoiceIssuedAt?: string;
  paymentMethod: 'UPI' | 'Card' | 'COD' | 'NetBanking';
  paymentStatus: PaymentStatus;
  transactionId?: string;
  /** Gateway payment id from the order API (e.g. Razorpay "pay_..."), shown to the customer as Payment ID */
  paymentTransactionId?: string;
  /** ISO timestamp the order was delivered, when the backend sends it directly */
  deliveredAt?: string;
  orderStatus: OrderStatus;
  cancelReason?: CancelReason | string;
  cancelNote?: string;
  paymentId?: string;
  tracking?: OrderTrackingInfo;
  notes?: string;
  history?: OrderHistoryEntry[];
  activityHistory?: {
    timestamp: string;
    user: string;
    action: string;
    note?: string;
  }[];
}

export type CancelReason =
  | 'CUSTOMER_REQUESTED'
  | 'OUT_OF_STOCK'
  | 'PAYMENT_FAILED'
  | 'FRAUD_DETECTED'
  | 'OTHER';

export interface OrderHistoryEntry {
  status: string;
  note?: string;
  reason?: string;
  changedAt?: string;
  changedBy?: string | { id?: string; name?: string; email?: string };
  actorType?: string;
  /** Present on SHIPPED entries; aliases `courier`/`awbNumber` may arrive instead */
  shippingCarrier?: string;
  trackingNumber?: string;
  [key: string]: any;
}

export interface PaymentRefund {
  razorpayRefundId: string;
  amount: number; // in paise
  status: 'PROCESSED' | 'FAILED';
  reason: string;
  processedAt: string;
}

// Admin Payments Ledger (Razorpay)
export type PaymentLedgerStatus = 'PAID' | 'PENDING' | 'FAILED' | 'REFUNDED';
export type PaymentLedgerMethod = 'UPI' | 'CARD' | 'COD' | 'NETBANKING';

export interface PaymentListItem {
  paymentId: string;
  orderId: string;
  orderNumber: string;
  customerName: string;
  customerEmail: string;
  method: PaymentLedgerMethod | null;
  amount: number;
  gatewayReference: string | null;
  status: PaymentLedgerStatus;
  createdAt: string;
}

export interface PaymentDetail extends PaymentListItem {
  currency: string;
  razorpayOrderId: string;
  failureCode?: string;
  failureReason?: string;
  failureDescription?: string;
  updatedAt: string;
  refund?: PaymentRefund | null;
  orderStatus?: string;
  orderPaymentStatus?: string;
  orderPaymentMethod?: string;
}

// Returns & Exchanges
export type ReturnReason =
  | 'Size issue'
  | 'Color difference'
  | 'Damaged product'
  | 'Wrong product'
  | 'Fit & drape preference'
  | 'Other';

export type ReturnStatus =
  | 'Request Submitted'
  | 'Under Review'
  | 'Approved'
  | 'Pickup Scheduled'
  | 'Picked Up'
  | 'Inspected & Accepted'
  | 'Exchange Shipped'
  | 'Refund Processed'
  | 'Rejected';

export interface ReturnRequest {
  id: string;
  orderId: string;
  orderNumber: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  items: {
    productName: string;
    size: string;
    color: string;
    sku: string;
    price: number;
    image: string;
    quantity: number;
  }[];
  reason: ReturnReason;
  reasonDetail?: string;
  images?: string[];
  preference: 'Exchange for different size' | 'Store Credit' | 'Refund to source';
  exchangeSize?: string;
  pickupAddress: SavedAddress;
  status: ReturnStatus;
  requestedDate: string;
  scheduledPickupDate?: string;
  adminNotes?: string;
}

// Marketing & Coupons
export interface Coupon {
  id: string;
  code: string;
  description: string;
  discountType: 'Percentage' | 'Fixed';
  discountValue: number;
  /** From the API's minimumOrderValue; 0 = no minimum */
  minOrderValue: number;
  maxDiscount?: number;
  usageLimit?: number;
  usageCount: number;
  perCustomerLimit?: number;
  startDate: string;
  endDate: string;
  applicableCategories?: string[];
  applicableProducts?: string[];
  status: 'Active' | 'Draft' | 'Expired' | 'Paused';
  isExclusive?: boolean;
}

export interface Promotion {
  id: string;
  title: string;
  type: 'Tiered Discount' | 'Buy X Get Y' | 'Free Shipping Gift' | 'Flash Sale';
  conditions: string;
  discount: string;
  startDate: string;
  endDate: string;
  status: 'Active' | 'Scheduled' | 'Paused' | 'Draft';
  eligibleCategories: string[];
}

export interface Banner {
  id: string;
  title: string;
  headline: string;
  subtitle?: string;
  description: string;
  badge?: string;
  eyebrow?: string;
  offerPill?: string;
  ctaText: string;
  targetUrl: string;
  secondaryCtaText?: string;
  secondaryTargetUrl?: string;
  desktopImage: string;
  mobileImage?: string;
  startDate?: string;
  endDate?: string;
  status: 'Active' | 'Scheduled' | 'Draft';
  position?: 'Hero' | 'Editorial' | 'Secondary' | 'Announcement' | string;
  placement?: 'HOME_HERO' | 'HOME_PROMOTION' | 'CATEGORY' | 'COLLECTION' | string;
  image?: { url: string; alt?: string };
  images?: {
    desktop?: { url: string; alt?: string; width?: number; height?: number };
    mobile?: { url: string; alt?: string; width?: number; height?: number };
  };
  sortOrder?: number;
  startsAt?: string;
  endsAt?: string;
  displayOrder?: number;
}

export interface AbandonedCart {
  id: string;
  customerName: string;
  email: string;
  phone: string;
  cartValue: number;
  items: {
    name: string;
    size: string;
    color: string;
    price: number;
    image: string;
  }[];
  lastActivity: string;
  reminder1Sent: boolean;
  reminder1Date?: string;
  reminder2Sent: boolean;
  reminder2Date?: string;
  recovered: boolean;
  recoveryChannel?: 'WhatsApp' | 'Email';
}

// Customer Notifications
export interface CustomerNotification {
  id: string;
  title: string;
  message: string;
  category: 'Orders' | 'Shipping' | 'Offers' | 'Account';
  timestamp: string;
  isRead: boolean;
  actionUrl?: string;
  actionLabel?: string;
}

// AI Shopping Assistant
export interface AIMessage {
  id: string;
  sender: 'user' | 'assistant';
  text: string;
  timestamp: string;
  suggestedProducts?: Product[];
  actionType?: 'product_search' | 'size_guide' | 'order_status' | 'faq' | 'stylist_connect';
  orderSummary?: {
    orderNumber: string;
    status: string;
    estimatedDelivery: string;
    courier: string;
  };
}

export interface AIKnowledgeArticle {
  id: string;
  title: string;
  category: 'FAQ' | 'Shipping Policy' | 'Return Policy' | 'Product Sizing' | 'Care & Craft';
  content: string;
  status: 'Active' | 'Draft';
  lastUpdated: string;
}

// Admin Roles, Permissions & Audit
export type AdminRole = 'SUPER_ADMIN' | 'ADMIN' | 'CATALOG_MANAGER' | 'ORDER_MANAGER';

export interface AdminPermissionMatrix {
  dashboard: { view: boolean; export: boolean };
  products: { view: boolean; create: boolean; edit: boolean; delete: boolean; publish: boolean; export: boolean };
  inventory: { view: boolean; edit: boolean; export: boolean };
  orders: { view: boolean; edit: boolean; cancel: boolean; refund: boolean; export: boolean };
  customers: { view: boolean; edit: boolean; export: boolean };
  marketing: { view: boolean; create: boolean; edit: boolean; delete: boolean; publish: boolean };
  cms: { view: boolean; create: boolean; edit: boolean; delete: boolean; publish: boolean };
  seo: { view: boolean; edit: boolean };
  analytics: { view: boolean; export: boolean };
  ai: { view: boolean; edit: boolean };
  notifications: { view: boolean; create: boolean; send: boolean };
  settings: { view: boolean; edit: boolean };
  auditLogs: { view: boolean; export: boolean };
  adminManagement: { view: boolean; create: boolean; edit: boolean; delete: boolean };
  suppliers: { view: boolean; create: boolean; edit: boolean; delete: boolean; publish: boolean };
}

export interface AdminUser {
  id: string;
  name: string;
  email: string;
  role: AdminRole;
  status: 'Active' | 'Suspended';
  lastLogin: string;
  createdDate: string;
  avatar?: string;
}

export interface AuditLogItem {
  id: string;
  userName: string;
  userRole: AdminRole;
  action: 'Created' | 'Updated' | 'Deleted' | 'Published' | 'Archived' | 'Refunded' | 'Changed Permission' | 'Logged In' | 'Exported Data';
  module: string;
  resource: string;
  ipAddress: string;
  timestamp: string;
  details?: string;
}

// Inventory Transactions & Reservations
export interface StockTransaction {
  id: string;
  date: string;
  productName: string;
  sku: string;
  operation: 'Add' | 'Remove' | 'Set' | 'Sale' | 'Return Restock';
  quantity: number;
  previousStock: number;
  newStock: number;
  reason: string;
  user: string;
  reference: string;
}

export interface StockReservation {
  id: string;
  productName: string;
  variant: string;
  sku: string;
  orderNumber: string;
  customerName: string;
  quantity: number;
  created: string;
  expires: string;
  status: 'Active' | 'Released' | 'Converted' | 'Expired';
}

// CMS & FAQ
export interface FAQItem {
  id: string;
  question: string;
  answer: string;
  category: 'Orders' | 'Payments' | 'Shipping' | 'Returns' | 'Products' | 'Sizing' | 'Account';
  order: number;
  status: 'Active' | 'Draft';
  updatedAt: string;
}
