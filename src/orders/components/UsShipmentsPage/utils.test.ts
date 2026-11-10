import { type BoardLine, type BoardOrder, type KzPlanOrder, type OrderArrival, ROUTE_NAMES } from "./api";
import {
  arrivalSteps,
  arrivalText,
  boxReadiness,
  buyingName,
  buyingOf,
  dayText,
  describeSplit,
  feedText,
  kazpostLeg,
  lineArrivalText,
  lineChanges,
  marginLabel,
  orderList,
  parcels,
  rangeText,
  saveText,
  savingText,
  selectionTotals,
  splitChanges,
  straightSaving,
  usd,
} from "./utils";

const line = (sku: string, name: string, overrides: Partial<BoardLine> = {}): BoardLine => ({
  sku,
  name,
  qty: 1,
  status: "ready",
  eta: null,
  route: null,
  shipment: null,
  kind: "medicine",
  liquid: false,
  drops: false,
  spray: false,
  flammable: false,
  grams: 100,
  image: null,
  ...overrides,
});

const order = (overrides: Partial<BoardOrder> = {}): BoardOrder => ({
  number: 826,
  orderId: "T3JkZXI6MQ==",
  store: "pharmacy",
  customer: "Test",
  created: "2026-10-21T13:01:00+00:00",
  margin: 0.37,
  costStatus: "at_order",
  route: null,
  status: "hand",
  override: null,
  auto: true,
  warning: null,
  notes: [],
  splitSuggestion: { "1": "UK_box", "2": "KZ_box" },
  postage: null,
  parcelGrams: 500,
  units: [],
  lines: [line("1", "Abisib Fir Extract Liquid 250 g", { liquid: true }), line("2", "Suprastin Tablets 25mg, 20 Pack")],
  ...overrides,
});

describe("UsShipmentsPage utils", () => {
  it("keeps every line's marks and sends a buying status only for the changed line", () => {
    expect(lineChanges(order(), "2", { procurement: "ordered", eta: "2026-11-01" })).toEqual([
      { sku: "1", eta: null, route: null },
      { sku: "2", procurement: "ordered", eta: "2026-11-01", route: null },
    ]);
  });

  it("turns the suggested split into line routes and describes it", () => {
    expect(splitChanges(order()).map(change => change.route)).toEqual(["UK_box", "KZ_box"]);
    expect(describeSplit(order(), ROUTE_NAMES)).toBe(
      "Abisib Fir Extract Liquid 250 g → UK box; Suprastin Tablets 25mg → Kazakhstan box",
    );
  });

  it("adds up a selection for the box being packed", () => {
    const a = order({ number: 1, unit: { route: "UK_box", skus: [], parcel_grams: 400, goods_usd: 90, status: "ready", cost: 20, shipment: null } });
    const b = order({ number: 2, unit: { route: "UK_box", skus: [], parcel_grams: 600, goods_usd: 110, status: "ready", cost: 25, shipment: null } });

    expect(selectionTotals([a, b], new Set([1, 2]))).toEqual({ orders: 2, grams: 1000, goodsUsd: 200 });
    expect(selectionTotals([a, b], new Set([2]))).toEqual({ orders: 1, grams: 600, goodsUsd: 110 });
  });

  it("formats money and margins", () => {
    expect(usd(-3.5)).toBe("-$3.50");
    expect(usd(1682)).toBe("$1,682.00");
    expect(marginLabel(order())).toBe("≈ 37%");
    expect(marginLabel(order({ costStatus: "missing" }))).toBe("no purchase cost");
  });
});

describe("parcels", () => {
  it("keeps merged orders together, in the order they come", () => {
    const orders = [{ number: 1 }, { number: 2, together: [2, 4] }, { number: 3 }, { number: 4, together: [2, 4] }];

    expect(parcels(orders).map(group => group.map(order => order.number))).toEqual([[1], [2, 4], [3]]);
    expect(orderList([2, 4])).toBe("#2 + #4");
  });
});

describe("buying of a box planned before its goods arrive", () => {
  it("takes the least advanced item of the order's part on this route", () => {
    const planned = order({
      unit: { route: "UK_box", skus: ["a", "b"], parcel_grams: 300, status: "waiting", cost: 10, shipment: null },
      lines: [
        line("a", "A", { status: "waiting", procurement: { status: "at_pickup", auto: "at_pickup", manual: false, assumed: false, covered: 0 } }),
        line("b", "B", { status: "waiting", procurement: { status: "ordered", auto: "ordered", manual: false, assumed: false, covered: 0 } }),
        line("c", "C", { status: "waiting", procurement: { status: "not_ordered", auto: "not_ordered", manual: false, assumed: false, covered: 0 } }),
      ],
    });

    expect(buyingOf(planned)).toBe("ordered"); // "c" goes on another route
    expect(buyingName("ordered")).toBe("ordered");
    expect(buyingName("not_ordered")).toBe("not bought yet");
    expect(buyingName("at_pickup")).toBe("at pickup point");
    expect(buyingName(null)).toBe("waiting");
  });
});

