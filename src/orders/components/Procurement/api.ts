import { createFetch } from "@dashboard/legacy-sdk";

const ORDER_OPS_API = "https://api.ruslibrary.com/order-ops/api";
const authenticatedFetch = createFetch({ refreshOnUnauthorized: false });

export type LineStatus = "not_ordered" | "ordered" | "at_pickup" | "in_hand" | "problem";
export type PurchaseStatus = "ordered" | "at_pickup" | "received" | "cancelled";
export type Source = "ozon" | "wildberries" | "healthplanet" | "103by" | "other";

export const LINE_STATUSES: LineStatus[] = ["not_ordered", "ordered", "at_pickup", "in_hand", "problem"];
export const PURCHASE_STATUSES: PurchaseStatus[] = ["ordered", "at_pickup", "received", "cancelled"];
export const SOURCES: Source[] = ["ozon", "wildberries", "healthplanet", "103by", "other"];

export const LINE_STATUS_NAMES: Record<LineStatus, string> = {
  not_ordered: "Not ordered",
  ordered: "Ordered",
  at_pickup: "At pickup point",
  in_hand: "In hand",
  problem: "Problem",
};

export const PURCHASE_STATUS_NAMES: Record<PurchaseStatus, string> = {
  ordered: "Ordered",
  at_pickup: "At pickup point",
  received: "Received",
  cancelled: "Cancelled",
};

export const SOURCE_NAMES: Record<Source, string> = {
  ozon: "Ozon",
  wildberries: "Wildberries",
  healthplanet: "HealthPlanet",
  "103by": "103.by",
  other: "Other",
};

export interface LinePurchase {
  itemId: number;
  purchaseId: number;
  qty: number;
  stage: LineStatus | null;
  confirmed: boolean;
  matchedBy: string;
  confidence: number | null;
  source: Source;
  supplierOrder: string | null;
  name: string;
  price: number | null;
  currency: string;
  eta: string | null;
  pickupUntil: string | null;
}

export interface ProcLine {
  orderNumber: number;
  sku: string;
  name: string;
  qty: number;
  image: string | null;
  status: LineStatus;
  auto: LineStatus;
  /** Nothing tells otherwise: an order from before tracking started, taken as in hand. */
  assumed: boolean;
  manual: boolean;
  note: string | null;
  markedBy: string | null;
  eta: string | null;
  covered: number;
  buyUrl: string | null;
  source: Source | null;
  sourceSku: string | null;
  purchases: LinePurchase[];
}

export interface ProcSummary {
  status: LineStatus | null;
  label: string;
  counts: Record<LineStatus, number>;
  lines: number;
  manual?: number;
  assumed?: boolean;
}

export interface ProcOrder {
  number: number;
  orderId?: string | null;
  created?: string;
  summary: ProcSummary;
  lines: ProcLine[];
}

export interface Alloc {
  orderNumber: number;
  sku: string;
  qty: number;
  matchedBy: string;
  confidence: number | null;
  confirmed: boolean;
  reason: string | null;
}

export interface PurchaseItem {
  id?: number;
  name: string;
  sourceSku: string | null;
  url?: string | null;
  image?: string | null;
  qty: number;
  price: number | null;
  status: PurchaseStatus | null;
  ignored?: boolean;
  allocs?: Alloc[];
  /** Put on these order lines right away (bought from the To buy list). */
  allocTo?: Array<{ orderNumber: number; sku: string; qty: number }>;
}

export interface Purchase {
  id?: number;
  source: Source;
  supplierOrder: string | null;
  status: PurchaseStatus;
  orderedOn: string | null;
  eta: string | null;
  pickupPoint: string | null;
  pickupCode: string | null;
  pickupUntil: string | null;
  total: number | null;
  currency: string;
  note?: string | null;
  origin?: string;
  createdBy?: string | null;
  createdAt?: string;
  items: PurchaseItem[];
}

export interface Suggestion {
  orderNumber: number;
  sku: string;
  qty: number;
  how: string;
  confidence: number | null;
  reason: string | null;
  name: string;
  image: string | null;
  missing: number | null;
  /** Luna's suggestion kept for the owner to confirm. */
  pending: boolean;
}

export interface QueueItem {
  id: number;
  purchaseId: number;
  source: Source;
  supplierOrder: string | null;
  name: string;
  sourceSku: string | null;
  qty: number;
  price: number | null;
  status: PurchaseStatus;
  image: string | null;
  url: string | null;
  currency: string;
  allocated: number;
  left: number;
  suggestions: Suggestion[];
}

export interface ProcBoard {
  orders: ProcOrder[];
  purchases: Purchase[];
  queue: QueueItem[];
  goLive: string;
  lunaRunning: boolean;
}

const call = async <T>(path: string, body: unknown, key: string): Promise<T> => {
  const response = await authenticatedFetch(`${ORDER_OPS_API}/${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const payload = (await response.json().catch(() => ({}))) as Record<string, unknown> & { error?: string };

  if (!response.ok || !(key in payload)) {
    throw new Error(payload.error || `Request failed with ${response.status}`);
  }

  return payload[key] as T;
};

/** Where a change is made: the procurement page wants the whole board back, the order page its order. */
export type View = { view: "board" } | { view: "order"; orderNumber: number };

const answer = <T extends ProcBoard | ProcOrder>(path: string, body: Record<string, unknown>, where: View) =>
  where.view === "order"
    ? call<T>(path, { ...body, view: "order", orderNumber: where.orderNumber }, "order")
    : call<T>(path, body, "procurement");

export const fetchBoard = (): Promise<ProcBoard> => call<ProcBoard>("procurement-board", {}, "procurement");

export const fetchOrder = (orderId: string): Promise<ProcOrder> =>
  call<ProcOrder>("procurement-order", { orderId }, "order");

/** A manual status for one line (or every line of the order without a sku); null = automatic again. */
export const markLine = <T extends ProcBoard | ProcOrder>(
  where: View,
  body: { orderNumber: number; sku?: string; status: LineStatus | null; eta?: string | null; note?: string | null },
): Promise<T> => answer<T>("procurement-mark", body, where);

export const savePurchase = <T extends ProcBoard | ProcOrder>(where: View, purchase: Purchase, origin = "manual") =>
  answer<T>("procurement-purchase", { purchase, origin }, where);

/** The supplier order's own fields only (status, dates, code): its products stay as they are. */
export const updatePurchase = <T extends ProcBoard | ProcOrder>(where: View, purchase: Purchase) => {
  const { items: _items, ...fields } = purchase;

  return answer<T>("procurement-purchase", { purchase: fields }, where);
};

export const deletePurchase = <T extends ProcBoard | ProcOrder>(where: View, id: number) =>
  answer<T>("procurement-purchase", { deleteId: id }, where);

export const setItem = <T extends ProcBoard | ProcOrder>(
  where: View,
  body: { id: number; status?: PurchaseStatus | null; ignored?: boolean },
) => answer<T>("procurement-item", body, where);

export const allocItem = <T extends ProcBoard | ProcOrder>(
  where: View,
  body: { itemId: number; orderNumber: number; sku: string; qty?: number; action: "add" | "confirm" | "remove" },
) => answer<T>("procurement-alloc", body, where);

export const runMatch = (): Promise<ProcBoard> => call<ProcBoard>("procurement-match", {}, "procurement");

export const parsePurchase = (body: { text: string; images: string[] }): Promise<Purchase> =>
  call<Purchase>("procurement-parse", body, "purchase");
