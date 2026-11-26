import { type TicketRow } from "./api";
import {
  DEFAULT_FILTERS,
  filterTickets,
  formatWait,
  liveWait,
  newSendKey,
  summarize,
  tabCounts,
  waitTone,
} from "./utils";

const NOW = 1_794_500_000;

const ticket = (overrides: Partial<TicketRow>): TicketRow => ({
  id: 1,
  store: "ghw",
  status: "new",
  kind: "customer",
  kindReason: "",
  kindBy: "rules",
  email: "a@b.com",
  name: "A",
  anonymous: false,
  channels: ["email"],
  subject: "Order #839",
  snippet: "Where is my order?",
  lastAt: NOW - 100,
  lastBy: "customer",
  waitingSince: NOW - 100,
  waitingSeconds: 100,
  thanksOnly: false,
  junkRescued: false,
  orderNumbers: [839],
  openedAt: null,
  order: null,
  ...overrides,
});

describe("formatWait", () => {
  it("reads like a person would say it", () => {
    expect(formatWait(null)).toBe("—");
    expect(formatWait(30)).toBe("1 min");
    expect(formatWait(45 * 60)).toBe("45 min");
    expect(formatWait(7 * 3600 + 50)).toBe("7 h");
    expect(formatWait(3 * 86400 + 4 * 3600)).toBe("3 d 4 h");
    expect(formatWait(2 * 86400)).toBe("2 d");
  });

  it("gets louder after 12 hours and 2 days", () => {
    expect(waitTone(3600)).toBe("calm");
    expect(waitTone(13 * 3600)).toBe("warning");
    expect(waitTone(3 * 86400)).toBe("critical");
    expect(waitTone(null)).toBe("none");
  });
});

describe("filterTickets", () => {
  const tickets = [
    ticket({ id: 1, waitingSince: NOW - 3600 }),
    ticket({ id: 2, status: "waiting_us", waitingSince: NOW - 86400 * 3, store: "rus", email: "n@hotmail.com" }),
    ticket({ id: 3, status: "waiting_customer", waitingSince: null, lastAt: NOW }),
    ticket({ id: 4, status: "spam", waitingSince: null, email: "helen@x.cn", subject: "ready stock" }),
    ticket({ id: 5, status: "new", waitingSince: NOW - 60, channels: ["chat"], orderNumbers: [902] }),
  ];

  it("can sort what needs a reply by longest wait", () => {
    expect(filterTickets(tickets, { ...DEFAULT_FILTERS, sort: "wait" }, NOW).map(t => t.id)).toEqual([2, 1, 5]);
  });

  it("raises a fresh reply in an old conversation above earlier activity", () => {
    const old = ticket({ id: 10, status: "waiting_us", waitingSince: NOW - 30 * 86400, lastAt: NOW - 60 });
    const recent = ticket({ id: 20, lastAt: NOW - 10 });

    expect(filterTickets([old, recent], DEFAULT_FILTERS, NOW).map(t => t.id)).toEqual([20, 10]);
    expect(liveWait(old, NOW)).toBe(30 * 86400);
  });

  it("filters by shop, channel and a search that also finds order numbers", () => {
    expect(filterTickets(tickets, { ...DEFAULT_FILTERS, shop: "rus" }, NOW).map(t => t.id)).toEqual([2]);
    expect(filterTickets(tickets, { ...DEFAULT_FILTERS, channel: "chat" }, NOW).map(t => t.id)).toEqual([5]);
    expect(filterTickets(tickets, { ...DEFAULT_FILTERS, query: "#902" }, NOW).map(t => t.id)).toEqual([5]);
  });

  it("a search looks through every status, spam included", () => {
    expect(filterTickets(tickets, { ...DEFAULT_FILTERS, query: "ready stock" }, NOW).map(t => t.id)).toEqual([4]);
  });

  it("the All tab leaves spam out and sorts newest first when asked", () => {
    const all = filterTickets(tickets, { ...DEFAULT_FILTERS, tab: "all", sort: "newest" }, NOW);

    expect(all.map(t => t.id)).toEqual([3, 1, 2, 5]);
  });

  it("counts every tab and summarises the queue", () => {
    const counts = tabCounts(tickets);

    expect(counts.reply).toBe(3);
    expect(counts.spam).toBe(1);
    expect(counts.all).toBe(4);

    const summary = summarize([...tickets, ticket({ id: 6, junkRescued: true, status: "waiting_us" })], NOW);

    expect(summary.needReply).toBe(4);
    expect(summary.oldestWait).toBe(86400 * 3);
    expect(summary.rescued).toBe(1);
    expect(summary.spam).toBe(1);
  });
});

describe("liveWait", () => {
  it("only counts tickets that need a reply", () => {
    expect(liveWait(ticket({ waitingSince: NOW - 50 }), NOW)).toBe(50);
    expect(liveWait(ticket({ status: "resolved", waitingSince: NOW - 50 }), NOW)).toBeNull();
  });
});

describe("newSendKey", () => {
  it("is unique and accepted by the API (8–80 letters, digits, - or _)", () => {
    const a = newSendKey();
    const b = newSendKey();

    expect(a).not.toBe(b);
    expect(a).toMatch(/^[A-Za-z0-9_-]{8,80}$/);
  });
});
