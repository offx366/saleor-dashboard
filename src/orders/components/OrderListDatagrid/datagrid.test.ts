import { type PillCell } from "@dashboard/components/Datagrid/customCells/PillCell";
import { type ThumbnailCell } from "@dashboard/components/Datagrid/customCells/ThumbnailCell";
import { type GetCellContentOpts } from "@dashboard/components/Datagrid/Datagrid";
import { type AvailableColumn } from "@dashboard/components/Datagrid/types";
import {
  type OrderChargeStatusEnum,
  type OrderListQuery,
  type OrderStatus,
  type PaymentChargeStatusEnum,
} from "@dashboard/graphql";
import { getStatusColor } from "@dashboard/misc";
import { type RelayToFlat } from "@dashboard/types";
import { type TextCell } from "@glideapps/glide-data-grid";
import { testIntlInstance } from "@test/intl";
import { renderHook } from "@testing-library/react";

import {
  getCommentsCellContent,
  getCountryCellContent,
  getCustomerCellContent,
  getMarginCellContent,
  getPaymentCellContent,
  getProcurementCellContent,
  getTrackingCellContent,
  parseProcurementCellDisplay,
  useGetCellContent,
} from "./datagrid";
import { type OrderEconomicsSummary } from "./useOrderEconomicsSummaries";
import { type OrderTrackingSummary } from "./useOrderTrackingSummaries";

jest.mock("@saleor/macaw-ui-next", () => ({
  useTheme: () => ({ theme: "defaultLight" }),
}));

type RowDataType = RelayToFlat<NonNullable<OrderListQuery["orders"]>>[number];

describe("getCustomerCellContent", () => {
  it("should return billing address first name and last name when exists", () => {
    // Arrange
    const data = {
      billingAddress: {
        firstName: "John",
        lastName: "Doe",
      },
    } as RelayToFlat<NonNullable<OrderListQuery["orders"]>>[number];
    // Act
    const result = getCustomerCellContent(data);

    // Assert
    expect(result.data).toEqual("John Doe");
    expect(result.displayData).toEqual("John Doe");
  });
  it("should return user email when exists", () => {
    // Arrange
    const data = {
      billingAddress: {
        city: "New York",
      },
      userEmail: "john@doe.com",
    } as RelayToFlat<NonNullable<OrderListQuery["orders"]>>[number];
    // Act
    const result = getCustomerCellContent(data);

    // Assert
    expect(result.data).toEqual("john@doe.com");
    expect(result.displayData).toEqual("john@doe.com");
  });
  it("should return - when no user email and billing address", () => {
    // Arrange
    const data = {} as RelayToFlat<
      NonNullable<OrderListQuery["orders"]>
    >[number];
    // Act
    const result = getCustomerCellContent(data);

    // Assert
    expect(result.data).toEqual("-");
    expect(result.displayData).toEqual("-");
  });
  it("should return - when no data", () => {
    // Arrange & Act
    const result = getCustomerCellContent(undefined);

    // Assert
    expect(result.data).toEqual("-");
    expect(result.displayData).toEqual("-");
  });
});

describe("getCountryCellContent", () => {
  it("uses shipping country and renders its flag", () => {
    const data = {
      shippingAddress: {
        country: {
          code: "DE",
          country: "Germany",
        },
      },
      billingAddress: {
        country: {
          code: "US",
          country: "United States",
        },
      },
    } as RowDataType;

    const result = getCountryCellContent(data);
    const thumbnailResult = result as ThumbnailCell;

    expect(thumbnailResult.kind).toEqual("custom");
    expect(thumbnailResult.copyData).toEqual("Germany");
    expect(thumbnailResult.data).toMatchObject({
      kind: "thumbnail-cell",
      imageAspectRatio: 3 / 2,
      name: "Germany",
    });
    expect(
      thumbnailResult.data.image.startsWith(
        "data:image/svg+xml;charset=utf-8,",
      ),
    ).toBe(true);
  });

  it("falls back to billing country when shipping address is unavailable", () => {
    const data = {
      shippingAddress: null,
      billingAddress: {
        country: {
          code: "US",
          country: "United States",
        },
      },
    } as RowDataType;

    expect(getCountryCellContent(data)).toMatchObject({
      copyData: "United States",
      data: {
        kind: "thumbnail-cell",
        imageAspectRatio: 3 / 2,
        name: "United States",
      },
    });
  });
});

