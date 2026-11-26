import { fireEvent, render, screen } from "@testing-library/react";

import { type CostBreakdown } from "./api";
import { BreakdownInfo } from "./Breakdown";

const breakdown: CostBreakdown = {
  route: "PL_box",
  boxGrams: 5207,
  sharedUsd: 118.18,
  items: [
    { label: "Europochta Minsk → Brest", usd: 3.05, detail: "1 × 9 BYN" },
    { label: "Courier Brest → InPost (Poland)", usd: 33.94, detail: "1 × 100 BYN" },
    { label: "Meest Poland → US prep", usd: 76.19, detail: "1 × $76.19 (5-10 kg)" },
    { label: "US prep: box received", usd: 5, detail: "" },
    { label: "US prep: relabel and ship each order", usd: 20, detail: "4 × $5" },
    { label: "Last labels to the buyers", usd: 24.92, detail: "4 labels" },
  ],
  orders: [
    {
      number: 774, grams: 1140, prepUsd: 5, lastUsd: 6.23, lastLabel: "Media Mail 3 lb (own label)",
      otherWay: "straight to the buyer",
      otherUsd: 44.25,
    },
  ],
  totalUsd: 163.1,
};

describe("BreakdownInfo", () => {
  it("shows every leg of the box while hovered", () => {
    render(<BreakdownInfo breakdown={breakdown} />);

    expect(screen.queryByRole("tooltip")).toBeNull();
    fireEvent.mouseEnter(screen.getByRole("button", { name: "What this postage is made of" }));

    const tooltip = screen.getByRole("tooltip");

    expect(tooltip.textContent).toContain("Meest Poland → US prep");
    expect(tooltip.textContent).toContain("1 × $76.19 (5-10 kg)");
    expect(tooltip.textContent).toContain("#774");
  });

  it("renders nothing without a breakdown", () => {
    const { container } = render(<BreakdownInfo breakdown={null} />);

    expect(container.innerHTML).toBe("");
  });

  it("tells what the way not taken would cost each order", () => {
    render(<BreakdownInfo breakdown={breakdown} />);
    fireEvent.mouseEnter(screen.getByRole("button", { name: "What this postage is made of" }));
    expect(screen.getByText("Straight to the buyer: $44.25 more for the box")).toBeTruthy();
  });
});
