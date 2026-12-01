import { testIntlInstance } from "@test/intl";

import { getOrderMarginCellState } from "./margin";
import { marginMessages } from "./messages";
import { type OrderEconomicsSummary } from "./useOrderEconomicsSummaries";

const summary = (overrides: Partial<OrderEconomicsSummary>): OrderEconomicsSummary => ({
  orderId: "T3JkZXI6MQ==",
  number: 822,
  store: "pharmacy",
  revenue: 104,
  net: 55.55,
  margin: 0.5191,
  costStatus: "at_order",
  postageSource: "route",
  postage: 32.6,
  goodsCost: 22.02,
  computedAt: "2026-10-25T10:00:00+00:00",
  linesWithoutCost: 0,
  ...overrides,
});

describe("getOrderMarginCellState", () => {
  const base = { loading: false, hasError: false, intl: testIntlInstance };

  it("marks an estimate with ≈ and a healthy margin green", () => {
    expect(getOrderMarginCellState({ ...base, summary: summary({}) })).toEqual({
      label: "≈ $55.55 · 52%",
      tone: "success",
      amountText: "≈ $55.55",
      percentText: "52%",
      confirmed: false,
    });
  });

  it("marks a confirmed margin (live cost + Belpost receipt) with a check", () => {
    expect(
      getOrderMarginCellState({
        ...base,
        summary: summary({ costStatus: "live", postageSource: "receipt", margin: 0.37, net: 38.1 }),
      }),
    ).toEqual({
      label: "$38.10 · 37% ✓",
      tone: "warning",
      amountText: "$38.10 ✓",
      percentText: "37%",
      confirmed: true,
    });
  });

  it("shows thin and loss-making orders in red with a signed amount", () => {
    expect(
      getOrderMarginCellState({ ...base, summary: summary({ margin: -0.052, net: -5.2 }) }),
    ).toEqual({
      label: "≈ -$5.20 · -5%",
      tone: "error",
      amountText: "≈ -$5.20",
      percentText: "-5%",
      confirmed: false,
    });
  });

  it("does not show a margin when a purchase cost is missing", () => {
    expect(
      getOrderMarginCellState({
        ...base,
        summary: summary({ costStatus: "partial", linesWithoutCost: 2, margin: 0.76 }),
      }),
    // The test intl mock returns the message template; the real one fills in the item count.
    ).toEqual({
      label: marginMessages.noCost.defaultMessage,
      tone: "warning",
      missingCost: true,
    });
  });

  it("says when the order has no economics row yet, is loading or failed", () => {
    expect(getOrderMarginCellState({ ...base })).toEqual({ label: "-" });
    expect(getOrderMarginCellState({ ...base, loading: true })).toEqual({ label: "Loading…" });
    expect(getOrderMarginCellState({ ...base, hasError: true })).toEqual({
      label: "Margin unavailable",
    });
  });
});
