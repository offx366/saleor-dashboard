import { type BoardLine, type BoardOrder, ROUTE_NAMES } from "./api";
import {
  buyingName,
  buyingOf,
  describeSplit,
  kazpostLeg,
  lineChanges,
  marginLabel,
  orderList,
  parcels,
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
});
