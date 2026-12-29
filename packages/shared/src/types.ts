// The records. Every table and column has the same name as in the database (schema `fruit`, MASTERPROMPT section 6),
// so a row on the phone is the row that is synced. Money: whole shillings. Stock: whole pieces or grams.
export type ID = string;
export type Lang = 'en' | 'sw';
export type Role = 'owner' | 'seller' | 'delivery';
export type PayMethod = 'cash' | 'mpesa' | 'credit';
export type BrandKey = 'fungu' | 'matunda-bora' | 'tamu-tamu' | 'shambani' | 'fruitphil' | 'custom';
export type Plan = 'msingi' | 'biashara' | 'sauti';
export type PlanState = 'active' | 'reminded' | 'assistant_paused' | 'read_only' | 'ended';

export interface Settings {
  cash_tolerance_kes: number;
  shrink_tolerance_pct: number;
  markdown_step_pct: number;
  plan_buffer_pct: number;
  target_margin_pct: number;
  /** Warn when one supplier is owed more than this (0 = no warning). */
  supplier_limit_kes: number;
  brief_times: { dawn: string; midday: string; evening: string };
  /** Delivery fee per zone, in shillings. */
  zone_fees: Record<string, number>;
  voice: boolean;
  sound: boolean;
  food_prompts: boolean;
  auto_receipts: boolean;
  /** After how many visits a customer earns the gift. Missing in books made before 29 Dec 2026: read them with `rewardRule`. */
  rewards?: { on: boolean; every: number; gift: string };
  /** The calendar's alarm sound. */
  alarm_sound?: SoundId;
}
export type SoundId = 'soko_bell' | 'mango_marimba' | 'basket_drum';
export interface Business {
  id: ID; slug: string; brand_key: BrandKey; name: string; owner_name: string; phone: string;
  location_text: string; market_name: string; stall_no: string; lat: number | null; lng: number | null;
  mpesa_mode: 'till' | 'paybill' | 'pochi' | 'none'; till_number: string; store_number: string; paybill: string; pochi_phone: string;
  opening_hours: { open: string; close: string }; business_day_start: string; settings: Settings;
  plan: Plan; plan_rhythm: 'monthly' | 'weekly' | 'daily'; plan_state: PlanState; created_at: string;
}
export interface Staff {
  id: ID; name: string; phone: string; role: Role; active: boolean; food_cert_expires_on: string | null;
  photo: string | null; permissions: Partial<Record<string, boolean>>; created_at: string;
}
export type StockUnit = 'piece' | 'gram';
export interface Product {
  id: ID; key: string | null; name_sw: string; name_en: string; kind: 'fruit' | 'cut' | 'juice' | 'other'; stock_unit: StockUnit;
  ripen_days_min: number; ripen_days_max: number; life_days: number; grades: string[];
  pieces_per_crate_hint: number | null; grams_per_piece_hint: number | null; photo: string | null; sort: number; active: boolean; created_at: string;
}
export type ItemKind = 'piece' | 'heap' | 'weight' | 'cup' | 'juice' | 'platter' | 'crate';
/** For kind 'weight', qty is the grams the price is for (1000 = a kilo). */
export interface PriceItem { id: ID; product_id: ID | null; label: string; qty: number; price_kes: number; kind: ItemKind; grade: string | null; active: boolean; sort: number; created_at: string }
export interface Recipe { id: ID; price_item_id: ID; lines: Array<{ product_id: ID; qty: number }>; created_at: string }
export type SupplierKind = 'wholesaler' | 'broker' | 'farmer' | 'transporter' | 'other';
export interface Supplier { id: ID; name: string; phone: string; kind: SupplierKind; market: string; notes: string; created_at: string }
export type Pack = 'crate' | 'sack' | 'box' | 'bunch' | 'piece';
export interface Purchase {
  id: ID; supplier_id: ID | null; bought_at: string; market: string; transport_kes: number; fees_kes: number; paid_kes: number;
  method: PayMethod | 'split'; note: string; staff_id: ID | null; priced: boolean;
  /** Paid from the stall's cash box (counts in the cash check), not from the owner's pocket. */
  from_box: boolean; deleted_at: string | null; created_at: string;
}
export interface PurchaseLine { id: ID; purchase_id: ID; product_id: ID; packs: number; pack: Pack; qty_received: number; grade: string | null; cost_kes: number; estimated: boolean; created_at: string }
export interface Batch {
  id: ID; product_id: ID; purchase_line_id: ID | null; received_at: string; qty_in: number;
  /** Cost per stock unit × 1000, transport and fees included. Null when the owner has not added the price (or hides it). */
  unit_cost_kes_milli: number | null;
  ripe_from: string; sell_by: string; grade: string | null; estimated: boolean;
  /** Marked down: the price per stock unit × 1000 it now sells at. */
  markdown_unit_kes_milli: number | null; status: 'fresh' | 'ripe' | 'sell_today' | 'done'; created_at: string;
}
export type MoveKind = 'receive' | 'sale' | 'spoil' | 'markdown_sale' | 'own_use' | 'give' | 'to_cut' | 'count_adjust' | 'return';
export interface StockMove {
  id: ID; batch_id: ID | null; product_id: ID; kind: MoveKind; qty: number;
  ref_type: 'sale' | 'count' | 'cups' | 'void' | null; ref_id: ID | null; line_id: ID | null; reason: string | null; photo_path: string | null; staff_id: ID | null; at: string; note: string | null; created_at: string;
}
export interface Sale {
  id: ID; staff_id: ID | null; customer_id: ID | null; order_id: ID | null; amount_kes: number; method: PayMethod | 'split';
  cash_kes: number; mpesa_kes: number; credit_kes: number; mpesa_status: 'none' | 'pending' | 'confirmed'; mpesa_txn_id: ID | null;
  status: 'complete' | 'void'; void_of: ID | null; busy_batch: boolean; note: string | null; created_at: string;
}
export interface SaleLine { id: ID; sale_id: ID; price_item_id: ID | null; product_id: ID | null; label: string; qty_items: number; qty_units: number; unit_price_kes: number; line_kes: number; markdown: boolean; created_at: string;
  /** Sold on the scale: the weight, in grams. */
  grams?: number | null }
