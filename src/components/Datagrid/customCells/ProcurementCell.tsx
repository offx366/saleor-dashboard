import { getStatusColor, type PillStatusType } from "@dashboard/misc";
import { type OrderProcurementStatus } from "@dashboard/orders/components/OrderListDatagrid/useOrderEconomicsSummaries";
import {
  type CustomCell,
  type CustomRenderer,
  getMiddleCenterBias,
  GridCellKind,
} from "@glideapps/glide-data-grid";
import { type DefaultTheme } from "@saleor/macaw-ui-next";

export interface ProcurementProgress {
  readonly done: number;
  readonly total: number;
}

export interface ProcurementCellData {
  readonly kind: "procurement-cell";
  readonly status: OrderProcurementStatus;
  readonly primaryText: string;
  readonly secondaryText?: string;
  readonly metaText?: string;
  readonly progress?: ProcurementProgress | null;
}

export type ProcurementCell = CustomCell<ProcurementCellData>;

const STATUS_PILL_MAP: Record<OrderProcurementStatus, PillStatusType> = {
  in_hand: "success",
  at_pickup: "info",
  at_smolensk: "route",
  in_transit_hub: "info",
  ordered: "warning",
  not_ordered: "error",
  problem: "error",
};

const drawRoundedRect = (
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) => {
  const radius = Math.min(r, w / 2, h / 2);

  ctx.beginPath();

  if (typeof ctx.roundRect === "function") {
    ctx.roundRect(x, y, w, h, radius);

    return;
  }

  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
};

