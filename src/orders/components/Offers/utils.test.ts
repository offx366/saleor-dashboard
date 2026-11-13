import { offerRow } from "./testRows";
import {
  counterProblem,
  DEFAULT_FILTERS,
  filterOffers,
  formatMoney,
  formatWait,
  marginTone,
  outcomeText,
  suggestCounter,
  tabCounts,
  timeline,
} from "./utils";

describe("Offers utils", () => {
  it("formats money the way the table shows it", () => {
    expect(formatMoney(15)).toBe("$15.00");
    expect(formatMoney(3169.86)).toBe("$3,170");
    expect(formatMoney(-10.6)).toBe("−$10.60");
    expect(formatMoney(null)).toBe("—");
  });

  it("colours a margin green from the catalog target and amber down to the floor", () => {
    expect(marginTone(0.45, 0.3, 0.4)).toBe("good");
    expect(marginTone(0.3, 0.3, 0.4)).toBe("ok");
    expect(marginTone(0.29, 0.3, 0.4)).toBe("low");
    expect(marginTone(null, 0.3, 0.4)).toBe("none");
  });

  it("suggests a counter halfway to our price, never under the floor price nor at our price", () => {
    expect(suggestCounter(offerRow())).toBe(29.99); // halfway 29.5 → $29.99
    expect(suggestCounter(offerRow({ lowestPrice: 35 }))).toBe(34.99);
    expect(
      suggestCounter(
        offerRow({ lowestPrice: 3338.43, listPrice: 3199, counterMax: 3198.99, buyerPrice: 2600 }),
      ),
    ).toBe(3198.99);
    expect(
      suggestCounter(offerRow({ listPrice: 9, counterMax: 8.99, buyerPrice: 5, lowestPrice: 2.9 })),
    ).toBe(7);
    expect(suggestCounter(offerRow({ buyerPrice: 38.99 }))).toBeNull(); // nothing above their offer: accept
  });

  it("refuses a counter the bots would refuse, or one that gives the customer less", () => {
    const row = offerRow();

    expect(counterProblem(row, 39)).toMatch(/below \$39\.00/);
    expect(counterProblem(row, 20)).toMatch(/accept the offer instead/);
    expect(counterProblem(row, null)).toBe("Enter your price");
    expect(counterProblem(offerRow({ countersLeft: 0 }), 30)).toMatch(/Both counter offers/);
    expect(counterProblem(row, 30)).toBeNull();
  });

  it("filters by tab and shop, and a search looks through every status", () => {
    const rows = [
      offerRow(),
      offerRow({
        key: "rus:a",
        shop: "rus",
        status: "expired",
        customer: { ...offerRow().customer, email: "olga@x.de" },
      }),
      offerRow({
        key: "ghw:b",
        status: "bought",
        order: { number: 557, id: "T3Jk", state: "paid", unitPrice: 20, voucher: null },
      }),
    ];

    expect(filterOffers(rows, DEFAULT_FILTERS).map(r => r.key)).toEqual(["ghw:11111111-2222"]);
    expect(filterOffers(rows, { ...DEFAULT_FILTERS, query: "olga" }).map(r => r.key)).toEqual([
      "rus:a",
    ]);
    expect(filterOffers(rows, { ...DEFAULT_FILTERS, query: "557" }).map(r => r.key)).toEqual([
      "ghw:b",
    ]);
    expect(
      filterOffers(rows, { ...DEFAULT_FILTERS, tab: "all", shop: "rus" }).map(r => r.key),
    ).toEqual(["rus:a"]);
    expect(tabCounts(rows, "")).toMatchObject({ needs_reply: 1, expired: 1, bought: 1, all: 3 });
  });

  it("says what the customer gets, shop by shop", () => {
    const pharmacy = outcomeText(offerRow(), "accept", null, "contact_support").join(" ");

    expect(pharmacy).toMatch(/contact support before buying/);
    expect(pharmacy).toMatch(/Telegram gets the same update/);
    expect(outcomeText(offerRow({ shop: "rus" }), "accept", null, "coupon").join(" ")).toMatch(
      /private coupon/,
    );
    expect(outcomeText(offerRow({ reopen: true }), "decline", null, "contact_support")[0]).toMatch(
      /reopens it for 7 days/,
    );
    expect(
      outcomeText(offerRow({ countersLeft: 1 }), "counter", 30, "contact_support").join(" "),
    ).toMatch(/last counter offer/);
  });

  it("marks our answers that came from the Dashboard in the history", () => {
    const row = offerRow({
      history: [
        { at: "2026-11-10T15:01:52Z", actor: "buyer", action: "created_offer", amount: 20 },
        { at: "2026-11-13T09:00:01Z", actor: "supplier", action: "reopened", amount: null },
        { at: "2026-11-13T09:00:02Z", actor: "supplier", action: "approved", amount: 20 },
      ],
      dashboard: [
        {
          at: "2026-11-13T09:00:03Z",
          action: "accept",
          price: null,
          by: "owner@shop",
          reopened: true,
        },
      ],
    });
    const events = timeline(row);

    expect(events.map(e => e.label)).toEqual([
      "Customer offered",
      "Reopened for 7 days",
      "We accepted",
    ]);
    expect(events[2].via).toBe("Dashboard · owner@shop");
    expect(events[1].via).toBeUndefined();
  });

  it("shows waits in hours, then days", () => {
    expect(formatWait(1800)).toBe("<1 h");
    expect(formatWait(5 * 3600)).toBe("5 h");
    expect(formatWait(3 * 86400)).toBe("3 d");
  });
});
