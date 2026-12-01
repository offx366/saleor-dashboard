// @ts-strict-ignore
import {
  dateCell,
  marginCell,
  moneyCell,
  pillCell,
  procurementCell,
  readonlyTextCell,
  statusCell,
  textCell,
  thumbnailCell,
} from "@dashboard/components/Datagrid/customCells/cells";
import { type ProcurementProgress } from "@dashboard/components/Datagrid/customCells/ProcurementCell";
import { type GetCellContentOpts } from "@dashboard/components/Datagrid/Datagrid";
import { type AvailableColumn } from "@dashboard/components/Datagrid/types";
import { OrderChargeStatusEnum, type OrderListQuery, OrderStatus } from "@dashboard/graphql";
import {
  getStatusColor,
  type PillStatusType,
  transformChargedStatus,
  transformOrderStatus,
  transformPaymentStatus,
} from "@dashboard/misc";
import { type OrderListUrlSortField } from "@dashboard/orders/urls";
import { type RelayToFlat, type Sort } from "@dashboard/types";
import { getColumnSortDirectionIcon } from "@dashboard/utils/columns/getColumnSortDirectionIcon";
import {
  type GridCell,
  type Item,
  type TextCell,
} from "@glideapps/glide-data-grid";
import { type DefaultTheme, useTheme } from "@saleor/macaw-ui-next";
import { type IntlShape, useIntl } from "react-intl";

import { getCountryFlagDataUri } from "./countryFlag";
import { getOrderMarginCellState } from "./margin";
import { columnsMessages } from "./messages";
import { getOrderTrackingCellState } from "./tracking";
import {
  type OrderEconomicsSummary,
  type OrderProcurementSummary,
  type PackedBoxStatus,
} from "./useOrderEconomicsSummaries";
import { type OrderTrackingSummary } from "./useOrderTrackingSummaries";

export const orderListStaticColumnAdapter = (
  emptyColumn: AvailableColumn,
  intl: IntlShape,
  sort: Sort<OrderListUrlSortField>,
) =>
  [
    emptyColumn,
    {
      id: "number",
      title: intl.formatMessage(columnsMessages.number),
      width: 100,
    },
    {
      id: "date",
      title: intl.formatMessage(columnsMessages.date),
      width: 300,
    },
    {
      id: "customer",
      title: intl.formatMessage(columnsMessages.customer),
      width: 200,
    },
    {
      id: "payment",
      title: intl.formatMessage(columnsMessages.payment),
      width: 200,
    },
    {
      id: "status",
      title: intl.formatMessage(columnsMessages.status),
      width: 200,
    },
    {
      id: "country",
      title: intl.formatMessage(columnsMessages.country),
      width: 180,
    },
    {
      id: "tracking",
      title: intl.formatMessage(columnsMessages.tracking),
      width: 280,
    },
    {
      id: "comments",
      title: intl.formatMessage(columnsMessages.comments),
      width: 320,
    },
    {
      id: "net",
      title: intl.formatMessage(columnsMessages.net),
      width: 150,
      headerAlign: "right" as const,
    },
    {
      id: "total",
      title: intl.formatMessage(columnsMessages.total),
      width: 150,
      headerAlign: "right" as const,
    },
    {
      id: "margin",
      title: intl.formatMessage(columnsMessages.margin),
      width: 190,
    },
    {
      id: "procurement",
      title: intl.formatMessage(columnsMessages.procurement),
      width: 285,
    },
    {
      id: "channel",
      title: intl.formatMessage(columnsMessages.channel),
      width: 200,
    },
  ].map((column) => ({
    ...column,
    icon: getColumnSortDirectionIcon(sort, column.id),
  }));

interface GetCellContentProps {
  columns: AvailableColumn[];
  orders: RelayToFlat<OrderListQuery["orders"]>;
  trackingByOrderId: Map<string, OrderTrackingSummary>;
  trackingLoading: boolean;
  trackingHasError: boolean;
  trackingProviderError: boolean;
  economicsByOrderId?: Map<string, OrderEconomicsSummary>;
  economicsLoading?: boolean;
  economicsHasError?: boolean;
}

