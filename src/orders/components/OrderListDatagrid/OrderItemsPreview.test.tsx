import { render, screen } from "@testing-library/react";

import { OrderItemsPreview } from "./OrderItemsPreview";

describe("OrderItemsPreview", () => {
  it("shows the order's items with their photos and quantities", () => {
    render(
      <OrderItemsPreview
        number="799"
        customer="Liubov Sidorevich"
        lines={[
          { name: "Vetom 1.1 powder in a jar 500g", qty: 1, image: "https://example.com/a.png" },
          { name: "EM Kurunga Probiotic 60 Tablets", qty: 2, image: null },
        ]}
        x={100}
        y={100}
      />,
    );

    expect(screen.getByText("#799 · Liubov Sidorevich · 3 items")).toBeTruthy();
    expect(screen.getByAltText("Vetom 1.1 powder in a jar 500g")).toBeTruthy();
    expect(screen.getByText("× 2")).toBeTruthy();
  });

  it("shows nothing while the items are not loaded", () => {
    const { container } = render(<OrderItemsPreview number="1" lines={[]} x={0} y={0} />);

    expect(container.innerHTML).toBe("");
  });
});
