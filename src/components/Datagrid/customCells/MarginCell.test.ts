import { marginCell } from "./cells";
import { marginCellRenderer } from "./MarginCell";

const createMockCtx = (withRoundRect = true) => {
  const texts: string[] = [];
  const ctx = {
    save: jest.fn(),
    restore: jest.fn(),
    beginPath: jest.fn(),
    closePath: jest.fn(),
    rect: jest.fn(),
    clip: jest.fn(),
    moveTo: jest.fn(),
    lineTo: jest.fn(),
    quadraticCurveTo: jest.fn(),
    fill: jest.fn(),
    stroke: jest.fn(),
    setLineDash: jest.fn(),
    fillText: jest.fn((text: string) => {
      texts.push(text);
    }),
    measureText: jest.fn((text: string) => ({ width: text.length * 7 })),
    ...(withRoundRect ? { roundRect: jest.fn() } : {}),
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 1,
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

describe("marginCellRenderer", () => {
  it("matches margin-cell and draws amount + percentage badge in light and dark themes", () => {
    const cell = marginCell({
      variant: "value",
      amount: "$73.81 ✓",
      percent: "80%",
      tone: "success",
      confirmed: true,
      copyText: "$73.81 · 80% ✓",
    });

    for (const currentTheme of ["defaultLight", "defaultDark"] as const) {
      const renderer = marginCellRenderer(currentTheme);

      expect(renderer.isMatch(cell)).toBe(true);

      const { ctx, texts, mock } = createMockCtx(true);
      const drawn = renderer.draw(
        {
          ctx,
          rect: { x: 0, y: 0, width: 190, height: 42 },
          theme: baseTheme,
        } as any,
        cell,
      );

      expect(drawn).toBe(true);
      expect(mock.clip).toHaveBeenCalled();
      expect(texts).toEqual(["$73.81 ✓", "80%"]);
    }
  });

  it("draws a dashed tag for missing purchase cost and supports contexts without roundRect", () => {
    const cell = marginCell({
      variant: "missing",
      label: "No purchase cost",
      copyText: "No purchase cost",
    });
    const renderer = marginCellRenderer("defaultLight");
    const { ctx, texts, mock } = createMockCtx(false);

    const drawn = renderer.draw(
      {
        ctx,
        rect: { x: 0, y: 0, width: 190, height: 42 },
        theme: baseTheme,
      } as any,
      cell,
    );

    expect(drawn).toBe(true);
    expect(mock.setLineDash).toHaveBeenCalledWith([3, 2]);
    expect(mock.quadraticCurveTo).toHaveBeenCalled();
    expect(texts).toEqual(["No purchase cost"]);
  });

  it("truncates amount cleanly with ellipsis when the column is very narrow", () => {
    const cell = marginCell({
      variant: "value",
      amount: "≈ -$1,234.56",
      percent: "-12%",
      tone: "error",
      confirmed: false,
      copyText: "≈ -$1,234.56 · -12%",
    });
    const renderer = marginCellRenderer("defaultLight");
    const { ctx, texts } = createMockCtx(true);

    renderer.draw(
      {
        ctx,
        rect: { x: 0, y: 0, width: 100, height: 42 },
        theme: baseTheme,
      } as any,
      cell,
    );

    expect(texts[texts.length - 1]).toBe("-12%");
    expect(texts[0]).toContain("…");
  });
});
