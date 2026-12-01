import { createFetch } from "@dashboard/legacy-sdk";
import { useCallback, useEffect, useMemo, useState } from "react";

const ORDER_ECONOMICS_ENDPOINT =
  "https://api.ruslibrary.com/order-ops/api/order-economics-summary";

// price-stocker recomputes order economics every few minutes; polling faster adds nothing.
const REFRESH_INTERVAL_MS = 5 * 60 * 1000;
const authenticatedFetch = createFetch({ refreshOnUnauthorized: false });

export type OrderCostStatus = "live" | "at_order" | "partial" | "missing";
export type OrderPostageSource = "receipt" | "route" | "tariff";

export interface OrderEconomicsSummary {
  orderId: string;
  number: number;
  store: string;
  revenue: number | null;
  net: number | null;
  margin: number | null;
  costStatus: OrderCostStatus | null;
  postageSource: OrderPostageSource | null;
  postage: number | null;
  goodsCost: number | null;
  computedAt: string | null;
  linesWithoutCost: number;
  /** Buying status of the order's lines (core/procurement.py). */
  procurement?: OrderProcurementSummary | null;
  /** The US box the order is packed in (US shipments page); shown instead of "Unfulfilled". */
  shipment?: OrderPackedBox | null;
  /** The order's items with a thumbnail, for the preview on hover. */
  lines?: OrderLineSummary[];
}

export interface OrderLineSummary {
  name: string;
  qty: number;
  image: string | null;
}

export type PackedBoxStatus = "planned" | "sent" | "at_hub" | "at_prep" | "delivered";

export interface OrderPackedBox {
  id: number;
  status: PackedBoxStatus;
  route?: string | null;
}

export type OrderProcurementStatus =
  | "not_ordered"
  | "ordered"
  | "at_pickup"
  | "at_smolensk"
  | "in_transit_hub"
  | "in_hand"
  | "problem";

export interface OrderProcurementMpInfo {
  sources: string[];
  etaTo: string | null;
  pickupUntil: string | null;
  readyCount: number;
  smolensk: boolean;
  delayed: boolean;
}

export interface OrderProcurementSummary {
  status: OrderProcurementStatus | null;
  label: string;
  lines: number;
  manual?: number;
  /** Ordered before tracking started: taken as in hand. */
  assumed?: boolean;
  /** Every line of the order is already fulfilled/shipped in Saleor. */
  shipped?: boolean;
  shippedLines?: number;
  /** Live Ozon/WB delivery summary for pending lines. */
  mp?: OrderProcurementMpInfo | null;
}

interface OrderEconomicsResponse {
  orders: OrderEconomicsSummary[];
}

interface UseOrderEconomicsSummariesResult {
  orders: Map<string, OrderEconomicsSummary>;
  loading: boolean;
  hasError: boolean;
}

const fetchOrderEconomicsSummaries = async (
  orderIds: string[],
  signal?: AbortSignal,
): Promise<OrderEconomicsResponse> => {
  const response = await authenticatedFetch(ORDER_ECONOMICS_ENDPOINT, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ orderIds }),
    signal,
  });

  if (!response.ok) {
    throw new Error(`Order economics request failed with ${response.status}`);
  }

  return response.json();
};

export const useOrderEconomicsSummaries = (
  orderIds: string[],
  enabled: boolean,
): UseOrderEconomicsSummariesResult => {
  const orderIdsKey = orderIds.join(",");
  const stableOrderIds = useMemo(() => orderIdsKey.split(",").filter(Boolean), [orderIdsKey]);
  const [data, setData] = useState<OrderEconomicsResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [hasError, setHasError] = useState(false);

  const load = useCallback(
    async (signal?: AbortSignal): Promise<void> => {
      if (!enabled || stableOrderIds.length === 0) {
        setData({ orders: [] });
        setLoading(false);
        setHasError(false);

        return;
      }

      setLoading(true);
      setHasError(false);

      try {
        const result = await fetchOrderEconomicsSummaries(stableOrderIds, signal);

        if (!signal?.aborted) {
          setData(result);
        }
      } catch {
        if (!signal?.aborted) {
          setHasError(true);
        }
      } finally {
        if (!signal?.aborted) {
          setLoading(false);
        }
      }
    },
    [enabled, stableOrderIds],
  );

  useEffect(
    function loadOrderEconomicsSummaries() {
      const controller = new AbortController();

      void load(controller.signal);

      const interval = window.setInterval(() => {
        void load(controller.signal);
      }, REFRESH_INTERVAL_MS);

      return function stopOrderEconomicsSummaries(): void {
        controller.abort();
        window.clearInterval(interval);
      };
    },
    [load],
  );

  const orders = useMemo(
    () => new Map((data?.orders ?? []).map(order => [order.orderId, order])),
    [data],
  );

  return { orders, loading, hasError };
};