describe("a box against sending its orders straight", () => {
  it("tells what the box saves, and Kazpost's packets with their weight limit", () => {
    const quote = { totalUsd: 155.67, straightUsd: 249.3 } as never;

    expect(straightSaving(quote)).toEqual({ straight: 249.3, saving: 93.63000000000002, share: expect.any(Number) });
    expect(savingText(straightSaving(quote) ?? { saving: 0, share: 0 })).toBe("The box is $93.63 cheaper (38%)");
    expect(savingText({ saving: -10.59, share: -0.1 })).toBe("Straight is $10.59 cheaper");
    expect(straightSaving({ totalUsd: 10, straightUsd: null } as never)).toBeNull();
    expect(saveText({ state: "saved", at: null })).toBe("✓ Saved for every device");
    expect(saveText({ state: "saving", at: null })).toBe("Saving…");
    expect(saveText({ state: "failed", at: null })).toBe("⚠ Not saved yet: kept in this browser");
    expect(saveText({ state: "saved", at: new Date(2026, 10, 10, 8, 9) })).toMatch(/^✓ Saved 0?8:09/);

    const leg = kazpostLeg({
      items: [{ label: "Kazpost air small packets → US prep", usd: 90, detail: "2 × a 1.20 kg 23,000 KZT; b 1.91 kg 29,000 KZT", side: "prep" }],
    } as never);

    expect(leg).toEqual({ mode: "small packet", count: 2, heaviestKg: 1.91, limitKg: 2 });
    expect(kazpostLeg({ items: [] } as never)).toBeNull();
  });

  describe("arrivals from the WB/Ozon delivery lists", () => {
    const arrival = (extra: Partial<OrderArrival>): OrderArrival => ({
      state: "in_transit",
      by: null,
      from: null,
      dated: 0,
      onList: 1,
      waiting: 1,
      gone: 0,
      pickupUntil: null,
      delayed: false,
      sources: ["ozon"],
      ...extra,
    });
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
      ...extra,
    });

    it("says the days the way people read them", () => {
      expect(dayText("2026-11-13")).toBe("13 Nov");
      expect(rangeText("2026-11-13", "2026-11-14")).toBe("13–14 Nov");
      expect(rangeText("2026-11-30", "2026-12-02")).toBe("30 Nov–2 Dec");
      expect(rangeText(null, "2026-11-14")).toBe("14 Nov");
      expect(rangeText(null, null)).toBe("");
      expect(arrivalText(arrival({ by: "2026-11-14", from: "2026-11-13", dated: 1 }))).toBe("arrives 13–14 Nov");
      expect(arrivalText(arrival({ by: "2026-11-14", waiting: 2, delayed: true }))).toBe(
        "arrives 14 Nov · delayed · 1 item not on the WB/Ozon lists",
      );
      expect(arrivalText(arrival({ state: "ready_for_pickup", pickupUntil: "2026-11-18" }))).toBe(
        "at the pickup point until 18 Nov",
      );
      expect(arrivalText(arrival({ state: "preparing" }))).toBe("being prepared, no date yet");
      expect(arrivalText(null)).toBeNull();
      expect(
        lineArrivalText({
          source: "wildberries",
          title: "Зостерин",
          qty: 2,
          covered: 1,
          state: "in_transit",
          statusText: "В пути",
          from: "2026-11-12",
          to: "2026-11-12",
          text: null,
          pickupUntil: null,
          missed: "2026-11-10",
          lastEvent: null,
          score: 1,
          how: "title",
          firstSeen: "",
          lastSeen: "",
          readySince: null,
          gone: null,
          observedAt: null,
        }),
      ).toBe("WB: on the way · 12 Nov (was due 10 Nov) · 1 of 2 on the list");
    });

    it("lays the orders out by when their goods are all at Alexander's, each step counting the ones before", () => {
      const { steps, unknown } = arrivalSteps([
        row(1, { status: "ready" }),
        row(2, { arrival: arrival({ by: "2026-11-14", dated: 1 }) }),
        row(3, { arrival: arrival({ state: "ready_for_pickup" }) }),
        row(4, { arrival: arrival({ by: "2026-11-12", dated: 1 }) }),
        row(5, { arrival: arrival({ by: "2026-11-14", waiting: 2 }) }), // one item not on a list
        row(6, { buying: "not_ordered" }),
      ]);

      expect(steps.map(step => [step.label, step.numbers, step.total])).toEqual([
        ["In hand now", [1], [1]],
        ["At the pickup point", [3], [1, 3]],
        ["By 12 Nov", [4], [1, 3, 4]],
        ["By 14 Nov", [2], [1, 3, 4, 2]],
      ]);
      expect(unknown).toEqual([
        { number: 5, why: "not on the WB/Ozon delivery lists" },
        { number: 6, why: "not bought yet" },
      ]);
    });

    it("tells when a box has all its goods and which order holds it back", () => {
      const rows = new Map(
        [
          row(1, { status: "ready" }),
          row(2, { arrival: arrival({ by: "2026-11-12", dated: 1 }) }),
          row(3, { arrival: arrival({ by: "2026-11-18", dated: 1 }) }),
          row(4, { buying: "not_ordered" }),
        ].map(r => [r.number, r]),
      );

      expect(boxReadiness([1, 2, 3], rows)).toEqual({
        by: "2026-11-18",
        allInHand: false,
        unknown: [],
        late: { number: 3, day: "2026-11-18", rest: "2026-11-12" },
      });
      expect(boxReadiness([1, 2, 4], rows)).toMatchObject({ by: "2026-11-12", unknown: [4], late: null });
      expect(boxReadiness([1], rows)).toMatchObject({ allInHand: true, by: null });
    });

    it("says how fresh the lists are", () => {
      const read = new Date().toISOString();

      expect(feedText(undefined)).toBeNull();
      expect(
        feedText({
          wildberries: { observedAt: read, fetchedAt: read, stale: false, positions: 3, lines: 2, unmatched: [], error: null, errorAt: null },
          ozon: { observedAt: null, fetchedAt: null, stale: true, positions: 0, lines: 0, unmatched: [], error: "timeout", errorAt: read },
        }),
      ).toEqual({ text: expect.stringMatching(/^WB list read \d\d?:\d\d.* · Ozon list not read yet$/), stale: true });
    });
  });
});
