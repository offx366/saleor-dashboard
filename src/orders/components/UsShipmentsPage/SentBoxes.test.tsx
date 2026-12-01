import Wrapper from "@test/wrapper";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

import { type RouteBox, type Shipment } from "./api";
import { SentBoxes } from "./SentBoxes";
import { boxCandidates } from "./utils";

const shipment: Shipment = {
  id: 2,
  route: "UK_box",
  label: "UK Postbox box → US prep → USPS",
  shippedAt: "2026-10-26T12:00:00+00:00",
  tracking: null,
  note: "test box",
  createdBy: "owner@example.com",
  boxGrams: 998,
  estCostUsd: 111.46,
  actualCostUsd: null,
  orders: [773],
  status: "at_prep",
  details: [
    {
      number: 773,
      orderId: "T3JkZXI6MQ==",
      store: "pharmacy",
      customer: "Melandee Brown",
      parcelGrams: 180,
      estCostUsd: 22.05,
      costUsd: 22.05,
      revenue: 113,
      net: 50,
      margin: 0.44,
      lines: [{ sku: "A", name: "Smecta", qty: 2, price: 9.5, image: null }],
    },
  ],
  breakdown: null,
  comments: [{ id: 1, body: "Arrived dry", by: "owner@example.com", at: "2026-10-27T09:00:00+00:00" }],
};