describe("getCommentsCellContent", () => {
  it("shows the latest internal order-history comment and keeps it copyable", () => {
    const result = getCommentsCellContent({
      events: [
        {
          type: "NOTE_ADDED",
          message: "Older note",
          date: "2026-08-20T12:00:00Z",
        },
        {
          type: "NOTE_UPDATED",
          message: "Latest internal note",
          date: "2026-08-24T12:00:00Z",
        },
      ],
    } as RowDataType);

    expect(result.data).toBe("Latest internal note");
    expect(result.displayData).toBe("Latest internal note");
  });

  it("shows a dash when the order has no comment", () => {
    expect(getCommentsCellContent({ events: [] } as unknown as RowDataType).data).toBe(
      "-",
    );
  });
});

describe("useGetCellContent", () => {
  // Arrange
  const mockColumns: AvailableColumn[] = [
    { id: "number", title: "Number", width: 100 },
    { id: "date", title: "Date", width: 100 },
    { id: "customer", title: "Customer", width: 100 },
    { id: "payment", title: "Payment", width: 100 },
    { id: "status", title: "Status", width: 100 },
    { id: "net", title: "Net", width: 100 },
    { id: "total", title: "Total", width: 100 },
    { id: "country", title: "Country", width: 100 },
    { id: "tracking", title: "Tracking", width: 100 },
  ];

  const mockOrders = [
    {
      __typename: "Order",
      id: "order-1",
      number: "1",
      created: "2023-01-01T00:00:00Z",
      userEmail: "john@example.com",
      paymentStatus: "PAID" as PaymentChargeStatusEnum,
      status: "FULFILLED" as OrderStatus,
      billingAddress: null,
      shippingAddress: {
        country: {
          code: "DE",
          country: "Germany",
        },
      },
      subtotal: { net: { amount: 80, currency: "USD" } },
      total: { gross: { amount: 100, currency: "USD" } },
    },
  ] as RelayToFlat<NonNullable<OrderListQuery["orders"]>>;

  it("should return correct cell content for each column", () => {
    // Arrange
    const { result } = renderHook(() =>
      useGetCellContent({
        columns: mockColumns,
        orders: mockOrders,
        trackingByOrderId: new Map(),
        trackingLoading: false,
        trackingHasError: false,
        trackingProviderError: false,
      }),
    );
    const getCellContent = result.current;
    const contentOpts = {
      added: [],
      removed: [],
    } as unknown as GetCellContentOpts;

    // Act & Assert
    expect(getCellContent([0, 0], contentOpts)).toEqual({
      allowOverlay: false,
      cursor: "pointer",
      data: "1",
      displayData: "1",
      kind: "text",
      readonly: true,
      style: "normal",
    });
    expect(getCellContent([1, 0], contentOpts)).toEqual({
      allowOverlay: true,
      copyData: "2023-01-01T00:00:00Z",
      cursor: "pointer",
      data: {
        kind: "date-cell",
        value: "2023-01-01T00:00:00Z",
      },
      kind: "custom",
      readonly: false,
    });
    expect(getCellContent([2, 0], contentOpts)).toEqual({
      allowOverlay: false,
      cursor: "pointer",
      data: "john@example.com",
      displayData: "john@example.com",
      kind: "text",
      readonly: true,
      style: "normal",
    });
    expect(getCellContent([3, 0], contentOpts)).toEqual({
      allowOverlay: true,
      copyData: "PAID",
      cursor: "pointer",
      data: {
        color: getStatusColor({
          status: "error",
          currentTheme: "defaultLight",
        }),
        kind: "auto-tags-cell",
        value: "PAID",
      },
      kind: "custom",
      readonly: false,
    });
    expect(getCellContent([4, 0], contentOpts)).toEqual({
      allowOverlay: true,
      copyData: "Fulfilled",
      cursor: "pointer",
      data: {
        color: getStatusColor({
          status: "success",
          currentTheme: "defaultLight",
        }),
        kind: "auto-tags-cell",
        value: "Fulfilled",
      },
      kind: "custom",
      readonly: false,
    });
    expect(getCellContent([5, 0], contentOpts)).toEqual({
      allowOverlay: true,
      copyData: "80",
      cursor: "pointer",
      data: { currency: "USD", kind: "money-cell", value: 80 },
      kind: "custom",
      readonly: false,
    });
    expect(getCellContent([6, 0], contentOpts)).toEqual({
      allowOverlay: true,
      copyData: "100",
      cursor: "pointer",
      data: { currency: "USD", kind: "money-cell", value: 100 },
      kind: "custom",
      readonly: false,
    });
    expect(getCellContent([7, 0], contentOpts)).toMatchObject({
      allowOverlay: true,
      copyData: "Germany",
      cursor: "pointer",
      data: {
        imageAspectRatio: 3 / 2,
        kind: "thumbnail-cell",
        name: "Germany",
      },
      kind: "custom",
      readonly: false,
    });
  });

  it("should return empty cell for invalid column", () => {
    // Arrange
    const { result } = renderHook(() =>
      useGetCellContent({
        columns: mockColumns,
        orders: mockOrders,
        trackingByOrderId: new Map(),
        trackingLoading: false,
        trackingHasError: false,
        trackingProviderError: false,
      }),
    );
    const getCellContent = result.current;
    const contentOpts = {
      added: [],
      removed: [],
    } as unknown as GetCellContentOpts;

    // Act & Assert
    expect((getCellContent([10, 0], contentOpts) as TextCell).data).toBe("");
  });

  it("should return empty cell for removed row", () => {
    const { result } = renderHook(() =>
      useGetCellContent({
        columns: mockColumns,
        orders: mockOrders,
        trackingByOrderId: new Map(),
        trackingLoading: false,
        trackingHasError: false,
        trackingProviderError: false,
      }),
    );
    const getCellContent = result.current;
    const contentOpts = {
      added: [1],
      removed: [],
    } as unknown as GetCellContentOpts;

    // Act & Assert
    expect((getCellContent([0, 1], contentOpts) as TextCell).data).toBe("");
  });
});