function getDatagridRowDataIndex(row, removeArray) {
  return row + removeArray.filter((r) => r <= row).length;
}

export const useGetCellContent = ({
  columns,
  orders,
  trackingByOrderId,
  trackingLoading,
  trackingHasError,
  trackingProviderError,
  economicsByOrderId = new Map(),
  economicsLoading = false,
  economicsHasError = false,
}: GetCellContentProps) => {
  const intl = useIntl();
  const { theme } = useTheme();

  return (
    [column, row]: Item,
    { added, removed }: GetCellContentOpts,
  ): GridCell => {
    const columnId = columns[column]?.id;
    const rowData = added.includes(row)
      ? undefined
      : orders[getDatagridRowDataIndex(row, removed)];

    if (!columnId || !rowData) {
      return readonlyTextCell("");
    }

    switch (columnId) {
      case "number":
        return readonlyTextCell(rowData.number);
      case "date":
        return getDateCellContent(rowData);
      case "customer":
        return getCustomerCellContent(rowData);
      case "payment":
        return getPaymentCellContent(intl, theme, rowData);
      case "status":
        return getStatusCellContent(intl, theme, rowData, economicsByOrderId);
      case "country":
        return getCountryCellContent(rowData);
      case "tracking":
        return getTrackingCellContent(
          intl,
          rowData,
          trackingByOrderId,
          trackingLoading,
          trackingHasError,
          trackingProviderError,
        );
      case "comments":
        return getCommentsCellContent(rowData);
      case "net":
        return getNetCellContent(rowData);
      case "total":
        return getTotalCellContent(rowData);
      case "margin":
        return getMarginCellContent(
          intl,
          rowData,
          economicsByOrderId,
          economicsLoading,
          economicsHasError,
        );
      case "procurement":
        return getProcurementCellContent(rowData, economicsByOrderId, economicsLoading);
      case "channel":
        return getChannelCellContent(rowData);
      default:
        return textCell("");
    }
  };
};

const COMMON_CELL_PROPS: Partial<GridCell> = { cursor: "pointer" };

function getDateCellContent(
  rowData: RelayToFlat<OrderListQuery["orders"]>[number],
) {
  return dateCell(rowData?.created, COMMON_CELL_PROPS);
}

export function getCustomerCellContent(
  rowData: RelayToFlat<OrderListQuery["orders"]>[number],
): TextCell {
  if (rowData?.billingAddress?.firstName && rowData?.billingAddress?.lastName) {
    return readonlyTextCell(
      `${rowData.billingAddress.firstName} ${rowData.billingAddress.lastName}`,
    );
  }

  if (rowData?.userEmail) {
    return readonlyTextCell(rowData.userEmail);
  }

  return readonlyTextCell("-");
}

const PACKED_STATUS: Record<PackedBoxStatus, [string, PillStatusType]> = {
  planned: ["Planned", "info"],
  sent: ["Prepared", "info"],
  at_hub: ["At intermediary", "attention"],
  at_prep: ["At US prep", "attention"],
  delivered: ["Delivered", "success"],
};

const ROUTE_SHORT: Record<string, string> = {
  UK_box: "UK",
  KZ_box: "Kazakhstan",
  KZ_single: "Kazakhstan",
  KZ_mp: "Kazakhstan",
  PL_box: "Poland",
  AM_box: "Armenia",
};

/**
 * Our own status for an order in a US box. Packed in Minsk it is "Prepared" (Saleor still says unfulfilled);
 * once the box reaches the intermediary Saleor fulfils it without a tracking number, shown as "Fulfilled via …"
 * so it is not taken for a parcel sent straight to the buyer.
 */