export type CustomerKind = 'walk_in' | 'regular' | 'office' | 'hotel' | 'school' | 'event' | 'reseller';
export interface Customer { id: ID; name: string; nickname: string; phone: string; kind: CustomerKind; location_text: string; landmark: string; zone: string; credit_limit_kes: number; notes: string; created_at: string;
  /** The owner's own favourite, whatever the numbers say. */
  favourite?: boolean;
  /** "MM-DD". */
  birthday?: string | null }
export interface CreditRow {
  id: ID; customer_id: ID; type: 'charge' | 'payment' | 'adjustment'; amount_kes: number; sale_id: ID | null; order_id: ID | null;
  method: PayMethod | null; mpesa_txn_id: ID | null; note: string | null; created_by: ID | null; created_at: string;
}
export interface SupplierRow {
  id: ID; supplier_id: ID; type: 'purchase' | 'payment' | 'adjustment'; amount_kes: number; purchase_id: ID | null;
  method: PayMethod | null; mpesa_txn_id: ID | null; from_box: boolean; note: string | null; created_by: ID | null; created_at: string;
}
export type OrderStatus = 'new' | 'packed' | 'on_the_way' | 'delivered' | 'collected' | 'cancelled';
export type OrderPay = 'unpaid' | 'paid' | 'on_credit' | 'pay_on_delivery';
/** `units`: the fruit in one of it. `grams`: the weight of one of it, when it is not the price tile's own (half a kilo). */
export interface OrderItem { price_item_id: ID | null; label: string; qty: number; price_kes: number; units: Array<{ product_id: ID; qty: number }>; grams?: number | null }
export interface Order {
  id: ID; code: string; customer_id: ID; items: OrderItem[]; total_kes: number; fee_kes: number; scheduled_for: string;
  /** asubuhi, mchana, jioni, or an exact "HH:MM". */
  window: string; pickup: boolean; address_text: string; landmark: string; status: OrderStatus; payment_status: OrderPay; method: PayMethod | null;
  mpesa_txn_id: ID | null; rider_id: ID | null; placed_via: 'app' | 'assistant' | 'order_page' | 'whatsapp' | 'phone'; note: string | null; delivered_at: string | null; created_at: string;
}
export interface OrderEvent { id: ID; order_id: ID; status: OrderStatus | 'paid'; at: string; by_staff_id: ID | null; note: string | null; created_at: string }
export interface CashSession {
  id: ID; staff_id: ID | null; day: string; opened_at: string; opening_float_kes: number; expected_cash_kes: number; counted_cash_kes: number;
  mpesa_kes: number; credit_kes: number; variance_kes: number; status: 'open' | 'closed'; closed_at: string | null; note: string | null; created_at: string;
}
export interface StockCount { id: ID; staff_id: ID | null; counted_at: string; lines: Array<{ product_id: ID; expected: number; counted: number }>; missing_units: number; missing_kes: number | null; note: string | null; created_at: string }
export type ExpenseCategory = 'transport' | 'market_fee' | 'stall_rent' | 'bags_cups' | 'water' | 'ice' | 'knives_boards' | 'wages' | 'licence' | 'scale' | 'phone' | 'other';
export interface Expense { id: ID; category: ExpenseCategory; amount_kes: number; description: string; supplier_id: ID | null; paid_from: 'cash_box' | 'mpesa' | 'owner'; incurred_on: string; staff_id: ID | null; deleted_at: string | null; created_at: string }
export interface MpesaTxn {
  id: ID; provider_tx_id: string; source: 'c2b' | 'stk' | 'sms' | 'manual'; kind: 'till' | 'paybill' | 'pochi' | 'send_money'; phone: string; payer_name: string;
  amount_kes: number; account_ref: string | null; tx_time: string; matched_type: 'sale' | 'order' | 'debt' | null; matched_id: ID | null; confidence: number | null;
  status: 'unmatched' | 'matched' | 'suspicious' | 'ignored'; created_at: string;
}
export interface StkRequest {
  id: ID; checkout_request_id: string; merchant_request_id: string | null; phone: string; amount_kes: number; purpose: 'order' | 'debt' | 'sale'; ref_id: ID | null;
  status: 'pending' | 'paid' | 'failed' | 'cancelled' | 'timeout'; result_code: string | null; result_desc: string | null; created_at: string;
}
export type ComplianceKind = 'scale_stamp' | 'food_certificate' | 'business_permit' | 'market_licence' | 'stall_rent' | 'hygiene_check' | 'price_board';
export interface ComplianceItem { id: ID; kind: ComplianceKind; subject_type: 'staff' | null; subject_id: ID | null; interval_days: number; last_done_on: string | null; next_due_on: string; note: string | null; created_at: string }
export interface ComplianceEvent { id: ID; item_id: ID; done_on: string; proof_path: string | null; by_staff_id: ID | null; note: string | null; created_at: string }
export interface Notification { id: ID; kind: string; severity: 'info' | 'warn' | 'alarm'; title: string; body: string; ref_type: string | null; ref_id: ID | null; read_at: string | null; created_at: string }
export interface OutboxMsg {
  id: ID; channel: 'wa_link' | 'sms' | 'whatsapp' | 'telegram'; to_phone: string; body: string; purpose: 'reminder' | 'receipt' | 'order_update' | 'broadcast';
  status: 'draft' | 'approved' | 'sent' | 'failed'; customer_id: ID | null; approved_by: ID | null; sent_at: string | null; deleted_at: string | null; created_at: string;
}
export interface AssistantUsage { id: ID; month: string; actions: number; created_at: string }
export interface AgentAction { id: ID; profile: 'owner' | 'staff'; on_behalf_of: ID | null; tool: string; args: unknown; result: unknown; money_kes: number | null; confirmed_at: string | null; undo_of: ID | null; created_at: string }
export interface AuditRow { id: ID; actor_id: ID | null; actor_kind: 'staff' | 'assistant' | 'system' | 'support'; action: string; entity: string; entity_id: ID | null; diff: unknown; created_at: string }

