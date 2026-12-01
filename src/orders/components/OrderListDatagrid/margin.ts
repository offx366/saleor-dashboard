import { type DotStatus } from "@dashboard/components/StatusDot/StatusDot";
import { type IntlShape } from "react-intl";

import { marginMessages } from "./messages";
import { type OrderEconomicsSummary } from "./useOrderEconomicsSummaries";

// Net margin target for an order, and the line below which it needs attention.
export const MARGIN_TARGET = 0.4;
export const MARGIN_THIN = 0.35;

export interface OrderMarginCellState {
  label: string;
  tone?: DotStatus;
  amountText?: string;
  percentText?: string;
  confirmed?: boolean;
  missingCost?: boolean;
}

interface GetOrderMarginCellStateOptions {
  summary?: OrderEconomicsSummary;
  loading: boolean;
  hasError: boolean;
  intl: IntlShape;
}

// Confirmed = purchase cost checked live after the order and postage read from the Belpost receipt.
// Anything else is an estimate and is shown with "≈".
export const isConfirmedMargin = (summary: OrderEconomicsSummary): boolean =>
  summary.costStatus === "live" && summary.postageSource === "receipt";

const formatUsd = (amount: number): string =>
  `${amount < 0 ? "-" : ""}$${Math.abs(amount).toFixed(2)}`;

export const getOrderMarginCellState = ({
  summary,
  loading,
  hasError,
  intl,
}: GetOrderMarginCellStateOptions): OrderMarginCellState => {
  if (!summary) {
    if (loading) {
      return { label: intl.formatMessage(marginMessages.loading) };
    }

    return {
      label: hasError ? intl.formatMessage(marginMessages.unavailable) : "-",
    };
  }

  if (
    summary.costStatus === "missing" ||
    summary.costStatus === "partial" ||
    summary.net === null ||
    summary.margin === null
  ) {
    return {
      label: intl.formatMessage(marginMessages.noCost, {
        count: Math.max(1, summary.linesWithoutCost),
      }),
      tone: "warning",
      missingCost: true,
    };
  }

  const confirmed = isConfirmedMargin(summary);
  const formattedNet = formatUsd(summary.net);
  const percentText = `${Math.round(summary.margin * 100)}%`;
  const value = `${formattedNet} · ${percentText}`;
  const tone: DotStatus =
    summary.margin >= MARGIN_TARGET ? "success" : summary.margin >= MARGIN_THIN ? "warning" : "error";

  return {
    label: confirmed ? `${value} ✓` : `≈ ${value}`,
    tone,
    amountText: confirmed ? `${formattedNet} ✓` : `≈ ${formattedNet}`,
    percentText,
    confirmed,
  };
};
