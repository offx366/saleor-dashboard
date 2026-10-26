import { createFetch } from "@dashboard/legacy-sdk";

const ORDER_OPS_API = "https://api.ruslibrary.com/order-ops/api";
const authenticatedFetch = createFetch({ refreshOnUnauthorized: false });

export type RouteId = "AM_box" | "KZ_box" | "KZ_single" | "UK_box" | "PL_box";
/** Not shipping now (cancelled, waiting, banned): the order leaves every box. */
export const HOLD = "HOLD";
export type RouteChoice = RouteId | typeof HOLD;
export type CostCurrency = "BYN" | "USD";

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
  override: { route: RouteChoice | null; parcelGrams: number | null };
  usdByn: number;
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