export function packedStatusLabel(
  status: OrderStatus,
  economics: OrderEconomicsSummary | undefined,
): [string, PillStatusType] | null {
  const box = economics?.shipment;

  if (!box) {
    return null;
  }

  const fulfilled = status === OrderStatus.FULFILLED || status === OrderStatus.PARTIALLY_FULFILLED;

  if (fulfilled && box.status !== "sent") {
    const route = ROUTE_SHORT[box.route ?? ""] ?? "route";
    const label = status === OrderStatus.FULFILLED ? "Fulfilled via" : "Partly via";

    return [`${label} ${route} · Box #${box.id}`, "route"];
  }

  if (status !== OrderStatus.UNFULFILLED && status !== OrderStatus.PARTIALLY_FULFILLED) {
    return null;
  }

  const [label, tone] = PACKED_STATUS[box.status] ?? PACKED_STATUS.sent;

  return [`${label} · Box #${box.id}`, tone];
}

function getStatusCellContent(
  intl: IntlShape,
  currentTheme: DefaultTheme,
  rowData: RelayToFlat<OrderListQuery["orders"]>[number],
  economicsByOrderId: Map<string, OrderEconomicsSummary> = new Map(),
) {
  const packed = packedStatusLabel(rowData.status, economicsByOrderId.get(rowData.id));

  if (packed) {
    return pillCell(packed[0], getStatusColor({ status: packed[1], currentTheme }), COMMON_CELL_PROPS);
  }

  const orderStatus = transformOrderStatus(rowData.status, intl);

  if (orderStatus) {
    const color = getStatusColor({
      status: orderStatus.status,
      currentTheme,
    });

    return pillCell(orderStatus.localized, color, COMMON_CELL_PROPS);
  }

  return readonlyTextCell("-");
}

export function getTrackingCellContent(
  intl: IntlShape,
  rowData: RelayToFlat<OrderListQuery["orders"]>[number],
  trackingByOrderId: Map<string, OrderTrackingSummary>,
  loading: boolean,
  hasError: boolean,
  providerError: boolean,
): GridCell {
  const state = getOrderTrackingCellState({
    summary: trackingByOrderId.get(rowData.id),
    loading,
    hasError,
    providerError,
    intl,
  });

  if (state.tone) {
    return statusCell(state.tone, state.label, COMMON_CELL_PROPS);
  }

  return readonlyTextCell(state.label);
}

export interface ProcurementCellDisplay {
  primaryText: string;
  secondaryText?: string;
  metaText?: string;
  progress?: ProcurementProgress | null;
  copyText: string;
}

const FRACTION_IN_HAND_RE = /^(\d+)\/(\d+)\s+in hand(?:\s*·\s*(.+))?$/i;
const PROBLEM_PREFIX_RE = /^problem(?:\s*·\s*(.+))?$/i;
const INLINE_FRACTION_RE = /(\d+)\/(\d+)\s+in hand/i;
const SHORT_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MP_SHORT_NAMES: Record<string, string> = {
  ozon: "Ozon",
  wildberries: "WB",
};

const formatShortIsoDate = (iso: string | null | undefined): string | null => {
  if (!iso || !/^\d{4}-\d{2}-\d{2}/.test(iso)) {
    return null;
  }

  const month = Number(iso.slice(5, 7));
  const day = Number(iso.slice(8, 10));

  if (!Number.isInteger(month) || month < 1 || month > 12 || !Number.isInteger(day) || day < 1 || day > 31) {
    return null;
  }

  return `${SHORT_MONTHS[month - 1]} ${day}`;
};

const formatProcurementMpMeta = (summary: OrderProcurementSummary): string | undefined => {
  const mp = summary.mp;

  if (!mp || summary.shipped || summary.status === "in_hand") {
    return undefined;
  }

  const mpLabel = (mp.sources ?? [])
    .map(src => MP_SHORT_NAMES[src] ?? src)
    .filter(Boolean)
    .join("+");
  const until = formatShortIsoDate(mp.pickupUntil);
  const eta = formatShortIsoDate(mp.etaTo);

  if (until) {
    return mpLabel ? `${mpLabel} · until ${until}` : `until ${until}`;
  }

  if ((mp.readyCount ?? 0) > 0 && summary.status !== "at_pickup") {
    const readyPart = `${mp.readyCount} at PVZ`;

    return mpLabel ? `${mpLabel} · ${readyPart}` : readyPart;
  }

  if (summary.status === "ordered" && mp.smolensk) {
    const parts = [mpLabel, "Smolensk", eta].filter(Boolean);

    return parts.join(" · ") || undefined;
  }

  if (eta) {
    return mpLabel ? `${mpLabel} · ${eta}` : eta;
  }

  if (mpLabel) {
    return mpLabel;
  }

  return undefined;
};

