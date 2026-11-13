import { createFetch } from "@dashboard/legacy-sdk";

/* Fulfillment → Offers: price-stocker order-ops API (webpanel/offers_api.py). Answers go through the shop
 * bot's own supplier_action, exactly like the buttons in its Telegram messages. */
const ORDER_OPS_API = "https://api.ruslibrary.com/order-ops/api";
const authenticatedFetch = createFetch({ refreshOnUnauthorized: false });

export type Shop = "ghw" | "rus";
export type OfferStatus =
  | "needs_reply"
  | "waiting_customer"
  | "expired"
  | "accepted"
  | "bought"
  | "declined";
export type OfferAction = "accept" | "counter" | "decline";
/** What an accepted offer gives the customer in this shop. */
export type AcceptGives = "coupon" | "checkout_price" | "contact_support";

export interface Economics {
  price: number;
  fee: number;
  cost: number;
  shippingPaid: number | null;
  parcel: number;
  parcelUncovered: number;
  net: number;
  margin: number;
}

export interface HistoryEntry {
  at: string | null;
  actor: string | null;
  action: string | null;
  amount: number | null;
  note?: string | null;
}

export interface DashboardAction {
  at: string;
  action: OfferAction;
  price: number | null;
  by: string;
  reopened: boolean;
}

export interface OfferOrder {
  number: number;
  id: string;
  state: "paid" | "unpaid" | "cancelled";
  unitPrice: number | null;
  voucher: string | null;
}

export interface OfferRow {
  key: string;
  shop: Shop;
  id: string;
  status: OfferStatus;
  botStatus: string;
  legacy: boolean;
  canAct: boolean;
  reopen: boolean;
  declinedBy: "customer" | "us" | null;
  revision: number;
  product: {
    name: string;
    url: string | null;
    image: string | null;
    id: string | null;
    variantId: string | null;
    sku: string | null;
    grams: number;
    gramsKnown: boolean;
  };
  customer: { id: string | null; email: string; name: string | null; paidOrders: number | null };
  currency: string;
  listPrice: number | null;
  price: number | null;
  offerPrice: number | null;
  buyerPrice: number | null;
  ourCounter: number | null;
  acceptedPrice: number | null;
  counterMax: number | null;
  countersLeft: number | null;
  cost: number | null;
  costSource: string | null;
  atOffer: Economics | null;
  atPrice: Economics | null;
  lowestPrice: number | null;
  targetPrice: number | null;
  createdAt: string | null;
  updatedAt: string | null;
  expiresAt: string | null;
  acceptedUntil: string | null;
  waitingSince: string | null;
  voucherError: string | null;
  history: HistoryEntry[];
  dashboard: DashboardAction[];
  order: OfferOrder | null;
}

export type StatusCounts = Record<OfferStatus, { ghw: number; rus: number; all: number }>;

export interface Board {
  offers: OfferRow[];
  counts: StatusCounts;
  floor: number;
  catalogTarget: number;
  shops: Record<Shop, { name: string; acceptGives: AcceptGives }>;
  at: string;
}

export interface ActionResult {
  offer: OfferRow;
  reopened: boolean;
  existing: boolean;
}

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

const call = async <T>(path: string, body: unknown = {}): Promise<T> => {
  const response = await authenticatedFetch(`${ORDER_OPS_API}/${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const payload = (await response.json().catch(() => ({}))) as { error?: string };

  if (!response.ok) {
    throw new ApiError(payload.error || `Request failed with ${response.status}`, response.status);
  }

  return payload as T;
};

export const fetchBoard = (floor: number): Promise<Board> => call<Board>("offers-board", { floor });

export const fetchCounts = (): Promise<{ needsReply: Partial<Record<Shop | "all", number>> }> =>
  call("offers-counts");

export const fetchQuote = async (key: string, price: number): Promise<Economics | null> =>
  (await call<{ economics: Economics | null }>("offers-quote", { key, price })).economics;

/** The only call that reaches a customer. */
export const answerOffer = (args: {
  key: string;
  action: OfferAction;
  price?: number;
  revision: number;
  floor: number;
}): Promise<ActionResult> => call<ActionResult>("offers-action", args);