describe("getTrackingCellContent", () => {
  const order = {
    id: "order-1",
  } as RowDataType;

  it("shows Delivered only when every package is delivered", () => {
    // Arrange
    const summary: OrderTrackingSummary = {
      orderId: order.id,
      hasTracking: true,
      tracking: [
        {
          trackingNumber: "TRACK-1",
          status: "Delivered",
          checkedAt: "2026-07-30T10:00:00Z",
        },
        {
          trackingNumber: "TRACK-2",
          status: "Delivered_Other",
          checkedAt: "2026-07-30T10:00:00Z",
        },
      ],
    };

    // Act
    const result = getTrackingCellContent(
      testIntlInstance,
      order,
      new Map([[order.id, summary]]),
      false,
      false,
      false,
    );

    // Assert
    expect(result).toEqual(
      expect.objectContaining({
        copyData: "Delivered · 2/2",
        data: expect.objectContaining({
          kind: "status-cell",
          status: "success",
          value: "Delivered · 2/2",
        }),
      }),
    );
  });

  it("shows the active status and latest location", () => {
    // Arrange
    const summary: OrderTrackingSummary = {
      orderId: order.id,
      hasTracking: true,
      tracking: [
        {
          trackingNumber: "TRACK-1",
          status: "InTransit",
          lastLocation: "ISC NEW YORK NY (USPS)",
          checkedAt: "2026-07-30T10:00:00Z",
        },
      ],
    };

    // Act
    const result = getTrackingCellContent(
      testIntlInstance,
      order,
      new Map([[order.id, summary]]),
      false,
      false,
      false,
    );

    // Assert
    expect(result).toEqual(
      expect.objectContaining({
        copyData: "In transit · ISC NEW YORK NY (USPS)",
        data: expect.objectContaining({
          kind: "status-cell",
          status: "warning",
        }),
      }),
    );
  });
});

describe("getPaymentCellContent", () => {
  it("should return Fully Paid when payment status is PAID", () => {
    // Arrange
    const data = {
      paymentStatus: "PAID" as PaymentChargeStatusEnum,
    } as RowDataType;

    // Act
    const result = getPaymentCellContent(
      testIntlInstance,
      "defaultLight",
      data,
    );

    // Assert
    expect((result.data as PillCell["data"]).value).toEqual("PAID");
  });

  it("should return Overcharged when charge status is OVERCHARGED", () => {
    // Arrange
    const data = {
      chargeStatus: "OVERCHARGED" as OrderChargeStatusEnum,
    } as RowDataType;

    // Act
    const result = getPaymentCellContent(
      testIntlInstance,
      "defaultLight",
      data,
    );

    // Assert
    expect((result.data as PillCell["data"]).value).toEqual("Overcharged");
  });
});

