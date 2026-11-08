import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

import { type Board, type BoardOrder, type KzPlan, setDest as realSetDest } from "./api";
import { KazakhstanPlan } from "./KazakhstanPlan";
import { whereNow } from "./utils";

jest.mock("./api", () => ({
  ...jest.requireActual("./api"),
  setDest: jest.fn(() => Promise.resolve({} as Board)),
}));

const setDest = realSetDest as jest.Mock;

const order = (number: number, margin: number): BoardOrder => ({
  number,
  orderId: `T3JkZXI6${number}`,
  store: "pharmacy",
  customer: `Buyer ${number}`,
  created: "2026-11-07T10:00:00+00:00",
  revenue: 100,
  net: margin * 100,
  margin,
  costStatus: "live",
  route: "KZ_mp",
  status: "waiting",
  override: null,
  auto: true,
  warning: null,
  notes: [],
  splitSuggestion: null,
  postage: 20,
  parcelGrams: 300,
  units: [],
  lines: [],
});

const plan: KzPlan = {
  orders: [
    {
      number: 853,
      route: "KZ_mp",
      status: "waiting",
      buying: "ordered",
      dest: "prep",
      chosen: null,
      fixed: false,
      grams: 225,
      costUsd: 17.93,
      otherUsd: 4.93,
      otherMargin: 0.4166,
      together: null,
    },
    {
      number: 784,
      route: "KZ_box",
      status: "ready",
      buying: "in_hand",
      dest: "direct",
      chosen: "direct",
      fixed: false,
      grams: 1249,
      costUsd: 74.25,
      otherUsd: null,
      otherMargin: null,
      together: null,
    },
  ],
  first: [{ label: "CDEK Minsk → Ust-Kamenogorsk", usd: 18, detail: "1 box (M)", side: "first" }],
  prep: {
    orders: 1,
    grams: 225,
    costUsd: 17.93,
    netUsd: 46.5,
    margin: 0.465,
    priced: 1,
    items: [
      { label: "Kazpost air parcel → US prep", usd: 82.04, detail: "1 × 2.38 kg", side: "prep" },
    ],
  },
  direct: {
    orders: 1,
    grams: 1249,
    costUsd: 74.25,
    netUsd: 30,
    margin: 0.3,
    priced: 1,
    items: [
      {
        label: "Alexander + Kazpost small packet straight to the buyer",
        usd: 74.25,
        detail: "",
        side: "direct",
      },
    ],
  },
  how: ["Alexander sends #784 straight to the buyer; the rest goes to the US prep"],
  totalUsd: 92.18,
  breakdown: {
    route: "KZ_box",
    boxGrams: 1774,
    sharedUsd: 18,
    items: [],
    orders: [],
    totalUsd: 92.18,
  },
};

const orders: Record<number, BoardOrder> = { 853: order(853, 0.465), 784: order(784, 0.3) };

const renderPlan = (
  run = jest.fn((action: () => Promise<Board>) => action().then(() => true)),
): ReturnType<typeof render> =>
  render(
    <MemoryRouter>
      <KazakhstanPlan plan={plan} orderOf={number => orders[number]} busy={false} run={run} />
    </MemoryRouter>,
  );

describe("KazakhstanPlan", () => {
  beforeEach(() => setDest.mockClear());

  it("shows the box to the prep and the straight orders with their postage and margins", () => {
    renderPlan();
    expect(screen.getByText("Box to my US prep")).toBeTruthy();
    expect(screen.getByText("Alexander → buyer directly")).toBeTruthy();
    expect(screen.getByText("Kazpost air parcel → US prep")).toBeTruthy();
    expect(screen.getByText("Straight: +$4.93 · ≈ 42%")).toBeTruthy();
    expect(screen.getByText(/CDEK Minsk → Ust-Kamenogorsk \$18\.00/)).toBeTruthy();
    expect(screen.getByText("net $77 · ≈ 38%")).toBeTruthy();
  });

  it("moves an order to the other side, and forgets a choice made by hand", () => {
    renderPlan();
    fireEvent.click(screen.getByText("→ Straight"));
    expect(setDest).toHaveBeenCalledWith([853], "direct");
    fireEvent.click(screen.getByTitle(/You chose this side/));
    expect(setDest).toHaveBeenCalledWith([784], null);
    fireEvent.click(screen.getByText("All to my prep"));
    expect(setDest).toHaveBeenCalledWith([853, 784], "prep");
  });

  it("says how each order reaches Alexander", () => {
    expect(whereNow(plan.orders[0])).toBe("Ozon/WB · ordered");
    expect(whereNow({ ...plan.orders[0], status: "ready" })).toBe("Ozon/WB · at Alexander's");
    expect(whereNow(plan.orders[1])).toBe("CDEK from Minsk · in hand");
  });
});
