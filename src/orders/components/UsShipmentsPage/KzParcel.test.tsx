import { fireEvent, render, screen, waitFor } from "@testing-library/react";

import {
  type Board,
  changeShipment as realChange,
  createShipment as realCreate,
  type KzPlan,
  type KzPlanOrder,
  setDest as realSetDest,
  updateOrder as realUpdate,
} from "./api";
import { KzParcel } from "./KzParcel";
import { placeOf, splitText, versus } from "./utils";

jest.mock("./api", () => ({
  ...jest.requireActual("./api"),
  setDest: jest.fn(() => Promise.resolve({} as Board)),
  changeShipment: jest.fn(() => Promise.resolve({} as Board)),
  createShipment: jest.fn(() => Promise.resolve({} as Board)),
  updateOrder: jest.fn(() => Promise.resolve({} as Board)),
}));

const setDest = realSetDest as jest.Mock;
const changeShipment = realChange as jest.Mock;
const createShipment = realCreate as jest.Mock;
const updateOrder = realUpdate as jest.Mock;

const row = (number: number, extra: Partial<KzPlanOrder> = {}): KzPlanOrder => ({
  number,
  route: "KZ_mp",
  status: "waiting",
  buying: "ordered",
  dest: "prep",
  chosen: null,
  fixed: false,
  grams: 200,
  costUsd: 15,
  otherUsd: 20,
  otherMargin: 0.3,
  together: null,
  ...extra,
});

const side = { orders: 0, grams: 0, costUsd: 0, items: [], netUsd: 0, margin: null, priced: 0 };

const basePlan = (): KzPlan => ({
  orders: [
    row(817, { status: "ready", buying: "in_hand" }),
    row(825),
    row(784, { route: "KZ_box", status: "ready", buying: "in_hand" }),
    row(843, { dest: "direct", chosen: "direct", otherUsd: null, otherMargin: null }),
    row(861, { buying: "problem", own: { route: "PL_box", label: "Poland box", deltaUsd: 1.01 } }),
    row(876, { own: { route: "UK_box", label: "UK box", deltaUsd: -4.97 } }),
  ],
  first: [],
  prep: {
    ...side,
    orders: 5,
    grams: 1000,
    costUsd: 120,
    items: [
      {
        label: "Kazpost air parcel → US prep",
        usd: 82.04,
        detail: "1 × 1.30 kg 37,000 KZT",
        side: "prep",
      },
    ],
  },
  direct: { ...side, orders: 1, grams: 200, costUsd: 33.71 },
  how: [],
  totalUsd: 153.71,
  breakdown: {
    route: "KZ_box",
    boxGrams: 1500,
    sharedUsd: 0,
    items: [],
    orders: [],
    totalUsd: 153.71,
  },
  ways: [
    {
      key: "now",
      totalUsd: 153.71,
      deltaUsd: 0,
      direct: [843],
      prep: 5,
      netUsd: 400,
      margin: 0.42,
    },
    {
      key: "prep",
      totalUsd: 135,
      deltaUsd: -18.71,
      direct: [],
      prep: 6,
      netUsd: 418.71,
      margin: 0.44,
    },
    {
      key: "straight",
      totalUsd: 220.5,
      deltaUsd: 66.79,
      direct: [784, 817, 825, 843, 861, 876],
      prep: 0,
      netUsd: 333.21,
      margin: 0.35,
    },
    {
      key: "cheapest",
      totalUsd: 135,
      deltaUsd: -18.71,
      direct: [],
      prep: 6,
      netUsd: 418.71,
      margin: 0.44,
    },
  ],
  movedUsd: -3.96,
  boxes: [
    {
      id: 4,
      status: "at_hub",
      note: "KZ 1",
      tracking: null,
      orders: 10,
      grams: 3717,
      shippedAt: "2026-10-27T08:37:59+00:00",
      joinSavingUsd: 60.26,
      addable: [817],
    },
  ],
});

const run = jest.fn((action: () => Promise<Board>) => action().then(() => true));

const renderParcel = (plan: KzPlan = basePlan()): ReturnType<typeof render> =>
  render(<KzParcel plan={plan} busy={false} run={run} />);

