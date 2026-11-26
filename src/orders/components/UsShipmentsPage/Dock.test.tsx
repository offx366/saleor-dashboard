import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

import { type Board, type BoardOrder, type BoxQuote, createShipment as realCreate } from "./api";
import { type DraftBox } from "./boxes";
import { BoxPanel } from "./Dock";

jest.mock("./api", () => ({
  ...jest.requireActual("./api"),
  createShipment: jest.fn(() => Promise.resolve({} as Board)),
}));

const createShipment = realCreate as jest.Mock;

const order = (number: number, waiting = false): BoardOrder =>
  ({
    number,
    orderId: `o${number}`,
    store: "pharmacy",
    customer: "",
    created: "2026-11-10",
    route: "KZ_mp",
    status: waiting ? "waiting" : "ready",
    override: null,
    auto: true,
    warning: null,
    notes: [],
    splitSuggestion: null,
    postage: 20,
    parcelGrams: 150,
    units: [],
    lines: [],
  }) as unknown as BoardOrder;

const box = {
  id: "b1",
  route: "KZ_box",
  name: "Kazakhstan box 1",
  orders: [875, 879, 841],
  grams: 1400,
} as DraftBox;

const panel = (onSent = jest.fn(), quote: BoxQuote | null = null) => {
  const run = jest.fn((action: () => Promise<Board>) => action().then(() => true));

  render(
    <MemoryRouter>
      <BoxPanel
        box={box}
        orders={[order(875), order(879), order(841, true)]}
        quote={quote}
        hints={false}
        active={false}
        busy={false}
        run={run}
        onActivate={jest.fn()}
        onRemoveOrder={jest.fn()}
        onWeigh={jest.fn()}
        onSplit={jest.fn()}
        onMove={jest.fn()}
        onAdd={jest.fn()}
        onDelete={jest.fn()}
        onSent={onSent}
        onDrop={jest.fn()}
      />
    </MemoryRouter>,
  );

  return run;
};

describe("BoxPanel: orders still waiting", () => {
  beforeEach(() => jest.clearAllMocks());

  it("sends every order, the waiting ones too, when their goods are collected today", async () => {
    const onSent = jest.fn();

    panel(onSent);
    fireEvent.click(screen.getByText("Send all 3…"));
    expect(screen.getByText(/#841 still wait for goods: they leave with the box/)).toBeTruthy();
    fireEvent.click(screen.getByText("Mark 3 order(s) as sent in Kazakhstan box 1"));
    await screen.findByText("Send all 3…");
    expect(createShipment).toHaveBeenCalledWith(
      expect.objectContaining({
        orderNumbers: [875, 879, 841],
        includeWaiting: true,
        boxGrams: 1400,
        status: "at_hub",
      }),
    );
    expect(onSent).toHaveBeenCalled();
  });

  it("still sends only the orders in hand when asked", () => {
    panel();
    fireEvent.click(screen.getByText("Send the 2 in hand…"));
    fireEvent.click(
      screen.getByText("Mark 2 order(s) as sent in Kazakhstan box 1 (1 waiting stay)"),
    );
    expect(createShipment).toHaveBeenCalledWith(
      expect.objectContaining({ orderNumbers: [875, 879], includeWaiting: false, boxGrams: null }),
    );
  });
});

it("separates delivery, profit, and the effect of packing an additional order", () => {
  const row = {
    postNow: 50,
    postInBox: 61.2,
    revenue: 57,
    netInBox: -31.39,
    marginInBox: -0.5507,
    costMissing: false,
  };
  panel(jest.fn(), {
    route: "KZ_box",
    orders: { 875: 61.2, 879: 58, 841: 57.93 },
    details: { 875: row, 879: { ...row, netInBox: 40.45 }, 841: { ...row, netInBox: 29.26 } },
    totalUsd: 177.13,
    straightUsd: 204.69,
    boxGrams: 1400,
    weighed: true,
    goodsUsd: 318,
    revenueUsd: 393,
    netUsd: 38.32,
    margin: 0.0975,
    cdekBoxes: 1,
    ordersWithoutCost: [],
    tier: null,
    adds: [
      {
        order: 922,
        customer: "",
        grams: 100,
        waiting: true,
        extraUsd: 10.19,
        perOrderNow: 59.04,
        perOrderAfter: 46.83,
        saving: 36.63,
      },
    ],
  });

  expect(screen.getByText("$177.13")).toBeInTheDocument();
  expect(screen.getByText("$38.32")).toBeInTheDocument();
  expect(screen.getByText("$204.69")).toBeInTheDocument();
  expect(screen.getByText("Box plan saves $27.56 (13%)")).toBeInTheDocument();
  expect(screen.getByRole("table", { name: "Box order finances" })).toHaveTextContent("-$31.39");
  fireEvent.click(screen.getByRole("button", { name: "Packing options (1)" }));
  expect(screen.getByText("$187.32 (+$10.19)")).toBeInTheDocument();
  expect(screen.getByText("$46.83 (was $59.04)")).toBeInTheDocument();
});