const shortenSecondaryStatus = (text: string | undefined): string | undefined =>
  text ? text.replace(/\bat the pickup point\b/i, "at pickup") : undefined;

export function parseProcurementCellDisplay(
  summary: OrderProcurementSummary,
): ProcurementCellDisplay {
  if (summary.shipped) {
    const primaryText = summary.lines > 1 ? "all in hand" : "in hand";

    return {
      primaryText,
      metaText: "shipped",
      progress: null,
      copyText: `${primaryText} · shipped`,
    };
  }

  if (summary.assumed) {
    return {
      primaryText: "in hand",
      metaText: "assumed",
      progress: null,
      copyText: "in hand (assumed)",
    };
  }

  const rawLabel = (summary.label ?? "").trim();
  const mpMeta = formatProcurementMpMeta(summary);
  const metaText = mpMeta ?? (summary.manual ? "manual" : undefined);

  const fractionMatch = rawLabel.match(FRACTION_IN_HAND_RE);

  if (fractionMatch) {
    const done = Number(fractionMatch[1]);
    const total = Number(fractionMatch[2]);
    const rest = shortenSecondaryStatus(fractionMatch[3]?.trim() || undefined);
    const baseText = rest ? `${done}/${total} in hand · ${rest}` : `${done}/${total} in hand`;

    return {
      primaryText: `${done}/${total} in hand`,
      secondaryText: rest,
      metaText,
      progress: Number.isFinite(done) && Number.isFinite(total) && total > 0 ? { done, total } : null,
      copyText: metaText ? `${baseText} · ${metaText}` : baseText,
    };
  }

  const problemMatch = rawLabel.match(PROBLEM_PREFIX_RE);

  if (problemMatch) {
    const rest = problemMatch[1]?.trim() || undefined;
    const inlineFraction = rest?.match(INLINE_FRACTION_RE);
    const progress = inlineFraction
      ? { done: Number(inlineFraction[1]), total: Number(inlineFraction[2]) }
      : null;
    const baseText = rest ? `problem · ${rest}` : "problem";

    return {
      primaryText: "problem",
      secondaryText: rest,
      metaText,
      progress: progress && progress.total > 0 ? progress : null,
      copyText: metaText ? `${baseText} · ${metaText}` : baseText,
    };
  }

  const primaryText = rawLabel || "-";

  return {
    primaryText,
    metaText,
    progress: null,
    copyText: metaText ? `${primaryText} · ${metaText}` : primaryText,
  };
}

export function getProcurementCellContent(
  rowData: RelayToFlat<OrderListQuery["orders"]>[number],
  economicsByOrderId: Map<string, OrderEconomicsSummary>,
  loading: boolean,
): GridCell {
  const rawSummary = economicsByOrderId.get(rowData.id)?.procurement;

  // Defensive UI guard: a fulfilled Saleor order is always physically in hand / shipped,
  // even while economics is still loading, missing, or carrying a pre-shipment mark.
  if (rowData.status === OrderStatus.FULFILLED) {
    const primaryText = (rawSummary?.lines ?? 1) > 1 ? "all in hand" : "in hand";

    return procurementCell(
      {
        status: "in_hand",
        primaryText,
        metaText: "shipped",
        progress: null,
        copyText: `${primaryText} · shipped`,
      },
      COMMON_CELL_PROPS,
    );
  }

  if (!rawSummary?.status) {
    return readonlyTextCell(loading && !economicsByOrderId.size ? "…" : "-");
  }

  // Never show a partially fulfilled order as completely shipped.
  const summary: OrderProcurementSummary =
    rowData.status === OrderStatus.PARTIALLY_FULFILLED && rawSummary.shipped
      ? { ...rawSummary, shipped: false }
      : rawSummary;

  const display = parseProcurementCellDisplay(summary);

  return procurementCell(
    {
      status: summary.status,
      primaryText: display.primaryText,
      secondaryText: display.secondaryText,
      metaText: display.metaText,
      progress: display.progress,
      copyText: display.copyText,
    },
    COMMON_CELL_PROPS,
  );
}