describe("getMarginCellContent", () => {
  const order = { id: "order-1" } as RowDataType;

  const economics = (overrides: Partial<OrderEconomicsSummary>): OrderEconomicsSummary => ({
    orderId: order.id,
    number: 923,
    store: "pharmacy",
    revenue: 114,
    net: 47.67,
    margin: 0.418,
    costStatus: "at_order",
    postageSource: "route",
    postage: 19,
    goodsCost: 42,
    computedAt: "2026-11-16T12:00:00Z",
    linesWithoutCost: 0,
    ...overrides,
  });

  it("renders a margin-cell with amount and percent badge instead of a dot status cell", () => {
    const result = getMarginCellContent(
      testIntlInstance,
      order,
      new Map([[order.id, economics({})]]),
      false,
      false,
    );

    expect(result).toEqual(
      expect.objectContaining({
        copyData: "≈ $47.67 · 42%",
        data: {
          kind: "margin-cell",
          variant: "value",
          amount: "≈ $47.67",
          percent: "42%",
          tone: "success",
          confirmed: false,
        },
      }),
    );
  });

  it("renders confirmed margins and missing-cost margins distinctly", () => {
    const confirmed = getMarginCellContent(
      testIntlInstance,
      order,
      new Map([[order.id, economics({ costStatus: "live", postageSource: "receipt", net: 73.81, margin: 0.8 })]]),
      false,
      false,
    );

    expect(confirmed).toEqual(
      expect.objectContaining({
        copyData: "$73.81 · 80% ✓",
        data: expect.objectContaining({
          kind: "margin-cell",
          variant: "value",
          amount: "$73.81 ✓",
          percent: "80%",
          confirmed: true,
        }),
      }),
    );

    const missing = getMarginCellContent(
      testIntlInstance,
      order,
      new Map([[order.id, economics({ costStatus: "missing", net: null, margin: null, linesWithoutCost: 1 })]]),
      false,
      false,
    );

    expect(missing).toEqual(
      expect.objectContaining({
        data: expect.objectContaining({
          kind: "margin-cell",
          variant: "missing",
        }),
      }),
    );
  });
});