export type Repeat = 'none' | 'daily' | 'every' | 'weekly' | 'monthly' | 'yearly';
export type EventKind = 'buy' | 'pay' | 'order' | 'service' | 'meet' | 'other';
/** Something booked: once, or again and again (`repeat`, every `repeat_every` days, weeks or months). Its alarm rings on the phone. */
export interface CalendarEvent {
  id: ID; title: string; notes: string; kind: EventKind; starts_on: string; start_time: string | null; repeat: Repeat; repeat_every: number; repeat_until: string | null;
  alarm: boolean; alarm_before: number; alarm_sound: SoundId | null; /** Also reminded this many days before. */ remind_days: number[];
  /** The days it was answered "Done". */ done_dates: string[]; made_by: 'person' | 'agent'; staff_id: ID | null; deleted_at: string | null; created_at: string;
}
/** What the Fruit Agent was asked to keep in mind, in the person's own words. */
export interface Memory { id: ID; text: string; about: 'customer' | 'supplier' | 'product' | 'staff' | null; about_id: ID | null; staff_id: ID | null; deleted_at: string | null; created_at: string }
/** A gift given to a customer for coming back. */
export interface Reward { id: ID; customer_id: ID; gift: string; visits: number; staff_id: ID | null; deleted_at: string | null; created_at: string }