const drawStatusIconBadge = (
  ctx: CanvasRenderingContext2D,
  status: OrderProcurementStatus,
  x: number,
  y: number,
  size: number,
  color: { base: string; border: string; text: string },
) => {
  const cx = x + size / 2;
  const cy = y + size / 2;
  const isProblem = status === "problem";

  drawRoundedRect(ctx, x + 0.5, y + 0.5, size - 1, size - 1, 5);
  ctx.fillStyle = isProblem ? color.text : color.base;
  ctx.fill();
  ctx.strokeStyle = isProblem ? color.text : color.border;
  ctx.lineWidth = 1;
  ctx.stroke();

  const glyphColor = isProblem ? color.base : color.text;

  ctx.strokeStyle = glyphColor;
  ctx.fillStyle = glyphColor;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  switch (status) {
    case "in_hand": {
      // Crisp checkmark
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(cx - 4, cy + 0.3);
      ctx.lineTo(cx - 1.2, cy + 3.1);
      ctx.lineTo(cx + 4.3, cy - 3);
      ctx.stroke();
      break;
    }
    case "at_pickup": {
      // Compact parcel box outline + top flap seam
      ctx.lineWidth = 1.4;
      ctx.strokeRect(cx - 4, cy - 3.5, 8, 7);
      ctx.beginPath();
      ctx.moveTo(cx - 4, cy - 0.8);
      ctx.lineTo(cx + 4, cy - 0.8);
      ctx.moveTo(cx, cy - 3.5);
      ctx.lineTo(cx, cy - 0.8);
      ctx.stroke();
      break;
    }
    case "at_smolensk": {
      // Compact regional hub warehouse roof + base
      ctx.lineWidth = 1.45;
      ctx.beginPath();
      ctx.moveTo(cx - 4.3, cy - 0.4);
      ctx.lineTo(cx, cy - 4);
      ctx.lineTo(cx + 4.3, cy - 0.4);
      ctx.stroke();
      ctx.strokeRect(cx - 3.2, cy - 0.4, 6.4, 4.2);
      break;
    }
    case "in_transit_hub": {
      // Compact rightward transfer arrow (Smolensk -> BY)
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(cx - 4, cy);
      ctx.lineTo(cx + 3.8, cy);
      ctx.moveTo(cx + 1, cy - 2.9);
      ctx.lineTo(cx + 3.9, cy);
      ctx.lineTo(cx + 1, cy + 2.9);
      ctx.stroke();
      break;
    }
    case "ordered": {
      // Clock face + hands (waiting / in transit from supplier)
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(cx, cy, 4.5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx, cy - 2.3);
      ctx.lineTo(cx, cy);
      ctx.lineTo(cx + 2, cy + 1.1);
      ctx.stroke();
      break;
    }
    case "not_ordered": {
      // Bold exclamation mark (action needed)
      ctx.lineWidth = 1.9;
      ctx.beginPath();
      ctx.moveTo(cx, cy - 3.8);
      ctx.lineTo(cx, cy + 0.7);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx, cy + 3.5, 1.05, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case "problem": {
      // High-contrast X cross
      ctx.lineWidth = 1.9;
      ctx.beginPath();
      ctx.moveTo(cx - 3.3, cy - 3.3);
      ctx.lineTo(cx + 3.3, cy + 3.3);
      ctx.moveTo(cx + 3.3, cy - 3.3);
      ctx.lineTo(cx - 3.3, cy + 3.3);
      ctx.stroke();
      break;
    }
  }
};

const truncateText = (
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string => {
  if (maxWidth <= 0) {
    return "";
  }

  if (ctx.measureText(text).width <= maxWidth) {
    return text;
  }

  const ellipsis = "…";
  const ellipsisWidth = ctx.measureText(ellipsis).width;

  if (ellipsisWidth >= maxWidth) {
    return "";
  }

  let end = text.length;

  while (end > 0 && ctx.measureText(text.slice(0, end)).width + ellipsisWidth > maxWidth) {
    end -= 1;
  }

  return `${text.slice(0, end).trimEnd()}${ellipsis}`;
};

interface TextSegment {
  readonly text: string;
  readonly font: string;
  readonly color: string;
}

export const procurementCellRenderer = (
  currentTheme: DefaultTheme,
): CustomRenderer<ProcurementCell> => ({
  kind: GridCellKind.Custom,
  isMatch: (cell): cell is ProcurementCell =>
    (cell.data as ProcurementCellData)?.kind === "procurement-cell",
  draw: (args, cell) => {
    const { rect, ctx, theme } = args;
    const { x, y, width, height } = rect;
    const padding = theme.cellHorizontalPadding ?? 8;
    const centerY = y + height / 2;
    const rightLimit = x + width - padding;

    if (rightLimit <= x + padding) {
      return true;
    }

    const { status, primaryText, secondaryText, metaText, progress } = cell.data;
    const statusColor = getStatusColor({
      status: STATUS_PILL_MAP[status] ?? "neutral",
      currentTheme,
    });
    const successColor = getStatusColor({ status: "success", currentTheme });
    const badgeSize = 18;
    let cursorX = x + padding;

    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, width, height);
    ctx.clip();

    drawStatusIconBadge(ctx, status, cursorX, centerY - badgeSize / 2, badgeSize, statusColor);
    cursorX += badgeSize + 7;

    // Show a compact progress track for partial multi-line orders (e.g. 3/4 or 16/27 in hand)
    if (progress && progress.total > 1 && progress.done < progress.total && cursorX + 26 < rightLimit) {
      const barWidth = 24;
      const barHeight = 5;
      const barY = centerY - barHeight / 2;
      const ratio = Math.max(0, Math.min(1, progress.done / progress.total));

      drawRoundedRect(ctx, cursorX, barY, barWidth, barHeight, 2.5);
      ctx.fillStyle =
        currentTheme === "defaultDark" ? "rgba(255, 255, 255, 0.14)" : "rgba(15, 23, 42, 0.10)";
      ctx.fill();

      if (ratio > 0) {
        const fillWidth = Math.max(4, Math.round(barWidth * ratio));

        drawRoundedRect(ctx, cursorX, barY, Math.min(barWidth, fillWidth), barHeight, 2.5);
        ctx.fillStyle = successColor.text;
        ctx.fill();
      }

      cursorX += barWidth + 7;
    }

    const primaryFont = `600 12.5px ${theme.fontFamily}`;
    const secondaryFont = `500 12.5px ${theme.fontFamily}`;
    const metaFont = `400 11.5px ${theme.fontFamily}`;
    const primaryColor =
      status === "not_ordered" ||
      status === "problem" ||
      status === "in_hand" ||
      status === "at_pickup" ||
      status === "at_smolensk" ||
      status === "in_transit_hub"
        ? statusColor.text
        : theme.textDark;
    const secondaryColor = status === "not_ordered" ? statusColor.text : theme.textDark;

    const segments: TextSegment[] = [{ text: primaryText, font: primaryFont, color: primaryColor }];

    if (secondaryText) {
      segments.push({ text: " · ", font: secondaryFont, color: theme.textLight });
      segments.push({ text: secondaryText, font: secondaryFont, color: secondaryColor });
    }

    if (metaText) {
      segments.push({ text: " · ", font: metaFont, color: theme.textLight });
      segments.push({ text: metaText, font: metaFont, color: theme.textLight });
    }

    for (const segment of segments) {
      const remaining = rightLimit - cursorX;

      if (remaining <= 4) {
        break;
      }

      ctx.font = segment.font;

      const fullWidth = ctx.measureText(segment.text).width;

      if (fullWidth <= remaining) {
        ctx.fillStyle = segment.color;
        ctx.fillText(segment.text, cursorX, centerY + getMiddleCenterBias(ctx, segment.font));
        cursorX += fullWidth;
      } else {
        const clipped = truncateText(ctx, segment.text, remaining);

        if (clipped) {
          ctx.fillStyle = segment.color;
          ctx.fillText(clipped, cursorX, centerY + getMiddleCenterBias(ctx, segment.font));
        }

        break;
      }
    }

    ctx.restore();

    return true;
  },
});