describe("getProcurementCellContent", () => {
  const order = { id: "order-1" } as RowDataType;

  it("parses fractional progress, secondary status, and manual suffix cleanly", () => {
    expect(
      parseProcurementCellDisplay({
        status: "ordered",
        label: "3/4 in hand · 1 ordered",
        lines: 4,
        manual: 1,
      }),
    ).toEqual({
      primaryText: "3/4 in hand",
      secondaryText: "1 ordered",
      metaText: "manual",
      progress: { done: 3, total: 4 },
      copyText: "3/4 in hand · 1 ordered · manual",
    });

    expect(
      parseProcurementCellDisplay({
        status: "in_hand",
        label: "all in hand",
        lines: 2,
        assumed: true,
      }),
    ).toEqual({
      primaryText: "in hand",
      metaText: "assumed",
      progress: null,
      copyText: "in hand (assumed)",
    });

    expect(
      parseProcurementCellDisplay({
        status: "problem",
        label: "problem · 1/3 in hand",
        lines: 3,
      }),
    ).toEqual({
      primaryText: "problem",
      secondaryText: "1/3 in hand",
      metaText: undefined,
      progress: { done: 1, total: 3 },
      copyText: "problem · 1/3 in hand",
    });
  });

  it("renders a procurement-cell instead of a dot status cell", () => {
    const summary: OrderEconomicsSummary = {
      orderId: order.id,
      number: 917,
      store: "pharmacy",
      revenue: 2109,
      net: null,
      margin: null,
      costStatus: "missing",
      postageSource: null,
      postage: null,
      goodsCost: null,
      computedAt: null,
      linesWithoutCost: 1,
      procurement: {
        status: "not_ordered",
        label: "16/27 in hand · 11 not ordered",
        lines: 27,
      },
    };

    const result = getProcurementCellContent(order, new Map([[order.id, summary]]), false);

    expect(result).toEqual(
      expect.objectContaining({
        copyData: "16/27 in hand · 11 not ordered",
        data: {
          kind: "procurement-cell",
          status: "not_ordered",
          primaryText: "16/27 in hand",
          secondaryText: "11 not ordered",
          metaText: undefined,
          progress: { done: 16, total: 27 },
        },
      }),
    );
  });

  it("shows shipped orders as in hand · shipped and surfaces live MP ETAs, pickup deadlines, and Smolensk transit", () => {
    expect(
      parseProcurementCellDisplay({
        status: "in_hand",
        label: "all in hand",
        lines: 5,
        shipped: true,
        manual: 0,
      }),
    ).toEqual({
      primaryText: "all in hand",
      metaText: "shipped",
      progress: null,
      copyText: "all in hand · shipped",
    });

    expect(
      parseProcurementCellDisplay({
        status: "at_pickup",
        label: "3/4 in hand · 1 at the pickup point",
        lines: 4,
        manual: 3,
        mp: {
          sources: ["ozon"],
          etaTo: null,
          pickupUntil: "2026-12-15",
          readyCount: 1,
          smolensk: false,
          delayed: false,
        },
      }),
    ).toEqual({
      primaryText: "3/4 in hand",
      secondaryText: "1 at pickup",
      metaText: "Ozon · until Dec 15",
      progress: { done: 3, total: 4 },
      copyText: "3/4 in hand · 1 at pickup · Ozon · until Dec 15",
    });

    expect(
      parseProcurementCellDisplay({
        status: "ordered",
        label: "0/1 in hand · 1 ordered",
        lines: 1,
        manual: 1,
        mp: {
          sources: ["ozon"],
          etaTo: "2026-12-03",
          pickupUntil: null,
          readyCount: 0,
          smolensk: true,
          delayed: false,
        },
      }),
    ).toEqual({
      primaryText: "0/1 in hand",
      secondaryText: "1 ordered",
      metaText: "Ozon · Smolensk · Dec 3",
      progress: { done: 0, total: 1 },
      copyText: "0/1 in hand · 1 ordered · Ozon · Smolensk · Dec 3",
    });

    expect(
      parseProcurementCellDisplay({
        status: "at_smolensk",
        label: "0/1 in hand · 1 at Smolensk",
        lines: 1,
        mp: {
          sources: [],
          etaTo: null,
          pickupUntil: null,
          readyCount: 0,
          smolensk: true,
          delayed: false,
        },
      }),
    ).toEqual({
      primaryText: "0/1 in hand",
      secondaryText: "1 at Smolensk",
      metaText: undefined,
      progress: { done: 0, total: 1 },
      copyText: "0/1 in hand · 1 at Smolensk",
    });

    // Defensive guard: Fulfilled Saleor order always renders in hand · shipped even if summary is stale
    const fulfilledOrder = { id: "order-2", status: "FULFILLED" as OrderStatus } as RowDataType;
    const staleSummary: OrderEconomicsSummary = {
      orderId: fulfilledOrder.id,
      number: 918,
      store: "pharmacy",
      revenue: 96,
      net: 55.52,
      margin: 0.58,
      costStatus: "live",
      postageSource: "receipt",
      postage: 14,
      goodsCost: 20,
      computedAt: "2026-12-01T10:00:00Z",
      linesWithoutCost: 0,
      procurement: {
        status: "ordered",
        label: "0/1 in hand · 1 ordered",
        lines: 1,
        manual: 1,
      },
    };
    const fulfilledCell = getProcurementCellContent(
      fulfilledOrder,
      new Map([[fulfilledOrder.id, staleSummary]]),
      false,
    );

    expect(fulfilledCell).toEqual(
      expect.objectContaining({
        copyData: "in hand · shipped",
        data: expect.objectContaining({
          kind: "procurement-cell",
          status: "in_hand",
          primaryText: "in hand",
          metaText: "shipped",
        }),
      }),
    );

    // Fulfilled Saleor order shows shipped even before economics map has loaded
    const fulfilledWithoutEcon = getProcurementCellContent(fulfilledOrder, new Map(), true);

    expect(fulfilledWithoutEcon).toEqual(
      expect.objectContaining({
        copyData: "in hand · shipped",
        data: expect.objectContaining({
          kind: "procurement-cell",
          status: "in_hand",
          primaryText: "in hand",
          metaText: "shipped",
        }),
      }),
    );

    // Partially fulfilled order must never render as completely shipped
    const partialOrder = {
      id: "order-3",
      status: "PARTIALLY_FULFILLED" as OrderStatus,
    } as RowDataType;
    const partialSummary: OrderEconomicsSummary = {
      ...staleSummary,
      orderId: partialOrder.id,
      procurement: {
        status: "ordered",
        label: "1/2 in hand · 1 ordered",
        lines: 2,
        shipped: true,
        mp: {
          sources: ["ozon"],
          etaTo: "2026-12-04",
          pickupUntil: "2026-12-15",
          readyCount: 1,
          smolensk: false,
          delayed: false,
        },
      },
    };
    const partialCell = getProcurementCellContent(
      partialOrder,
      new Map([[partialOrder.id, partialSummary]]),
      false,
    );

    expect(partialCell).toEqual(
      expect.objectContaining({
        copyData: "1/2 in hand · 1 ordered · Ozon · until Dec 15",
        data: expect.objectContaining({
          kind: "procurement-cell",
          status: "ordered",
          primaryText: "1/2 in hand",
          secondaryText: "1 ordered",
          metaText: "Ozon · until Dec 15",
        }),
      }),
    );
  });
});
