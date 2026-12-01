import { type OrderProcurementStatus } from "@dashboard/orders/components/OrderListDatagrid/useOrderEconomicsSummaries";

import { procurementCell } from "./cells";
import { procurementCellRenderer } from "./ProcurementCell";

const createMockCtx = (withRoundRect = true) => {
  const texts: string[] = [];
  const ctx = {
    save: jest.fn(),
    restore: jest.fn(),
    beginPath: jest.fn(),
    closePath: jest.fn(),
    rect: jest.fn(),
    strokeRect: jest.fn(),
    clip: jest.fn(),
    moveTo: jest.fn(),
    lineTo: jest.fn(),
    quadraticCurveTo: jest.fn(),
    arc: jest.fn(),
    fill: jest.fn(),
    stroke: jest.fn(),
    fillText: jest.fn((text: string) => {
      texts.push(text);
    }),
    measureText: jest.fn((text: string) => ({ width: text.length * 6.5 })),
    ...(withRoundRect ? { roundRect: jest.fn() } : {}),
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 1,
    lineCap: "butt",
    lineJoin: "miter",
    font: "",
  };

  return { ctx: ctx as unknown as CanvasRenderingContext2D, texts, mock: ctx };
};

const baseTheme = {
  cellHorizontalPadding: 8,
  fontFamily: "Inter, sans-serif",
  textDark: "#111827",
  textLight: "#6b7280",
};

describe("procurementCellRenderer", () => {
  const statuses: OrderProcurementStatus[] = [
    "in_hand",
    "at_pickup",
    "at_smolensk",
    "in_transit_hub",
    "ordered",
    "not_ordered",
    "problem",
  ];

  it("renders every procurement status cleanly in light and dark themes", () => {
    for (const currentTheme of ["defaultLight", "defaultDark"] as const) {
      const renderer = procurementCellRenderer(currentTheme);

      for (const status of statuses) {
        const cell = procurementCell({
          status,
          primaryText: status === "in_hand" ? "all in hand" : "3/4 in hand",
          secondaryText: status === "in_hand" ? undefined : `1 ${status}`,
          metaText: "manual",
          progress: status === "in_hand" ? null : { done: 3, total: 4 },
          copyText: "copy",
        });

        expect(renderer.isMatch(cell)).toBe(true);

        const { ctx, texts, mock } = createMockCtx(true);
        const drawn = renderer.draw(
          {
            ctx,
            rect: { x: 0, y: 0, width: 260, height: 42 },
            theme: baseTheme,
          } as any,
          cell,
        );

        expect(drawn).toBe(true);
        expect(mock.clip).toHaveBeenCalled();
        expect(texts.join("")).toContain(status === "in_hand" ? "all in hand" : "3/4 in hand");
      }
    }
  });

  it("supports contexts without roundRect and truncates long labels with ellipsis", () => {
    const cell = procurementCell({
      status: "ordered",
      primaryText: "16/27 in hand",
      secondaryText: "11 ordered",
      metaText: "manual",
      progress: { done: 16, total: 27 },
      copyText: "16/27 in hand · 11 ordered · manual",
    });
    const renderer = procurementCellRenderer("defaultLight");
    const { ctx, texts, mock } = createMockCtx(false);

    renderer.draw(
      {
        ctx,
        rect: { x: 0, y: 0, width: 170, height: 42 },
        theme: baseTheme,
      } as any,
      cell,
    );

    expect(mock.quadraticCurveTo).toHaveBeenCalled();
    expect(texts.join("")).toContain("…");
  });
});