export function getMarginCellContent(
  intl: IntlShape,
  rowData: RelayToFlat<OrderListQuery["orders"]>[number],
  economicsByOrderId: Map<string, OrderEconomicsSummary>,
  loading: boolean,
  hasError: boolean,
): GridCell {
  const state = getOrderMarginCellState({
    summary: economicsByOrderId.get(rowData.id),
    loading,
    hasError,
    intl,
  });

  if (state.missingCost) {
    return marginCell(
      {
        variant: "missing",
        label: state.label,
        copyText: state.label,
      },
      COMMON_CELL_PROPS,
    );
  }

  if (state.tone && state.amountText && state.percentText) {
    return marginCell(
      {
        variant: "value",
        amount: state.amountText,
        percent: state.percentText,
        tone: state.tone,
        confirmed: Boolean(state.confirmed),
        copyText: state.label,
      },
      COMMON_CELL_PROPS,
    );
  }

  return readonlyTextCell(state.label);
}

export function getCountryCellContent(
  rowData: RelayToFlat<OrderListQuery["orders"]>[number],
): GridCell {
  const country =
    rowData?.shippingAddress?.country || rowData?.billingAddress?.country;

  if (!country?.country) {
    return readonlyTextCell("-");
  }

  const flag = getCountryFlagDataUri(country.code);

  return flag
    ? thumbnailCell(country.country, flag, COMMON_CELL_PROPS, {
        imageAspectRatio: 3 / 2,
      })
    : readonlyTextCell(country.country);
}

export function getCommentsCellContent(
  rowData: RelayToFlat<OrderListQuery["orders"]>[number],
): TextCell {
  const comment = rowData?.events
    ?.filter(
      (event) => event.type === "NOTE_ADDED" || event.type === "NOTE_UPDATED",
    )
    .sort(
      (first, second) =>
        Date.parse(second.date ?? "") - Date.parse(first.date ?? ""),
    )
    .find((event) => event.message?.trim())
    ?.message?.trim();

  return readonlyTextCell(comment || "-");
}

const higherPriorityChargeStatuses = [OrderChargeStatusEnum.OVERCHARGED];

export function getPaymentCellContent(
  intl: IntlShape,
  currentTheme: DefaultTheme,
  rowData: RelayToFlat<OrderListQuery["orders"]>[number],
) {
  if (higherPriorityChargeStatuses.includes(rowData.chargeStatus)) {
    const { localized, status } = transformChargedStatus(
      rowData.chargeStatus,
      intl,
    );

    const color = getStatusColor({
      status,
      currentTheme,
    });

    return pillCell(localized, color, COMMON_CELL_PROPS);
  }

  const paymentStatus = transformPaymentStatus(rowData.paymentStatus, intl);

  if (paymentStatus) {
    const color = getStatusColor({
      status: paymentStatus.status,
      currentTheme,
    });

    return pillCell(paymentStatus.localized, color, COMMON_CELL_PROPS);
  }

  return readonlyTextCell("-");
}

function getNetCellContent(
  rowData: RelayToFlat<OrderListQuery["orders"]>[number],
) {
  if (rowData?.subtotal?.net) {
    return moneyCell(
      rowData.subtotal.net.amount,
      rowData.subtotal.net.currency,
      COMMON_CELL_PROPS,
    );
  }

  return readonlyTextCell("-");
}

function getTotalCellContent(
  rowData: RelayToFlat<OrderListQuery["orders"]>[number],
) {
  if (rowData?.total?.gross) {
    return moneyCell(
      rowData.total.gross.amount,
      rowData.total.gross.currency,
      COMMON_CELL_PROPS,
    );
  }

  return readonlyTextCell("-");
}

function getChannelCellContent(
  rowData: RelayToFlat<OrderListQuery["orders"]>[number],
): TextCell {
  if (rowData?.channel?.name) {
    return readonlyTextCell(rowData.channel.name);
  }

  return readonlyTextCell("-");
}
