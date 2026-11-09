import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

import {
  type Board,
  type BoardLine,
  type BoardOrder,
  changeShipment as realChange,
  type KzPlan,
  newParcel as realNewParcel,
  setDest as realSetDest,
} from "./api";
import { KazakhstanPlan } from "./KazakhstanPlan";
import { byStage, kzStage, kzStageName, whereNow } from "./utils";

jest.mock("./api", () => ({
  ...jest.requireActual("./api"),
  setDest: jest.fn(() => Promise.resolve({} as Board)),
  changeShipment: jest.fn(() => Promise.resolve({} as Board)),
  newParcel: jest.fn(() => Promise.resolve({} as Board)),
}));

const setDest = realSetDest as jest.Mock;
const changeShipment = realChange as jest.Mock;
const newParcel = realNewParcel as jest.Mock;

const line = (sku: string, name: string, qty: number): BoardLine => ({
  sku,
  name,
  qty,
  status: "waiting",
  eta: null,
  route: null,
  shipment: null,
  kind: "medicine",
  liquid: false,
  drops: false,
  spray: false,
  flammable: false,
  grams: 100,
  image: `https://media.example/thumbnails/${sku}/256/`,
  procurement: { status: "ordered", auto: "ordered", manual: false, assumed: false, covered: 0 },
});

const order = (number: number, margin: number, lines: BoardLine[] = []): BoardOrder => ({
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
  lines,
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
      own: { route: "UK_box", label: "UK box", deltaUsd: 3.56 },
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
  ways: [
    {
      key: "now",
      totalUsd: 92.18,
      deltaUsd: 0,
      direct: [784],
      prep: 1,
      netUsd: 76.5,
      margin: 0.383,
    },
    {
      key: "prep",
      totalUsd: 80,
      deltaUsd: -12.18,
      direct: [],
      prep: 2,
      netUsd: 88.68,
      margin: 0.4434,
    },
    {
      key: "straight",
      totalUsd: 97.11,
      deltaUsd: 4.93,
      direct: [784, 853],
      prep: 0,
      netUsd: 71.57,
      margin: 0.3579,
    },
    {
      key: "cheapest",
      totalUsd: 80,
      deltaUsd: -12.18,
      direct: [],
      prep: 2,
      netUsd: 88.68,
      margin: 0.4434,
    },
  ],
  movedUsd: 3.56,
  boxes: [
    {
      id: 12,
      status: "planned",
      note: "Alexander's parcel",
      tracking: null,
      orders: 2,
      grams: 900,
      shippedAt: "2026-11-09T08:00:00+00:00",
      numbers: [890, 891],
      fromMinsk: 0,
      direct: [],
      costUsd: 30,
      netUsd: 50,
      margin: 0.4,
      straightSavingUsd: 20,
      waiting: [891],
      joinSavingUsd: 0,
      addable: [853, 784],
    },
  ],
  breakdown: {
    route: "KZ_box",
    boxGrams: 1774,
    sharedUsd: 18,
    items: [],
    orders: [],
    totalUsd: 92.18,
  },
};

const orders: Record<number, BoardOrder> = {
  853: order(853, 0.465, [
    line("a1", "Fatzorb Fat Burner Capsules, 36 pcs", 1),
    line("a2", "Prostate Pills (10)", 2),
    line("a3", "Vigantolvit D3 2000 IU", 1),
  ]),
  784: order(784, 0.3, [line("b1", "Stone Oil with Beaver Castoreum", 2)]),
};

const renderPlan = (
  run = jest.fn((action: () => Promise<Board>) => action().then(() => true)),
): ReturnType<typeof render> =>
  render(
    <MemoryRouter>
      <KazakhstanPlan plan={plan} orderOf={number => orders[number]} busy={false} run={run} />
    </MemoryRouter>,
  );

describe("KazakhstanPlan", () => {
  beforeEach(() => jest.clearAllMocks());

  it("shows each side with its cost legs, totals and the cards with photos and items", () => {
    renderPlan();
    expect(screen.getAllByText("To my US prep").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Alexander → buyer directly").length).toBeGreaterThan(0);
    expect(screen.getByText("Kazpost air parcel → US prep")).toBeTruthy();
    expect(screen.getByText("Straight: +$4.93 → 42%")).toBeTruthy();
    expect(screen.getByText("CDEK Minsk → Ust-Kamenogorsk")).toBeTruthy();
    expect(screen.getByText("$77")).toBeTruthy();
    expect(screen.getByText("38% margin")).toBeTruthy();
    expect(screen.getByAltText("Fatzorb Fat Burner Capsules, 36 pcs")).toBeTruthy();
    expect(screen.getByText("Fatzorb Fat Burner Capsules · Prostate Pills ×2")).toBeTruthy();
    expect(screen.getByText("+1 more")).toBeTruthy();
    expect(screen.getByText("In hand in Minsk")).toBeTruthy();
    expect(
      screen.getByText("Alexander sends #784 straight to the buyer; the rest goes to the US prep"),
    ).toBeTruthy();
  });

  it("opens the items of a card with their buying status", () => {
    renderPlan();
    fireEvent.click(screen.getByText("+1 more"));
    expect(screen.getAllByLabelText(/Buying status of/).length).toBe(3);
  });

  it("filters the cards by buying stage", () => {
    renderPlan();
    fireEvent.click(screen.getByText(/^In hand 1$/));
    // The cards only: the list of orders moved here by hand stays.
    expect(screen.queryByText("#853", { selector: "span" })).toBeNull();
    expect(screen.getByText("#784", { selector: "span" })).toBeTruthy();
    expect(screen.getByText("1 order(s) hidden by the filter")).toBeTruthy();
  });

  it("moves an order to the other side, and forgets a choice made by hand", () => {
    renderPlan();
    fireEvent.click(screen.getByText("→ Straight"));
    expect(setDest).toHaveBeenCalledWith([853], "direct");
    fireEvent.click(screen.getByTitle(/You chose this side/));
    expect(setDest).toHaveBeenCalledWith([784], null);
  });

  it("puts an order in one of Alexander's parcels, or starts a new one with it", () => {
    renderPlan();
    fireEvent.change(screen.getByLabelText("Parcel for order #853"), { target: { value: "12" } });
    expect(changeShipment).toHaveBeenCalledWith(12, { add: [853] });
    fireEvent.change(screen.getByLabelText("Parcel for order #784"), { target: { value: "new" } });
    expect(newParcel).toHaveBeenCalledWith("KZ_box", [784]); // from Minsk: a Kazakhstan box
    expect(screen.getAllByText("Box #12 · Planned · forming (2)").length).toBe(2);
  });

  it("tags an order moved here by hand with the route it would take on its own", () => {
    renderPlan();
    expect(screen.getByText("↩ UK box +$3.56")).toBeTruthy();
  });

  it("says how each order reaches Alexander and how far its buying is", () => {
    expect(whereNow(plan.orders[0])).toBe("Ozon/WB · ordered");
    expect(whereNow({ ...plan.orders[0], status: "ready" })).toBe("Ozon/WB · at Alexander's");
    expect(whereNow(plan.orders[1])).toBe("CDEK from Minsk · in hand");
    expect(kzStage(plan.orders[0])).toBe("ordered");
    expect(kzStage({ ...plan.orders[0], status: "ready" })).toBe("in_hand");
    expect(kzStageName("in_hand", "KZ_mp")).toBe("At Alexander's");
    expect(kzStageName("not_ordered", "KZ_mp")).toBe("Not bought yet");
    expect(byStage(plan.orders).map(row => row.number)).toEqual([784, 853]);
  });
});
