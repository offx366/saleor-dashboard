import { type EconomicsLine, type RouteOption } from "./api";
import { describeBox, describeCatalogCost, formatPercent, formatUsd, toUsd } from "./format";

describe("OrderEconomicsCard format", () => {
  it("formats money and margin", () => {
    expect(formatUsd(55.3)).toBe("$55.30");
    expect(formatUsd(-5.2)).toBe("-$5.20");
    expect(formatUsd(null)).toBe("—");
    expect(formatPercent(0.2591)).toBe("25.9%");
  });

  it("describes the open box an order would ride in", () => {
    const option: RouteOption = {
      route: "AM_box",
      label: "Armenia box",
      allowed: true,
      reason: null,
      cost: 24.6,
      members: [
        { number: 822, grams: 568 },
        { number: 826, grams: 511 },
        { number: 829, grams: 360 },
        { number: 831, grams: 680 },
        { number: 836, grams: 3035 },
      ],
      box_grams: 5454,
    };

    expect(describeBox(option, 822)).toBe("with #826, #829, #831 and 1 more · 5.5 kg box");
    expect(describeBox({ ...option, members: [{ number: 822, grams: 568 }], box_grams: 868 }, 822)).toBe(
      "alone in this box · 0.9 kg",
    );
  });

  it("names where a catalog cost comes from", () => {
    const line: EconomicsLine = {
      sku: "1",
      name: "Item",
      qty: 1,
      unit: 10,
      cost: 3,
      cost_observed_at: "2026-10-24T10:00:00+00:00",
      trust: "high",
      source: "ozon",
      grams: 100,
      manual: null,
    };

    expect(describeCatalogCost(line)).toBe("Ozon · 24 Oct");
  });

  it("converts typed BYN prices to USD", () => {
    expect(toUsd("45", 3)).toBe(15);
    expect(toUsd("12,5", 1)).toBe(12.5);
    expect(toUsd("902", 451)).toBe(2);
    expect(toUsd("", 3)).toBeNull();
    expect(toUsd("abc", 3)).toBeNull();
  });
});
