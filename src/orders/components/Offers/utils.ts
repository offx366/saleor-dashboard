import {
  type AcceptGives,
  type Economics,
  type OfferAction,
  type OfferRow,
  type OfferStatus,
  type Shop,
} from "./api";

export const SHOP_NAMES: Record<Shop, string> = { ghw: "GlobalHealingWeb", rus: "RusLibrary" };

export const STATUS_LABELS: Record<OfferStatus, string> = {
  needs_reply: "Needs reply",
  waiting_customer: "Waiting for customer",
  expired: "Expired, no reply",
  accepted: "Accepted, not bought",
  bought: "Bought",
  declined: "Declined",
};

export type Tab = OfferStatus | "all";

export const TABS: Array<{ value: Tab; label: string }> = [
  { value: "needs_reply", label: "Needs reply" },
  { value: "waiting_customer", label: "Waiting for customer" },
  { value: "expired", label: "Expired" },
  { value: "accepted", label: "Accepted" },
  { value: "bought", label: "Bought" },
  { value: "declined", label: "Declined" },
  { value: "all", label: "All" },
];

export const FLOORS = [0.25, 0.3, 0.35, 0.4];
export const DEFAULT_FLOOR = 0.3;

export interface Filters {
  tab: Tab;
  shop: Shop | "";
  query: string;
}

export const DEFAULT_FILTERS: Filters = { tab: "needs_reply", shop: "", query: "" };

export const formatMoney = (value: number | null | undefined, currency = "USD"): string => {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return "—";
  }

  const sign = value < 0 ? "−" : "";
  const abs = Math.abs(value);
  const digits = abs >= 1000 ? 0 : 2;
  const text = abs.toLocaleString("en-US", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });

  return `${sign}${currency === "USD" ? "$" : ""}${text}${currency === "USD" ? "" : ` ${currency}`}`;
};

export const formatPct = (value: number | null | undefined): string =>
  value === null || value === undefined || !Number.isFinite(value)
    ? "—"
    : `${Math.round(value * 100)}%`;

export type Tone = "good" | "ok" | "low" | "none";

/** Green at the catalog's own target, amber down to the owner's floor, red below it. */
export const marginTone = (
  margin: number | null | undefined,
  floor: number,
  target: number,
): Tone => {
  if (margin === null || margin === undefined || !Number.isFinite(margin)) {
    return "none";
  }

  if (margin >= target) {
    return "good";
  }

  return margin >= floor - 1e-9 ? "ok" : "low";
};

/** How far below the price the customer saw their offer is. */
export const discount = (row: OfferRow): number | null =>
  row.buyerPrice && row.listPrice ? 1 - row.buyerPrice / row.listPrice : null;

export const secondsSince = (iso: string | null | undefined, nowMs: number): number | null => {
  const at = iso ? Date.parse(iso) : NaN;

  return Number.isFinite(at) ? Math.max(0, Math.floor((nowMs - at) / 1000)) : null;
};

export const formatWait = (seconds: number | null): string => {
  if (seconds === null) {
    return "—";
  }

  if (seconds < 3600) {
    return "<1 h";
  }

  if (seconds < 48 * 3600) {
    return `${Math.floor(seconds / 3600)} h`;
  }

  return `${Math.floor(seconds / 86400)} d`;
};

export const waitTone = (seconds: number | null): "critical" | "warning" | "calm" => {
  if (seconds !== null && seconds > 72 * 3600) {
    return "critical";
  }

  return seconds !== null && seconds > 24 * 3600 ? "warning" : "calm";
};

export const formatAt = (iso: string | null | undefined): string => {
  const at = iso ? new Date(iso) : null;

  if (!at || Number.isNaN(at.getTime())) {
    return "—";
  }

  const pad = (n: number): string => String(n).padStart(2, "0");

  return `${pad(at.getDate())}.${pad(at.getMonth() + 1)}.${String(at.getFullYear()).slice(2)} ${pad(at.getHours())}:${pad(at.getMinutes())}`;
};

const matches = (row: OfferRow, query: string): boolean => {
  const q = query.trim().toLowerCase();

  if (!q) {
    return true;
  }

  return [
    row.product.name,
    row.product.sku,
    row.customer.email,
    row.customer.name,
    row.order?.number?.toString(),
  ]
    .filter(Boolean)
    .some(value => String(value).toLowerCase().includes(q));
};

/** A search looks through every status, like the Support inbox. */
export const filterOffers = (rows: OfferRow[], filters: Filters): OfferRow[] =>
  rows.filter(
    row =>
      (!filters.shop || row.shop === filters.shop) &&
      (filters.query.trim()
        ? matches(row, filters.query)
        : filters.tab === "all" || row.status === filters.tab),
  );

export const tabCounts = (rows: OfferRow[], shop: Shop | ""): Record<Tab, number> => {
  const out = Object.fromEntries(TABS.map(({ value }) => [value, 0])) as Record<Tab, number>;

  rows
    .filter(row => !shop || row.shop === shop)
    .forEach(row => {
      out[row.status] += 1;
      out.all += 1;
    });

  return out;
};