describe("KzParcel", () => {
  beforeEach(() => jest.clearAllMocks());

  it("shows the parcel, where its orders are and what it saves against sending them straight", () => {
    renderParcel();
    expect(screen.getByText("Consolidated parcel to my US prep")).toBeTruthy();
    expect(screen.getByText(/1 × 1.30 kg 37,000 KZT/)).toBeTruthy();
    expect(screen.getByText("1 at Alexander's")).toBeTruthy();
    expect(screen.getByText("1 in hand in Minsk")).toBeTruthy();
    expect(screen.getByText("1 problem")).toBeTruthy();
    // Against everything straight: $220.50 − $153.71.
    expect(screen.getByText("$66.79")).toBeTruthy();
    expect(screen.getByText("$18.71")).toBeTruthy(); // what the pick costs
    // The cheapest mix is everything in the parcel: no row of its own, the parcel row is marked.
    expect(screen.queryByText("The cheapest mix")).toBeNull();
    expect(screen.getByText("cheapest")).toBeTruthy();
    expect(screen.getByText("saves $18.71")).toBeTruthy();
    expect(screen.getByText("+$66.79")).toBeTruthy();
  });

  it("makes a way so with its button: the cheapest by forgetting the picks", () => {
    renderParcel();

    const buttons = screen.getAllByText("Use this");

    expect(buttons.length).toBe(2);
    fireEvent.click(buttons[0]);
    expect(setDest).toHaveBeenCalledWith([843], null);
    fireEvent.click(buttons[1]);
    expect(setDest).toHaveBeenCalledWith([817, 825, 784, 843, 861, 876], "direct");
  });

  it("puts the orders at Alexander's into the box there, or records a new parcel of them", async () => {
    renderParcel();
    expect(screen.getByText("$60.26")).toBeTruthy();
    fireEvent.click(screen.getByText("Put #817 into Box #4"));
    expect(changeShipment).toHaveBeenCalledWith(4, { add: [817] });
    fireEvent.click(screen.getByText(/Record a new parcel of the 1 at Alexander's/));
    fireEvent.click(screen.getByText("Record the parcel (1 order)"));
    // The form closes once the parcel is recorded.
    await waitFor(() => expect(screen.queryByText("Record the parcel (1 order)")).toBeNull());
    expect(createShipment).toHaveBeenCalledWith({
      route: "KZ_mp",
      orderNumbers: [817],
      tracking: "",
      note: "Alexander's parcel",
      status: "at_hub",
    });
  });

  it("says nothing can join yet when nothing is at Alexander's", () => {
    const plan = basePlan();

    plan.orders = plan.orders.map(item => ({ ...item, status: "waiting", buying: "ordered" }));
    plan.boxes = (plan.boxes ?? []).map(box => ({ ...box, addable: [] }));
    renderParcel(plan);
    expect(screen.getByText(/Nothing at Alexander's yet/)).toBeTruthy();
    expect(screen.queryByText(/Record a new parcel/)).toBeNull();
  });

  it("lists the orders moved here from other routes and sends one back", () => {
    renderParcel();
    expect(screen.getByText("Moved here from other routes · 2")).toBeTruthy();
    expect(screen.getByText("Kazakhstan costs $3.96 more than their own routes")).toBeTruthy();
    expect(screen.getByText("saves $1.01 here")).toBeTruthy();
    expect(screen.getByText("$4.97 dearer here")).toBeTruthy();
    fireEvent.click(screen.getAllByText("↩ back")[1]);
    expect(updateOrder).toHaveBeenCalledWith({ orderNumber: 876, route: null });
  });

  it("tells where an order is and how a way splits the orders", () => {
    expect(placeOf(row(1, { status: "ready" }))).toBe("alexander");
    expect(placeOf(row(1, { status: "ready", route: "KZ_box" }))).toBe("minsk");
    expect(placeOf(row(1, { buying: "at_pickup" }))).toBe("at_pickup");
    expect(placeOf(row(1, { buying: null }))).toBe("not_ordered");

    const ways = basePlan().ways ?? [];

    expect(splitText(ways[0], 6)).toBe("5 in the parcel · 1 straight");
    expect(splitText(ways[1], 6)).toBe("all 6 in the parcel");
    expect(splitText(ways[2], 6)).toBe("all 6 straight");
    expect(versus(-18.71)).toBe("saves $18.71");
    expect(versus(4.5)).toBe("+$4.50");
    expect(versus(0)).toBe("same");
  });
});
