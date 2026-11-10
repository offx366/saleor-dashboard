import { fireEvent, render, screen } from "@testing-library/react";

import {
  type Board,
  type BoxQuote,
  changeShipment as realChange,
  type KzBox,
  type KzPlan,
  type KzPlanOrder,
  setDest as realSetDest,
  updateOrder as realUpdate,
} from "./api";
import { type DraftBox } from "./boxes";
import { KzParcel } from "./KzParcel";
import { placeOf, splitText, versus } from "./utils";

jest.mock("./api", () => ({
  ...jest.requireActual("./api"),
  setDest: jest.fn(() => Promise.resolve({} as Board)),
  changeShipment: jest.fn(() => Promise.resolve({} as Board)),
  updateOrder: jest.fn(() => Promise.resolve({} as Board)),
}));

const setDest = realSetDest as jest.Mock;
const changeShipment = realChange as jest.Mock;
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

function box(extra: Partial<KzBox>): KzBox {
  const numbers = extra.numbers ?? [30, 31];

  return {
    id: 1,
    status: "planned",
    note: "Alexander's parcel",
    tracking: null,
    orders: numbers.length,
    grams: 900,
    shippedAt: "2026-11-09T08:00:00+00:00",
    numbers,
    fromMinsk: 0,
    direct: [],
    costUsd: 30,
    netUsd: 50,
    margin: 0.4,
    straightSavingUsd: 20,
    waiting: [],
    joinSavingUsd: 0,
    addable: [],
    ...extra,
  };
}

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
    box({
      id: 4,
      status: "at_hub",
      note: "KZ 1",
      orders: 10,
      grams: 3717,
      straightSavingUsd: 130.7,
      joinSavingUsd: 60.26,
      addable: [817],
    }),
  ],
});

const run = jest.fn((action: () => Promise<Board>) => action().then(() => true));

const drafts: DraftBox[] = [
  { id: "KZ_box-1", route: "KZ_box", name: "Kazakhstan box 1", orders: [890, 891] },
];

const quotes = {
  "KZ_box-1": {
    route: "KZ_box",
    orders: { 890: 15, 891: 15 },
    totalUsd: 30,
    netUsd: 50,
    margin: 0.4,
    straightUsd: 50,
    waiting: [891],
    boxGrams: 900,
    breakdown: {
      direct: [],
      items: [
        {
          label: "Kazpost air small packet → US prep",
          usd: 64.3,
          detail: "1 × #890+#891 1.83 kg 29,000 KZT",
          side: "prep",
        },
      ],
    },
  } as unknown as BoxQuote,
};

const onNewBox = jest.fn();
const onAddTo = jest.fn();
const onRemove = jest.fn();

const renderParcel = (plan: KzPlan = basePlan()): ReturnType<typeof render> =>
  render(
    <KzParcel
      plan={plan}
      busy={false}
      run={run}
      drafts={drafts}
      quotes={quotes}
      onNewBox={onNewBox}
      onAddTo={onAddTo}
      onRemove={onRemove}
    />,
  );

