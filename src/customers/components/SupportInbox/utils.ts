import { type Shop, type TicketRow, type TicketStatus } from "./api";

export type Tab = "reply" | TicketStatus | "all" | "accounts";

export const TABS: Array<{ value: Tab; label: string }> = [
  { value: "reply", label: "Need a reply" },
  { value: "new", label: "Unread" },
  { value: "waiting_us", label: "Waiting for us" },
  { value: "waiting_customer", label: "Waiting customer" },
  { value: "resolved", label: "Resolved" },
  { value: "spam", label: "Spam" },
  { value: "all", label: "All" },
  { value: "accounts", label: "Junk accounts" },
];

export const STATUS_LABELS: Record<TicketStatus, string> = {
  new: "Unread",
  waiting_us: "Waiting for us",
  waiting_customer: "Waiting customer",
  resolved: "Resolved",
  spam: "Spam",
};

export const NEEDS_REPLY: TicketStatus[] = ["new", "waiting_us"];

export const CHANNEL_LABELS: Record<string, string> = { email: "Email", chat: "Chatwoot", hermes: "Hermes" };

export const LAST_BY_LABELS: Record<string, string> = {
  customer: "Customer",
  support: "We",
  you: "We · you",
  hermes: "We · Hermes",
  bot: "Bot",
};

export type SortOrder = "wait" | "newest";

export interface Filters {
  tab: Tab;
  shop: Shop | "";
  channel: string;
  query: string;
  sort: SortOrder;
}

export const DEFAULT_FILTERS: Filters = { tab: "reply", shop: "", channel: "", query: "", sort: "newest" };

/** "45 min", "7 h", "3 d 4 h"; null → "—". */
export const formatWait = (seconds: number | null | undefined): string => {
  if (seconds === null || seconds === undefined || seconds < 0) {
    return "—";
  }

  const hours = seconds / 3600;

  if (hours < 1) {
    return `${Math.max(1, Math.round(seconds / 60))} min`;
  }

  if (hours < 24) {
    return `${Math.floor(hours)} h`;
  }

  const days = Math.floor(hours / 24);
  const rest = Math.floor(hours - days * 24);

  return rest ? `${days} d ${rest} h` : `${days} d`;
};

/** How loud a wait is: over 2 days critical, over 12 hours warning. */
export const waitTone = (seconds: number | null | undefined): "critical" | "warning" | "calm" | "none" => {
  if (seconds === null || seconds === undefined) {
    return "none";
  }

  if (seconds > 2 * 86400) {
    return "critical";
  }

  if (seconds > 12 * 3600) {
    return "warning";
  }

  return "calm";
};

/** The live wait, counted from the first unanswered customer message, as of ``nowSeconds``. */
export const liveWait = (ticket: TicketRow, nowSeconds: number): number | null =>
  ticket.waitingSince && NEEDS_REPLY.includes(ticket.status) ? Math.max(0, nowSeconds - ticket.waitingSince) : null;

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "12 Nov 15:35" in the viewer's time zone; adds the year when it is not this year. */
export const formatAt = (seconds: number | null | undefined, now = new Date()): string => {
  if (!seconds) {
    return "—";
  }

  const date = new Date(seconds * 1000);
  const time = `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
  const year = date.getFullYear() !== now.getFullYear() ? ` ${date.getFullYear()}` : "";

  return `${date.getDate()} ${MONTHS[date.getMonth()]}${year} ${time}`;
};

export const tabMatches = (tab: Tab, status: TicketStatus): boolean => {
  if (tab === "reply") {
    return NEEDS_REPLY.includes(status);
  }

  if (tab === "all") {
    return status !== "spam";
  }

  return tab === status;
};

const haystack = (ticket: TicketRow): string =>
  [
    ticket.name,
    ticket.email,
    ticket.subject,
    ticket.snippet,
    ...ticket.orderNumbers.map(number => `#${number} ${number}`),
    ...(ticket.order?.items.map(item => item.name) ?? []),
  ]
    .join(" ")
    .toLowerCase();

export const filterTickets = (tickets: TicketRow[], filters: Filters, nowSeconds: number): TicketRow[] => {
  const needle = filters.query.trim().toLowerCase().replace(/^#/, "");
  const shown = tickets.filter(
    ticket =>
      (needle ? true : tabMatches(filters.tab, ticket.status)) &&
      (!filters.shop || ticket.store === filters.shop) &&
      (!filters.channel || ticket.channels.includes(filters.channel)) &&
      (!needle || haystack(ticket).includes(needle)),
  );

  return [...shown].sort((a, b) => {
    if (filters.sort === "wait") {
      const waitA = liveWait(a, nowSeconds) ?? -1;
      const waitB = liveWait(b, nowSeconds) ?? -1;

      if (waitA !== waitB) {
        return waitB - waitA;
      }
    }

    return (b.lastAt ?? 0) - (a.lastAt ?? 0);
  });
};

export const tabCounts = (tickets: TicketRow[]): Record<Tab, number> => {
  const counts = Object.fromEntries(TABS.map(({ value }) => [value, 0])) as Record<Tab, number>;

  tickets.forEach(ticket => {
    TABS.forEach(({ value }) => {
      if (value !== "accounts" && tabMatches(value, ticket.status)) {
        counts[value] += 1;
      }
    });
  });

  return counts;
};

export interface Summary {
  needReply: number;
  newCount: number;
  oldestWait: number | null;
  waitingCustomer: number;
  rescued: number;
  spam: number;
}

export const summarize = (tickets: TicketRow[], nowSeconds: number): Summary => {
  const waits = tickets.map(ticket => liveWait(ticket, nowSeconds)).filter((w): w is number => w !== null);

  return {
    needReply: tickets.filter(ticket => NEEDS_REPLY.includes(ticket.status)).length,
    newCount: tickets.filter(ticket => ticket.status === "new").length,
    oldestWait: waits.length ? Math.max(...waits) : null,
    waitingCustomer: tickets.filter(ticket => ticket.status === "waiting_customer").length,
    rescued: tickets.filter(ticket => ticket.junkRescued && ticket.status !== "spam").length,
    spam: tickets.filter(ticket => ticket.status === "spam").length,
  };
};

export const displayName = (ticket: Pick<TicketRow, "name" | "email" | "anonymous">): string =>
  ticket.name || ticket.email || (ticket.anonymous ? "Website visitor" : "Unknown");

/** A fresh idempotency key for one press of Send. */
export const newSendKey = (): string =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID().replace(/-/g, "")
    : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`;

export const PAYMENT_LABELS: Record<string, string> = {
  full: "Paid",
  overcharged: "Overpaid",
  partial: "Partly paid",
  none: "Not paid",
  refunded: "Refunded",
};
