import { createFetch } from "@dashboard/legacy-sdk";

const ORDER_OPS_API = "https://api.ruslibrary.com/order-ops/api";
const authenticatedFetch = createFetch({ refreshOnUnauthorized: false });

export type RouteId = "AM_box" | "KZ_box" | "KZ_single" | "UK_box" | "PL_box" | "KZ_mp";
/** Not shipping now (cancelled, waiting, banned): the order leaves every box. */
export const HOLD = "HOLD";
export type RouteChoice = RouteId | typeof HOLD;
/** KZT / RUB: bought on Ozon/WB for Kazakhstan. */
export type CostCurrency = "BYN" | "USD" | "KZT" | "RUB";
export const COST_CURRENCIES: CostCurrency[] = ["BYN", "USD", "KZT", "RUB"];
/** Where the intermediary sends the order: with the box to the US prep, or straight to its buyer. */
export type Dest = "prep" | "direct";

export interface ManualCost {
  amount: number;
  currency: CostCurrency;
  unitCostUsd: number;
  boughtAs: string | null;
  updatedBy: string | null;
  updatedAt: string | null;
}

export interface EconomicsLine {
  sku: string;
  name: string;
  qty: number;
  unit: number;
  cost: number | null;
  cost_observed_at: string | null;
  trust: string | null;
  source?: string | null;
  grams: number | null;
  manual: ManualCost | null;
}

export interface RouteOption {
  route: RouteId;
  label: string;
  allowed: boolean;
  reason: string | null;
  cost: number | null;
  members: Array<{ number: number; grams: number }>;
  box_grams: number;
}

export interface RoutePlan {
  route: RouteId | null;
  auto: boolean;
  held?: boolean;
  warning?: string | null;
  override: RouteChoice | null;
  cost: number | null;
  parcel_grams: number;
  options: RouteOption[];
}

export interface OrderReopenState {
  orderNumber: number;
  reopenedAt: string;
  reopenedBy: string;
  previousShipmentIds: number[];
  previousFulfillmentIds: string[];
  previousTrackingNumbers: string[];
  trackingHold: boolean;
  suppressEmails: boolean;
  note: string | null;
  releasedAt: string | null;
  releasedReason: string | null;
  releasedShipmentId: number | null;
}

export interface ReopenFulfillmentInput {
  orderId?: string;
  orderNumber?: number;
  shipmentId?: number;
  markInHand?: boolean;
  note?: string;
}

export interface ReopenFulfillmentResult {
  ok: true;
  orderId: string;
  orderNumber: number;
  canceledFulfillments: string[];
  previousShipmentIds: number[];
  previousTrackingNumbers: string[];
  trackingHold: boolean;
  suppressEmails: boolean;
  markedInHand: boolean;
}

export interface OrderEconomicsDetail {
  orderId: string;
  number: number;
  store: string;
  country: string;
  revenue: number;
  shippingPaid: number;
  goodsCost: number;
  fee: number;
  box: number;
  duty: number;
  postage: number;
  postageSource: "receipt" | "route" | "tariff";
  net: number;
  margin: number | null;
  costStatus: "live" | "at_order" | "partial" | "missing";
  reasons: string[];
  lines: EconomicsLine[];
  route: RouteId | null;
  routePlan: RoutePlan | null;
  reopen?: OrderReopenState | null;
  override: { route: RouteChoice | null; parcelGrams: number | null; dest?: Dest | null };
  usdByn: number;
  /** Units of each currency per US dollar. */
  perUsd?: Partial<Record<CostCurrency, number>>;
  computedAt: string | null;
}

export interface LineUpdate {
  sku: string;
  amount: string;
  currency: CostCurrency;
  boughtAs: string;
}

export interface OrderEconomicsUpdate {
  orderId: string;
  lines?: LineUpdate[];
  route?: RouteChoice | null;
  parcelGrams?: number | null;
  dest?: Dest | null;
}

const post = async (path: string, body: unknown): Promise<OrderEconomicsDetail | null> => {
  const response = await authenticatedFetch(`${ORDER_OPS_API}/${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const payload = (await response.json().catch(() => ({}))) as {
    order?: OrderEconomicsDetail | null;
    error?: string;
  };

  if (!response.ok) {
    throw new Error(payload.error || `Request failed with ${response.status}`);
  }

  return payload.order ?? null;
};

export const fetchOrderEconomics = (orderId: string): Promise<OrderEconomicsDetail | null> =>
  post("order-economics-detail", { orderId });

export const saveOrderEconomics = (
  update: OrderEconomicsUpdate,
): Promise<OrderEconomicsDetail | null> => post("order-economics-update", update);

export const reopenOrderFulfillment = async (
  input: ReopenFulfillmentInput,
): Promise<ReopenFulfillmentResult> => {
  const response = await authenticatedFetch(`${ORDER_OPS_API}/order-reopen-fulfillment`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      orderId: input.orderId,
      orderNumber: input.orderNumber,
      shipmentId: input.shipmentId,
      markInHand: Boolean(input.markInHand),
      note: input.note ?? "",
    }),
  });
  const payload = (await response.json().catch(() => ({}))) as Partial<ReopenFulfillmentResult> & {
    error?: string;
  };

  if (!response.ok || !payload.ok) {
    throw new Error(payload.error || `Request failed with ${response.status}`);
  }

  return payload as ReopenFulfillmentResult;
};