export interface FruitData {
  businesses: Business[]; staff: Staff[]; products: Product[]; price_items: PriceItem[]; recipes: Recipe[]; suppliers: Supplier[];
  purchases: Purchase[]; purchase_lines: PurchaseLine[]; batches: Batch[]; stock_moves: StockMove[];
  customers: Customer[]; sales: Sale[]; sale_lines: SaleLine[]; credit_ledger: CreditRow[]; supplier_ledger: SupplierRow[];
  orders: Order[]; order_events: OrderEvent[]; cash_sessions: CashSession[]; stock_counts: StockCount[]; expenses: Expense[];
  mpesa_txns: MpesaTxn[]; stk_requests: StkRequest[]; compliance_items: ComplianceItem[]; compliance_events: ComplianceEvent[];
  notifications: Notification[]; outbox: OutboxMsg[]; assistant_usage: AssistantUsage[]; agent_actions: AgentAction[]; audit_log: AuditRow[];
  calendar_events: CalendarEvent[]; memories: Memory[]; rewards: Reward[];
}
export type Table = keyof FruitData;
/** In foreign-key order: parents are pushed before their children. */
export const TABLES = [
  'businesses', 'staff', 'products', 'price_items', 'recipes', 'suppliers', 'customers', 'purchases', 'purchase_lines', 'batches', 'orders', 'sales',
  'sale_lines', 'stock_moves', 'credit_ledger', 'supplier_ledger', 'order_events', 'cash_sessions', 'stock_counts', 'expenses', 'mpesa_txns', 'stk_requests',
  'compliance_items', 'compliance_events', 'notifications', 'outbox', 'assistant_usage', 'agent_actions', 'audit_log',
  'calendar_events', 'memories', 'rewards',
] as const satisfies readonly Table[];
/** Never updated once written: a correction is a new row. */
export const APPEND_ONLY: ReadonlySet<Table> = new Set<Table>(['stock_moves', 'sale_lines', 'credit_ledger', 'supplier_ledger', 'order_events', 'compliance_events', 'agent_actions', 'audit_log']);
export function emptyData(): FruitData {
  return Object.fromEntries(TABLES.map((t) => [t, []])) as unknown as FruitData;
}
/** The signed-in business. The app never renders screens without one. */
export const biz = (d: FruitData): Business => d.businesses[0] as Business;
