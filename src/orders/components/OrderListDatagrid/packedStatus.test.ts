import { OrderStatus } from "@dashboard/graphql";

import { packedStatusLabel } from "./datagrid";
import { type OrderEconomicsSummary } from "./useOrderEconomicsSummaries";

const economics = (shipment: OrderEconomicsSummary["shipment"]) => ({ shipment }) as OrderEconomicsSummary;

describe("packedStatusLabel", () => {
  it("shows an unfulfilled order packed in a box as prepared", () => {
    expect(packedStatusLabel(OrderStatus.UNFULFILLED, economics({ id: 4, status: "sent" }))).toEqual([
      "Prepared · Box #4",
      "info",
    ]);
    expect(packedStatusLabel(OrderStatus.UNFULFILLED, economics({ id: 2, status: "at_prep" }))?.[0]).toBe(
      "At US prep · Box #2",
    );
  });

  it("keeps Saleor's status when the order is in no box or already fulfilled", () => {
    expect(packedStatusLabel(OrderStatus.UNFULFILLED, economics(null))).toBeNull();
    expect(packedStatusLabel(OrderStatus.UNFULFILLED, undefined)).toBeNull();
    expect(packedStatusLabel(OrderStatus.FULFILLED, economics({ id: 4, status: "sent" }))).toBeNull();
  });

  it("tells a route fulfilment from a direct one", () => {
    expect(
      packedStatusLabel(OrderStatus.FULFILLED, economics({ id: 2, status: "at_hub", route: "UK_box" })),
    ).toEqual(["Fulfilled via UK · Box #2", "route"]);
    expect(
      packedStatusLabel(OrderStatus.PARTIALLY_FULFILLED, economics({ id: 3, status: "at_prep", route: "PL_box" }))?.[0],
    ).toBe("Partly via Poland · Box #3");
  });
});