const nice = (value: number): number =>
  value >= 20 ? Math.ceil(value - 1e-9) - 0.01 : Math.ceil(value * 2 - 1e-9) / 2;

/** A first counter: halfway to our price, never under the lowest price for the floor, always under the
 * price the customer saw (both bots refuse a counter at or above it).  Null when only Accept makes sense. */
export const suggestCounter = (row: OfferRow): number | null => {
  if (!row.counterMax || !row.listPrice) {
    return null;
  }

  const buyer = row.buyerPrice ?? 0;
  const wanted = Math.max(row.lowestPrice ?? 0, (buyer + row.listPrice) / 2);
  const price = Math.min(nice(Math.min(wanted, row.counterMax)), row.counterMax);

  return price > buyer + 0.005 ? Math.round(price * 100) / 100 : null;
};

export const counterProblem = (row: OfferRow, price: number | null): string | null => {
  if (price === null || !Number.isFinite(price) || price <= 0) {
    return "Enter your price";
  }

  if (row.counterMax !== null && price > row.counterMax + 1e-9) {
    return `A counter must be below ${formatMoney(row.listPrice, row.currency)}, the price the customer saw`;
  }

  if (row.buyerPrice !== null && price <= row.buyerPrice + 1e-9) {
    return `That is not above their ${formatMoney(row.buyerPrice, row.currency)}: accept the offer instead`;
  }

  if (row.countersLeft === 0) {
    return "Both counter offers are used: accept or decline";
  }

  return null;
};

/** What pressing the button does, in the owner's words.  The email itself is the bot's. */
export const outcomeText = (
  row: OfferRow,
  action: OfferAction,
  price: number | null,
  acceptGives: AcceptGives,
): string[] => {
  const money = (value: number | null): string => formatMoney(value, row.currency);
  const lines: string[] = [];

  if (row.reopen) {
    lines.push("The offer ran out of time, so the bot first reopens it for 7 days.");
  }

  if (action === "accept") {
    lines.push(`Agrees to ${money(row.buyerPrice)} for one unit.`);
    lines.push(
      acceptGives === "coupon"
        ? "The bot makes a private coupon for this book, valid 12 hours, and emails the customer to use it."
        : acceptGives === "checkout_price"
          ? "The customer gets the bot's email to buy at this price from their account within 12 hours."
          : "The customer gets the bot's “offer approved” email. Agreed-price checkout is off in the pharmacy, so the email asks them to contact support before buying.",
    );
  } else if (action === "counter") {
    lines.push(
      `Sends your price, ${money(price)}. The customer gets the bot's email to accept, decline or counter.`,
    );

    if (row.countersLeft !== null) {
      lines.push(
        row.countersLeft > 1
          ? `You have ${row.countersLeft} counter offers for this negotiation; this uses one.`
          : "This is your last counter offer for this negotiation.",
      );
    }
  } else {
    lines.push(
      "Closes the negotiation. The customer gets the bot's email that the offer was declined.",
    );
  }

  lines.push("Telegram gets the same update as a button press there.");

  return lines;
};

export const HISTORY_LABELS: Record<string, string> = {
  "buyer:created_offer": "Customer offered",
  "buyer:counter_offer": "Customer countered",
  "buyer:accepted_counter": "Customer accepted our counter",
  "buyer:declined": "Customer declined",
  "supplier:counter_offer": "We countered",
  "supplier:approved": "We accepted",
  "supplier:declined": "We declined",
  "supplier:reopened": "Reopened for 7 days",
  "supplier:qa_completed": "QA check",
  "system:voucher_created": "Coupon created",
  "system:voucher_error": "Coupon failed",
};

export interface TimelineEntry {
  at: string | null;
  label: string;
  amount: number | null;
  who: "customer" | "us" | "system";
  via?: string;
}

export const timeline = (row: OfferRow): TimelineEntry[] => {
  const history: TimelineEntry[] = row.history.map(entry => ({
    at: entry.at,
    label:
      HISTORY_LABELS[`${entry.actor}:${entry.action}`] ??
      `${entry.actor ?? ""} ${entry.action ?? ""}`.trim(),
    amount: entry.action === "voucher_created" ? null : entry.amount,
    who: entry.actor === "buyer" ? "customer" : entry.actor === "supplier" ? "us" : "system",
  }));
  const used = new Set<number>();

  // Mark our answers that came from the Dashboard (the bot does not know who pressed).
  row.dashboard.forEach(action => {
    const at = Date.parse(action.at);
    const match = history.findIndex(
      (entry, index) =>
        !used.has(index) &&
        entry.who === "us" &&
        entry.label !== HISTORY_LABELS["supplier:reopened"] &&
        Math.abs(Date.parse(entry.at ?? "") - at) < 5 * 60_000,
    );

    if (match >= 0) {
      used.add(match);
      history[match] = { ...history[match], via: `Dashboard · ${action.by}` };
    }
  });

  return history;
};

export const netLine = (econ: Economics | null, currency: string): string =>
  econ ? `${formatMoney(econ.net, currency)} · ${formatPct(econ.margin)}` : "—";
