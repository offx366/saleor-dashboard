import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

import { type BoardOrder, type BoardUnit, type DestinationQuote } from "./api";
import { OrderCard } from "./OrderCard";

const quote: DestinationQuote = {
  automatic: true,
  selected: "prep",
  prep: { postage: 47.47, net: 92.12, margin: 0.4285 },
  direct: { postage: 47.71, net: 91.88, margin: 0.4273 },
};
const unit: BoardUnit = {
  route: "UK_box", status: "waiting", parcel_grams: 1460, cost: 67.33, shipment: null,
  skus: [], projectedQuote: quote, readyQuote: { ...quote, selected: "direct" },
};
const order: BoardOrder = {
  number: 877, store: "pharmacy", customer: "", orderId: "877", created: "", auto: true,
  status: "waiting", route: "UK_box", override: null, warning: null, notes: [], splitSuggestion: null,
  postage: 47.47, parcelGrams: 1460, units: [unit], unit, lines: [],
};

function renderOrder(value: BoardOrder) {
  return render(
    <MemoryRouter>
      <OrderCard order={value} busy={false} run={jest.fn()} lane={value.unit?.route ?? null} />
    </MemoryRouter>,
  );
}

it("shows the UK direction beside the order number, including after changing the estimate basis", () => {
  renderOrder(order);
  const badge = screen.getByLabelText("Selected delivery mode");

  expect(badge.parentElement).toContainElement(screen.getByText("#877"));
  expect(badge).toHaveTextContent("Selected · Via US prep Auto");
  fireEvent.change(screen.getByLabelText("Estimate"), { target: { value: "ready" } });
  expect(badge).toHaveTextContent("Selected · Direct to buyer Auto");
  expect(screen.queryByRole("link", { name: "Zonos" })).not.toBeInTheDocument();
});

it("uses the UK unit of a split order and identifies a manual choice", () => {
  renderOrder({ ...order, route: "KZ_box", dest: "direct",
    unit: { ...unit, projectedQuote: { ...quote, automatic: false, selected: "direct" } } });
  expect(screen.queryByRole("link", { name: "Zonos" })).not.toBeInTheDocument();
  expect(screen.getByLabelText("Selected delivery mode")).toHaveTextContent("Direct to buyer Manual");
});

it("keeps the customs action on a fixed Kazakhstan packet", () => {
  renderOrder({ ...order, unit: { ...unit, route: "KZ_single", projectedQuote: null, readyQuote: null } });
  expect(screen.getByRole("link", { name: "Zonos" })).toBeInTheDocument();
  expect(screen.getByLabelText("Selected delivery mode")).toHaveTextContent("Direct to buyer Fixed");
});