describe("SentBoxes", () => {
  it("opens a box to show its orders, items, note and comments", () => {
    render(
      <MemoryRouter>
        <SentBoxes shipments={[shipment]} busy={false} run={jest.fn()} />
      </MemoryRouter>,
    );

    expect(screen.queryByText("Melandee Brown")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Box #2/ }));

    expect(screen.getByText("Melandee Brown")).toBeTruthy();
    expect(screen.getByText(/Smecta/)).toBeTruthy();
    expect(screen.getByText("test box")).toBeTruthy();
    expect(screen.getByText("Arrived dry")).toBeTruthy();
    expect((screen.getByLabelText("Status of Box #2") as HTMLSelectElement).value).toBe("at_prep");
  });

  it("keeps a purchased label at prep until a carrier scan and excludes absent orders from profit", () => {
    const known = shipment.details![0];
    const box: Shipment = {
      ...shipment,
      status: "at_hub",
      progress: { phase: "prep", parcels: 1, labels: 1, handedOff: 0, delivered: 0, issues: 0 },
      details: [known, { ...known, number: 822, net: 900, omitted: true }],
    };

    render(
      <MemoryRouter initialEntries={["/orders/us-shipments?tab=progress&phase=prep"]}>
        <SentBoxes shipments={[box]} busy={false} run={jest.fn()} />
      </MemoryRouter>,
    );
    expect(screen.getByText("At US prep · 1").getAttribute("aria-pressed")).toBe("true");
    expect(screen.queryByLabelText("Status of Box #2")).toBeNull();
    expect(screen.getByText("Awaiting carrier pickup")).toBeTruthy();
    expect(screen.getByText("1/1 labeled")).toBeTruthy();
    expect(screen.getByText("0/1 delivered")).toBeTruthy();
    expect(screen.getByText(/Est. profit \$50.00 · 44.2%/)).toBeTruthy();
    fireEvent.click(screen.getByText("Final delivery · 0"));
    expect(screen.queryByText("Box #2")).toBeNull();
  });

  it("filters delivered boxes", () => {
    render(
      <MemoryRouter>
        <SentBoxes shipments={[shipment]} busy={false} run={jest.fn()} />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByText("Delivered · 0"));
    expect(screen.queryByText("Box #2")).toBeNull();
  });
});

describe("SentBoxes: adding to a sent box", () => {
  it("offers the ready orders of the box's route and adds the chosen one", () => {
    const run = jest.fn().mockResolvedValue(true);
    const routes = [
      {
        route: "UK_box",
        label: "UK",
        ready: [{ number: 839, customer: "Lienisdey Hernandez", parcelGrams: 300, unit: null }],
        waiting: [],
        boxGrams: 0,
        cdekBoxes: 0,
        goodsUsd: 0,
        estCostUsd: 0,
        valueWarning: null,
      },
    ] as unknown as RouteBox[];

    render(
      <MemoryRouter>
        <SentBoxes shipments={[shipment]} routes={routes} busy={false} run={run} />
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole("button", { name: /Box #2/ }));
    fireEvent.change(screen.getByLabelText("Add an order to Box #2"), { target: { value: "839" } });

    expect(run).toHaveBeenCalledWith(expect.any(Function), "#839 added to Box #2; the box is priced again");
  });
});

describe("SentBoxes: one parcel for one buyer", () => {
  const order = shipment.details![0];
  const twoForOne: Shipment = {
    ...shipment,
    status: "sent",
    orders: [798, 814],
    details: [
      { ...order, number: 798, customer: "Mark Michnik" },
      { ...order, number: 814, customer: "Mark Michnik" },
    ],
    mergeHints: [
      { orders: [798, 814], saving: 9.62, customers: ["Mark Michnik"], reason: "the same address", sameAddress: true },
    ],
  };

  it("offers to merge orders going to the same address", () => {
    const run = jest.fn().mockResolvedValue(true);

    render(
      <MemoryRouter>
        <SentBoxes shipments={[twoForOne]} busy={false} run={run} />
      </MemoryRouter>,
    );
    expect(screen.getByText(/#798 \+ #814 go to one buyer \(Mark Michnik\): the same address\. One parcel saves \$9\.62/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Merge" }));
    expect(run).toHaveBeenCalledWith(expect.any(Function), "#798 + #814 merged into one parcel");
  });

  it("draws merged orders as one parcel that can be separated", () => {
    const run = jest.fn().mockResolvedValue(true);
    const merged: Shipment = {
      ...twoForOne,
      mergeHints: [],
      details: twoForOne.details!.map(item => ({ ...item, together: [798, 814] })),
    };

    render(
      <MemoryRouter>
        <SentBoxes shipments={[merged]} busy={false} run={run} />
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole("button", { name: /Box #2/ }));
    expect(screen.getByText(/One parcel to Mark Michnik/)).toBeTruthy();
    // one margin for the parcel (both orders: net 50 on revenue 113), not one per order
    expect(screen.getAllByText("44.2%")).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Send #814 as its own parcel" }));
    expect(run).toHaveBeenCalledWith(
      expect.any(Function),
      "#814 goes as its own parcel again; Box #2 is priced again",
    );
  });
});

describe("SentBoxes: a box still in Minsk", () => {
  it("tells how to pack it cheaper and does it in a click", () => {
    const run = jest.fn().mockResolvedValue(true);
    const packing: Shipment = {
      ...shipment,
      status: "sent",
      packing: {
        moves: [{ order: 773, toBox: 4, toName: "Box #4", route: "KZ_box", saving: 16.58, grams: 264 }],
        adds: [
          {
            order: 829,
            customer: "Jacqueline Mulkeen",
            grams: 280,
            extraUsd: 15.19,
            perOrderNow: 23.19,
            perOrderAfter: 21.86,
            saving: 6.66,
          },
        ],
        split: null,
        tier: null,
      },
    };

    render(
      <MemoryRouter>
        <SentBoxes shipments={[packing]} busy={false} run={run} />
      </MemoryRouter>,
    );
    expect(screen.getByText(/−\$16\.58: send #773 \(.* kg\) in Box #4 instead of this box/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Move #773" }));
    expect(run).toHaveBeenCalledWith(
      expect.any(Function),
      "#773 moved from Box #2 to Box #4; both boxes priced again",
    );
    fireEvent.click(screen.getByRole("button", { name: "Add #829" }));
    expect(run).toHaveBeenCalledWith(expect.any(Function), "#829 added to Box #2; the box is priced again");
  });
});

describe("SentBoxes: hints switched off", () => {
  it("shows a chip with what a box could save and opens its hints on click", () => {
    const quiet: Shipment = {
      ...shipment,
      status: "sent",
      mergeHints: [],
      packing: {
        moves: [{ order: 773, toBox: 4, toName: "Box #4", route: "KZ_box", saving: 16.58, grams: 264 }],
        adds: [],
        split: null,
        tier: null,
      },
    };

    render(
      <MemoryRouter>
        <SentBoxes shipments={[quiet]} hints={false} busy={false} run={jest.fn()} />
      </MemoryRouter>,
    );
    expect(screen.queryByRole("button", { name: "Move #773" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /^Packing options \(1\) · up to \$16\.58 less total$/ }));
    expect(screen.getByRole("button", { name: "Move #773" })).toBeTruthy();
  });
});

describe("SentBoxes: a planned box", () => {
  const planned: Shipment = {
    ...shipment,
    id: 12,
    route: "KZ_mp",
    label: "Kazakhstan, Ozon/WB",
    status: "planned",
    orders: [773, 774],
    waiting: [774],
    details: (shipment.details ?? []).flatMap(first => [
      { ...first, route: "KZ_mp" as const },
      { ...first, number: 774, customer: "Late Buyer", route: "KZ_mp" as const, waiting: true, buying: "ordered" as const },
    ]),
  };

  it("is planned, says who still waits, and sends the orders in hand while the rest stay planned", () => {
    const run = jest.fn().mockResolvedValue(true);

    render(
      <MemoryRouter>
        <SentBoxes shipments={[planned, shipment]} busy={false} run={run} />
      </MemoryRouter>,
    );
    expect(screen.getByText("Planned · 1")).toBeTruthy();
    expect(screen.getByText("At US prep · 1")).toBeTruthy();
    expect(screen.getByText(/1 waiting for goods/)).toBeTruthy();
    expect(screen.getByText(/1 of 2 in hand; #774 still on the way/)).toBeTruthy();
    fireEvent.click(screen.getByText("Send the 1 in hand…"));
    // Ozon/WB only: nothing leaves Minsk, the parcel starts at Alexander's.
    expect((screen.getByLabelText("Where Box #12 is now") as HTMLSelectElement).value).toBe("at_hub");
    fireEvent.click(screen.getByText("Mark 1 order(s) as left (1 stay planned)"));
    expect(run).toHaveBeenCalledWith(expect.any(Function), "Box #12: 1 order(s) left; #774 stay planned in a new box");
    fireEvent.click(screen.getByRole("button", { name: /Box #12/ }));
    expect(screen.getByText("ordered")).toBeTruthy();
  });

  it("offers every open Kazakhstan order to a planned parcel, goods on the way included", () => {
    const order = (number: number): never => ({ number, customer: "", parcelGrams: 200, unit: null }) as never;
    const routes = [
      { route: "KZ_mp", ready: [order(801)], waiting: [order(802)] },
      { route: "KZ_box", ready: [order(803)], waiting: [order(804)] },
      { route: "UK_box", ready: [order(805)], waiting: [] },
    ] as unknown as RouteBox[];

    expect(boxCandidates(planned, routes).map(item => item.number)).toEqual([801, 802, 803, 804]);
    expect(boxCandidates({ ...planned, status: "at_hub" }, routes).map(item => item.number)).toEqual([801, 803]);
    expect(boxCandidates(shipment, routes).map(item => item.number)).toEqual([805]);
  });
});

describe("SentBoxes: silent reopen for Outside this box orders", () => {
  const baseOrder = shipment.details![0];

  it("shows Reopen silently for omitted fulfilled orders and triggers confirmation modal", async () => {
    const run = jest.fn().mockResolvedValue(true);
    const box: Shipment = {
      ...shipment,
      id: 4,
      orders: [773, 822, 831],
      details: [
        { ...baseOrder, number: 773, fulfilled: true, omitted: false },
        { ...baseOrder, number: 822, customer: "Olena Dreyfus", fulfilled: true, omitted: true },
        { ...baseOrder, number: 831, customer: "Vera Shunyayev", fulfilled: false, omitted: true, reopened: true },
      ],
    };

    render(
      <Wrapper>
        <MemoryRouter>
          <SentBoxes shipments={[box]} busy={false} run={run} />
        </MemoryRouter>
      </Wrapper>,
    );

    fireEvent.click(screen.getByRole("button", { name: /Box #4/ }));

    expect(screen.queryByTestId("sent-box-reopen-773")).toBeNull();
    expect(screen.getByTestId("sent-box-reopen-822")).toBeTruthy();
    expect(screen.queryByTestId("sent-box-reopen-831")).toBeNull();
    expect(screen.getByText("Reopened · open in Pack")).toBeTruthy();

    fireEvent.click(screen.getByTestId("sent-box-reopen-822"));
    expect(screen.getByText("Reopen order #822 for US shipping")).toBeTruthy();

    fireEvent.click(screen.getByTestId("confirm-reopen-fulfillment"));
    await waitFor(() => {
      expect(run).toHaveBeenCalledWith(
        expect.any(Function),
        "#822 reopened silently for US shipping (no buyer email)",
      );
    });
  });
});
