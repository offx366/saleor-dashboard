import { type DotStatus } from "@dashboard/components/StatusDot/StatusDot";
import { getStatusColor } from "@dashboard/misc";
import {
  type CustomCell,
  type CustomRenderer,
  getMiddleCenterBias,
  GridCellKind,
} from "@glideapps/glide-data-grid";
import { type DefaultTheme } from "@saleor/macaw-ui-next";

export type MarginCellData =
  | {
      readonly kind: "margin-cell";
      readonly variant: "value";
      readonly amount: string;
      readonly percent: string;
      readonly tone: DotStatus;
      readonly confirmed: boolean;
    }
  | {
      readonly kind: "margin-cell";
      readonly variant: "missing";
      readonly label: string;
    };

export type MarginCell = CustomCell<MarginCellData>;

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

export const marginCellRenderer = (
  currentTheme: DefaultTheme,
): CustomRenderer<MarginCell> => ({
  kind: GridCellKind.Custom,
  isMatch: (cell): cell is MarginCell => (cell.data as MarginCellData)?.kind === "margin-cell",
  draw: (args, cell) => {
    const { rect, ctx, theme } = args;
    const { x, y, width, height } = rect;
    const padding = theme.cellHorizontalPadding ?? 8;
    const centerY = y + height / 2;
    const availableWidth = Math.max(0, width - padding * 2);

    if (availableWidth <= 0) {
      return true;
    }

    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, width, height);
    ctx.clip();

    if (cell.data.variant === "missing") {
      const color = getStatusColor({ status: "warning", currentTheme });
      const font = `500 11.5px ${theme.fontFamily}`;

      ctx.font = font;

      const padX = 7;
      const tagHeight = 20;
      const text = truncateText(ctx, cell.data.label, availableWidth - padX * 2);

      if (text) {
        const textWidth = ctx.measureText(text).width;
        const tagWidth = Math.min(availableWidth, textWidth + padX * 2);
        const tagX = x + padding;
        const tagY = centerY - tagHeight / 2;

        drawRoundedRect(ctx, tagX + 0.5, tagY + 0.5, tagWidth - 1, tagHeight - 1, 6);
        ctx.fillStyle = color.base;
        ctx.fill();
        ctx.setLineDash([3, 2]);
        ctx.strokeStyle = color.border;
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.fillStyle = color.text;
        ctx.fillText(text, tagX + padX, centerY + getMiddleCenterBias(ctx, font));
      }

      ctx.restore();

      return true;
    }

    const { amount, percent, tone, confirmed } = cell.data;
    const badgeColor = getStatusColor({ status: tone, currentTheme });
    const amountFont = `${confirmed ? "600" : "500"} 13px ${theme.fontFamily}`;
    const badgeFont = `600 11.5px ${theme.fontFamily}`;
    const badgePadX = 6;
    const badgeHeight = 20;
    const badgeMinWidth = 36;
    const gap = 8;

    ctx.font = badgeFont;

    const percentWidth = ctx.measureText(percent).width;
    const badgeWidth = Math.max(badgeMinWidth, percentWidth + badgePadX * 2);

    ctx.font = amountFont;

    const maxAmountWidth = Math.max(0, availableWidth - badgeWidth - gap);
    const amountDisplay = truncateText(ctx, amount, maxAmountWidth);
    const amountWidth = amountDisplay ? ctx.measureText(amountDisplay).width : 0;

    if (amountDisplay) {
      ctx.fillStyle = theme.textDark;
      ctx.fillText(amountDisplay, x + padding, centerY + getMiddleCenterBias(ctx, amountFont));
    }

    const badgeX = x + padding + (amountDisplay ? amountWidth + gap : 0);
    const badgeY = centerY - badgeHeight / 2;

    if (badgeX + badgeWidth <= x + width - padding + 1) {
      drawRoundedRect(ctx, badgeX + 0.5, badgeY + 0.5, badgeWidth - 1, badgeHeight - 1, 6);
      ctx.fillStyle = badgeColor.base;
      ctx.fill();
      ctx.strokeStyle = badgeColor.border;
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.font = badgeFont;
      ctx.fillStyle = badgeColor.text;

      const centeredTextX = badgeX + (badgeWidth - percentWidth) / 2;

      ctx.fillText(percent, centeredTextX, centerY + getMiddleCenterBias(ctx, badgeFont));
    }

    ctx.restore();

    return true;
  },
});
