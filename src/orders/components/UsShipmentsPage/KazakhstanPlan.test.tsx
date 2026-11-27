import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

import {
  type Board,
  type BoardLine,
  type BoardOrder,
  type BoxQuote,
  type DestinationQuote,
  type KzPlan,
  setDest as realSetDest,
} from "./api";
import { KazakhstanPlan } from "./KazakhstanPlan";
import { byStage, kzStage, kzStageName, whereNow } from "./utils";

jest.mock("./api", () => ({
  ...jest.requireActual("./api"),
  setDest: jest.fn(() => Promise.resolve({} as Board)),
}));

const setDest = realSetDest as jest.Mock;
const onPick = jest.fn();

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
  boxes: [],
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
  quotedOrders: Record<number, number> = { 784: 40.12, 900: 10 },
  overrides: Record<number, BoardOrder> = {},
): ReturnType<typeof render> =>
  render(
    <MemoryRouter>
      <KazakhstanPlan
        plan={plan}
        orderOf={number => overrides[number] ?? orders[number]}
        busy={false}
        run={run}
        drafts={[{ id: "KZ_box-1", route: "KZ_box", name: "Kazakhstan box 1", orders: [784, 900] }]}
        quotes={{
          "KZ_box-1": {
            route: "KZ_box",
            orders: quotedOrders,
            details: {
              784: {
                postNow: 65.04,
                postInBox: 40.12,
                revenue: 100,
                netInBox: 55,
                marginInBox: 0.549,
                costMissing: false,
              },
            },
          } as unknown as BoxQuote,
        }}
        onPick={onPick}
      />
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

  it("shows both destinations immediately and keeps the chosen route while switching estimate inputs", () => {
    // Arrange
    const projectedQuote: DestinationQuote = {
      selected: "prep",
      automatic: true,
      prep: { postage: 17.93, net: 46.5, margin: 0.465 },
      direct: { postage: 22.56, net: 41.66, margin: 0.4166 },
    };
    const readyQuote: DestinationQuote = {
      ...projectedQuote,
      selected: "direct",
      prep: { postage: 37, net: 27.43, margin: 0.2743 },
    };

    // Act
    renderPlan(undefined, undefined, {
      853: {
        ...orders[853],
        units: [
          {
            route: "KZ_mp",
            skus: ["a1", "a2", "a3"],
            parcel_grams: 225,
            status: "waiting",
            cost: 17.93,
            shipment: null,
            projectedQuote,
            readyQuote,
          },
        ],
      },
    });

    // Assert
    const table = within(screen.getByRole("table", { name: "Estimated delivery costs and order profit" }));

    expect(table.getByRole("row", { name: /Via US prep/ })).toHaveTextContent("$17.93$46.5046.5%");
    expect(table.getByRole("row", { name: /Direct to buyer/ })).toHaveTextContent("$22.56$41.6641.7%");
    expect(screen.getByText("Selected · Via US prep")).toBeVisible();
    expect(screen.queryByText("Straight: +$4.93 → 42%")).not.toBeInTheDocument();

    fireEvent.change(screen.getByRole("combobox", { name: "Estimate" }), {
      target: { value: "ready" },
    });

    const prepRow = table.getByRole("row", { name: /Via US prep/ });

    expect(prepRow).toHaveTextContent("$37.00$27.4327.4%");
    expect(within(prepRow).getByLabelText("Selected route")).toBeVisible();
    expect(setDest).not.toHaveBeenCalled();
  });

  it("filters the cards by buying stage", () => {
    renderPlan();
    fireEvent.click(screen.getByText(/^In hand 1$/));
    // The cards only: the list of orders moved here by hand stays.
    expect(screen.queryByLabelText("Box for order #853")).toBeNull();
    expect(screen.getByLabelText("Box for order #784")).toBeTruthy();
    expect(screen.getByText("1 order(s) hidden by the filter")).toBeTruthy();
  });

  it("moves an order to the other side, and forgets a choice made by hand", () => {
    renderPlan();
    fireEvent.click(screen.getByText("→ Straight"));
    expect(setDest).toHaveBeenCalledWith([853], "direct");
    fireEvent.click(screen.getByTitle(/You chose this side/));
    expect(setDest).toHaveBeenCalledWith([784], null);
  });

  it("shows the box each card is in and puts it in another, a new one or none", () => {
    renderPlan();
    expect((screen.getByLabelText("Box for order #784") as HTMLSelectElement).value).toBe(
      "KZ_box-1",
    );
    expect((screen.getByLabelText("Box for order #853") as HTMLSelectElement).value).toBe("");
    fireEvent.change(screen.getByLabelText("Box for order #853"), {
      target: { value: "KZ_box-1" },
    });
    expect(onPick).toHaveBeenCalledWith(expect.objectContaining({ number: 853 }), "KZ_box-1");
    fireEvent.change(screen.getByLabelText("Box for order #784"), { target: { value: "" } });
    expect(onPick).toHaveBeenCalledWith(expect.objectContaining({ number: 784 }), "");
    expect(screen.getAllByText("Kazakhstan box 1 (2)").length).toBe(2);
    expect(screen.getByTitle("Margin in Kazakhstan box 1")).toHaveTextContent("54.9%");
    expect(screen.getByText("Estimate for Kazakhstan box 1")).toBeInTheDocument();
    expect(screen.getByText("$40.12")).toBeInTheDocument();
    expect(screen.getByText("$55.00")).toBeInTheDocument();
    expect(screen.queryByText("≈ 30%")).not.toBeInTheDocument();
    expect(screen.queryByText("$74.25", { selector: "span > b" })).not.toBeInTheDocument();
  });

  it("waits for the box estimate when another order was replaced", () => {
    renderPlan(undefined, { 784: 40.12, 901: 10 });
    expect(screen.getByTitle("Margin in Kazakhstan box 1")).toHaveTextContent("Margin pending");
    expect(screen.getByText("Calculating Kazakhstan box 1…")).toBeInTheDocument();
    expect(screen.queryByText("$40.12")).not.toBeInTheDocument();
    expect(screen.queryByText("≈ 30%")).not.toBeInTheDocument();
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