describe("KzParcel", () => {
  beforeEach(() => jest.clearAllMocks());

  it("shows the boxes being packed with price, saving and who waits, and the box at Alexander's", () => {
    renderParcel();
    expect(screen.getByText("Alexander's parcels to my US prep")).toBeTruthy();
    expect(screen.getByText("Kazakhstan box 1")).toBeTruthy();
    expect(screen.getByText("being packed")).toBeTruthy();
    expect(screen.getByText("The box is $20.00 cheaper (40%)", { exact: false }).textContent).toBe(
      "✓ The box is $20.00 cheaper (40%)",
    );
    expect(
      screen.getByText("this box $30.00 · each order sent straight to its buyer $50.00"),
    ).toBeTruthy();
    expect(screen.getByText("Kazpost small packet: 1.83 kg of 2 kg")).toBeTruthy(); // close to the limit
    expect(screen.getByTitle(/Its goods are still on the way/).textContent).toBe("#891");
    expect(
      screen.getByText(
        "Saved automatically · 1 still waiting for goods: set them In hand when Alexander collects them, then send it from Boxes being packed below",
      ),
    ).toBeTruthy();
    expect(screen.getByText("Box #4")).toBeTruthy();
    expect(screen.getByText("$130.70 cheaper than straight")).toBeTruthy();
    expect(screen.getByText("At Alexander's")).toBeTruthy();
    expect(screen.getByText("$60.26")).toBeTruthy(); // joining Box #4 at Alexander's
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

  it("takes an order out with ×, fills a box with the orders not in a box, starts a new box", () => {
    renderParcel();
    fireEvent.click(screen.getByLabelText("Take #890 out of Kazakhstan box 1"));
    expect(onRemove).toHaveBeenCalledWith(890);
    fireEvent.click(screen.getByText("Put the 5 not in a box in it"));
    expect(onAddTo).toHaveBeenCalledWith("KZ_box-1", [817, 825, 784, 861, 876]);
    fireEvent.click(screen.getByText("New box of the 5 to my prep"));
    expect(onNewBox).toHaveBeenCalledWith([817, 825, 784, 861, 876]);
    fireEvent.click(screen.getByText("Put the 1 at Alexander's in it"));
    expect(changeShipment).toHaveBeenCalledWith(4, { add: [817] });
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

  it("lays out when the goods are at Alexander's and packs a box of everything there by a day", () => {
    const plan = basePlan();
    const at = (
      number: number,
      by: string | null,
      state: "in_transit" | "ready_for_pickup" = "in_transit",
    ): void => {
      const found = plan.orders.find(row => row.number === number);

      if (found) {
        found.arrival = {
          state,
          by,
          from: null,
          dated: by ? 1 : 0,
          onList: 1,
          waiting: 1,
          gone: 0,
          pickupUntil: null,
          delayed: false,
          sources: ["wildberries"],
        };
      }
    };

    at(825, "2026-11-13");
    at(876, "2026-11-16");
    render(
      <KzParcel
        plan={plan}
        busy={false}
        run={run}
        drafts={drafts}
        quotes={quotes}
        deliveries={{
          wildberries: {
            observedAt: null,
            fetchedAt: null,
            stale: true,
            positions: 0,
            lines: 0,
            unmatched: [],
            error: null,
            errorAt: null,
          },
        }}
        onNewBox={onNewBox}
        onAddTo={onAddTo}
        onRemove={onRemove}
      />,
    );
    expect(screen.getByText("When the goods are at Alexander's")).toBeTruthy();
    expect(screen.getByText("WB list not read yet")).toBeTruthy();
    expect(screen.getByText("In hand now")).toBeTruthy();
    expect(screen.getByText("By 13 Nov")).toBeTruthy();
    expect(screen.getByText("+1 → 4 orders")).toBeTruthy(); // 817, 784 in hand, 825 by 13 Nov, 876 by 16 Nov
    expect(screen.getByText("No date yet")).toBeTruthy();
    expect(screen.getByTitle("a buying problem").textContent).toBe("#861");
    fireEvent.click(screen.getByText("New box of the 3"));
    expect(onNewBox).toHaveBeenCalledWith([817, 784, 825]);
  });

  it("says when a box being packed has all its goods and who holds it back", () => {
    const plan = basePlan();

    plan.orders.push(
      row(890, {
        arrival: {
          state: "in_transit",
          by: "2026-11-12",
          from: null,
          dated: 1,
          onList: 1,
          waiting: 1,
          gone: 0,
          pickupUntil: null,
          delayed: false,
          sources: ["ozon"],
        },
      }),
      row(891, {
        arrival: {
          state: "in_transit",
          by: "2026-11-18",
          from: null,
          dated: 1,
          onList: 1,
          waiting: 1,
          gone: 0,
          pickupUntil: null,
          delayed: false,
          sources: ["ozon"],
        },
      }),
    );
    renderParcel(plan);
    expect(
      screen.getByText(
        "Complete by 18 Nov · #891 holds it back to 18 Nov (the rest by 12 Nov): take it out with × to send the box sooner",
      ),
    ).toBeTruthy();
    expect(screen.getByTitle(/Its goods are still on the way \(arrives 18 Nov\)/).textContent).toBe(
      "#891 · 18 Nov",
    );
  });
});
