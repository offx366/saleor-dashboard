import { LINE_STATUS_NAMES } from "../Procurement/api";
import {
  type ArrivalState,
  type BoardLine,
  type BoardOrder,
  type BoxQuote,
  type CostBreakdown,
  type DeliveryFeed,
  type KzPlanOrder,
  type KzWay,
  type LineArrival,
  type LineChange,
  type OrderArrival,
  type RouteBox,
  type RouteId,
  type Shipment,
} from "./api";

export const MARGIN_TARGET = 0.4;
export const MARGIN_THIN = 0.35;

export const usd = (amount: number | null | undefined): string =>
  amount === null || amount === undefined
    ? "—"
    : `${amount < 0 ? "-" : ""}$${Math.abs(amount).toLocaleString("en-US", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      })}`;

/** Whole dollars for totals: "$1,682". */
export const usd0 = (amount: number | null | undefined): string =>
  amount === null || amount === undefined
    ? "—"
    : `${amount < 0 ? "-" : ""}$${Math.round(Math.abs(amount)).toLocaleString("en-US")}`;

export const kg = (grams: number): string => `${(grams / 1000).toFixed(1)} kg`;

export const marginTone = (margin: number | null | undefined): "success1" | "warning1" | "critical1" | "default2" => {
  if (margin === null || margin === undefined) {
    return "default2";
  }

  return margin >= MARGIN_TARGET ? "success1" : margin >= MARGIN_THIN ? "warning1" : "critical1";
};

export const marginLabel = (order: BoardOrder): string => {
  if (order.costStatus === "missing" || order.costStatus === "partial") {
    return "no purchase cost";
  }

  return order.margin === null || order.margin === undefined
    ? "margin —"
    : `≈ ${Math.round(order.margin * 100)}%`;
};

/** Every line's current marks, with one line changed: the API stores the full state of each line it gets. */
export const lineChanges = (
  order: BoardOrder,
  sku: string,
  change: Partial<Omit<LineChange, "sku">>,
): LineChange[] =>
  order.lines
    .filter(line => line.shipment === null)
    .map(line => ({
      sku: line.sku,
      eta: line.eta,
      route: line.route,
      ...(line.sku === sku ? change : {}),
    }));

/** Line routes that carry out the suggested split of an order no single route fits. */
export const splitChanges = (order: BoardOrder): LineChange[] =>
  order.lines
    .filter(line => line.shipment === null)
    .map(line => ({
      sku: line.sku,
      eta: line.eta,
      route: order.splitSuggestion?.[line.sku] ?? line.route,
    }));

export const describeSplit = (order: BoardOrder, names: Record<RouteId, string>): string => {
  const byRoute = new Map<string, string[]>();

  order.lines.forEach(line => {
    const route = order.splitSuggestion?.[line.sku];
    const key = route ? names[route] : "no route";

    byRoute.set(key, [...(byRoute.get(key) ?? []), shortName(line)]);
  });

  return Array.from(byRoute.entries())
    .map(([route, items]) => `${items.join(", ")} → ${route}`)
    .join("; ");
};

export const shortName = (line: BoardLine): string => {
  const name = line.name.split(/[,(:|]/)[0].trim();

  return name.length > 32 ? `${name.slice(0, 31)}…` : name;
};

export const lineTags = (line: BoardLine): string[] =>
  [
    line.flammable ? "flammable" : null,
    line.spray ? "spray" : line.drops ? "drops" : line.liquid ? "liquid" : null,
    line.kind,
  ].filter((tag): tag is string => Boolean(tag));

export interface SelectionTotals {
  orders: number;
  grams: number;
  goodsUsd: number;
}

export const selectionTotals = (orders: BoardOrder[], selected: Set<number>): SelectionTotals =>
  orders
    .filter(order => selected.has(order.number))
    .reduce<SelectionTotals>(
      (totals, order) => ({
        orders: totals.orders + 1,
        grams: totals.grams + (order.unit?.parcel_grams ?? 0),
        goodsUsd: totals.goodsUsd + (order.unit?.goods_usd ?? 0),
      }),
      { orders: 0, grams: 0, goodsUsd: 0 },
    );

export const orderList = (numbers: number[]): string => numbers.map(number => `#${number}`).join(" + ");

/** Orders grouped by the parcel they travel in, in the order they come: merged ones together. */
export const parcels = <T extends { number: number; together?: number[] | null }>(orders: T[]): T[][] => {
  const out: T[][] = [];
  const at = new Map<number, T[]>();

  orders.forEach(order => {
    const key = order.together && order.together.length > 1 ? Math.min(...order.together) : null;
    const group = key === null ? undefined : at.get(key);

    if (group) {
      group.push(order);
    } else {
      out.push([order]);

      if (key !== null) {
        at.set(key, out[out.length - 1]);
      }
    }
  });

  return out;
};

/** How many hints a box has and the most one of them saves. */
export const hintSummary = (savings: number[]): { count: number; best: number } => ({
  count: savings.length,
  best: savings.reduce((most, saving) => Math.max(most, saving), 0),
});

/** How a Kazakhstan order reaches Alexander and how far its buying is. */
export const whereNow = (row: KzPlanOrder): string => {
  const buying = row.buying ? LINE_STATUS_NAMES[row.buying].toLowerCase() : null;

  if (row.route === "KZ_mp") {
    return row.status === "ready" ? "Ozon/WB · at Alexander's" : `Ozon/WB${buying ? ` · ${buying}` : ""}`;
  }

  const from = row.route === "KZ_single" ? "packet from Minsk" : "CDEK from Minsk";

  return row.status === "ready" ? `${from} · in hand` : `${from}${buying ? ` · ${buying}` : ""}`;
};

const BUYING_RANK: Record<string, number> = {
  problem: 0,
  not_ordered: 1,
  ordered: 2,
  at_pickup: 3,
  at_smolensk: 3.4,
  in_transit_hub: 3.7,
  in_hand: 4,
};

/** How far the buying of an order's goods on this route is: its least advanced item. */
export const buyingOf = (order: BoardOrder): string | null => {
  const skus = order.unit?.skus;
  const statuses = order.lines
    .filter(line => line.shipment === null && (!skus || skus.includes(line.sku)))
    .map(line => line.procurement?.status ?? (line.status === "ready" ? "in_hand" : "ordered"));

  return statuses.length
    ? statuses.reduce((least, status) =>
        (BUYING_RANK[status] ?? 2) < (BUYING_RANK[least] ?? 2) ? status : least,
      )
    : null;
};

/** "ordered", "at pickup point", "not bought yet": for the boxes planned before their goods arrive. */
export const buyingName = (status: string | null): string =>
  status === "not_ordered"
    ? "not bought yet"
    : status && status in LINE_STATUS_NAMES
      ? LINE_STATUS_NAMES[status as keyof typeof LINE_STATUS_NAMES].toLowerCase()
      : "waiting";

/** How far a Kazakhstan order's goods are, coarse: the coloured chip on its card and the filter. */
export type KzStage = "in_hand" | "at_pickup" | "ordered" | "not_ordered" | "problem";

/** Ready to go first, then the ones on their way, then the ones that need buying or a decision. */
export const KZ_STAGES: KzStage[] = ["in_hand", "at_pickup", "ordered", "not_ordered", "problem"];

export const KZ_STAGE_FILTERS: Record<KzStage, string> = {
  in_hand: "In hand",
  at_pickup: "At pickup point",
  ordered: "Ordered",
  not_ordered: "Not bought yet",
  problem: "Problem",
};

/** How the goods reach Alexander. */
export const KZ_SOURCE: Record<string, string> = {
  KZ_mp: "Ozon/WB",
  KZ_box: "CDEK from Minsk",
  KZ_single: "Packet from Minsk",
};

export const kzStage = (row: KzPlanOrder): KzStage => {
  if (row.status === "ready") {
    return "in_hand";
  }

  if (row.buying === "at_smolensk" || row.buying === "in_transit_hub") {
    return "ordered";
  }

  return row.buying ?? "not_ordered";
};

export const kzStageName = (stage: KzStage, route: string): string => {
  if (stage === "in_hand") {
    return route === "KZ_mp" ? "At Alexander's" : "In hand in Minsk";
  }

  if (stage === "at_pickup") {
    return route === "KZ_mp" ? "At pickup: Alexander to collect" : "At pickup point";
  }

  return stage === "not_ordered" ? "Not bought yet" : LINE_STATUS_NAMES[stage];
};

/** The cards of one side: ready ones first, then by order number. */
export const byStage = (rows: KzPlanOrder[]): KzPlanOrder[] =>
  [...rows].sort(
    (a, b) => KZ_STAGES.indexOf(kzStage(a)) - KZ_STAGES.indexOf(kzStage(b)) || a.number - b.number,
  );

/** Where an order of Alexander's parcel is now: at his place, in hand in Minsk, or how far its buying is. */
export type KzPlace = "alexander" | "minsk" | Exclude<KzStage, "in_hand">;

export const KZ_PLACES: KzPlace[] = ["alexander", "minsk", "at_pickup", "ordered", "not_ordered", "problem"];

export const placeOf = (row: KzPlanOrder): KzPlace => {
  const stage = kzStage(row);

  if (stage === "in_hand") {
    return row.route === "KZ_mp" ? "alexander" : "minsk";
  }

  return stage;
};

/** "all 21 in the parcel", "18 in the parcel · 3 straight". */
export const splitText = (way: KzWay, total: number): string =>
  way.direct.length === 0
    ? `all ${total} in the parcel`
    : way.prep === 0
      ? `all ${total} straight`
      : `${way.prep} in the parcel · ${way.direct.length} straight`;

/** Postage against now: "saves $51.60", "+$298.20", "same". */
export const versus = (delta: number): string =>
  delta < -0.005 ? `saves ${usd(-delta)}` : delta > 0.005 ? `+${usd(delta)}` : "same";

/** Where one of Alexander's parcels is. */
export const PARCEL_STATUS: Record<string, string> = {
  planned: "Planned · forming",
  sent: "Packing in Minsk",
  at_hub: "At Alexander's",
};

const KZ_GROUP: RouteId[] = ["KZ_box", "KZ_mp", "KZ_single"];

/** Kazakhstan's routes share Alexander's parcels: a box of one takes orders of the others. */
export const sameRouteGroup = (a: RouteId, b: RouteId): boolean =>
  a === b || (KZ_GROUP.includes(a) && KZ_GROUP.includes(b));

/** Open orders that can still go into a box: ready ones on its route, and while it is planned the ones waiting
 * for goods too. A Kazakhstan box is Alexander's parcel: it takes orders of every Kazakhstan route. */
export const boxCandidates = (shipment: Shipment, routes: RouteBox[]): BoardOrder[] => {
  const group = KZ_GROUP.includes(shipment.route) ? KZ_GROUP : [shipment.route];
  const planned = shipment.status === "planned";
  const seen = new Set<number>(shipment.orders);

  return routes
    .filter(route => group.includes(route.route))
    .flatMap(route => (planned ? [...route.ready, ...route.waiting] : route.ready))
    .filter(order => !seen.has(order.number) && seen.add(order.number));
};

/** What a box saves against sending each of its orders straight to its buyer from the intermediary. */
export const straightSaving = (
  quote: BoxQuote | null | undefined,
): { straight: number; saving: number; share: number } | null => {
  if (!quote || quote.straightUsd === null || quote.straightUsd === undefined || !quote.straightUsd) {
    return null;
  }

  const saving = quote.straightUsd - quote.totalUsd;

  return { straight: quote.straightUsd, saving, share: saving / quote.straightUsd };
};

/** Which way is cheaper, said so it cannot be read backwards:
 * "The box is $93.63 cheaper (38%)" / "Straight is $10.59 cheaper" / "Same as straight". */
export const savingText = (saving: { saving: number; share: number }): string =>
  saving.saving > 0.005
    ? `The box is ${usd(saving.saving)} cheaper (${Math.round(saving.share * 100)}%)`
    : saving.saving < -0.005
      ? `Straight is ${usd(-saving.saving)} cheaper`
      : "Same as straight";

/** Kazpost's leg from Alexander to the US prep: small packets (2 kg each at most) or parcels (20 kg). */
export const kazpostLeg = (
  breakdown: CostBreakdown | null | undefined,
): { mode: "small packet" | "parcel"; count: number; heaviestKg: number; limitKg: number } | null => {
  const item = breakdown?.items.find(entry => /^Kazpost/.test(entry.label));

  if (!item) {
    return null;
  }

  const mode = /small packet/.test(item.label) ? "small packet" : "parcel";
  const weights = [...item.detail.matchAll(/([\d.]+) kg/g)].map(match => Number(match[1]));

  return {
    mode,
    count: Number(item.detail.match(/^(\d+) ×/)?.[1] ?? 1),
    heaviestKg: weights.length ? Math.max(...weights) : 0,
    limitKg: mode === "small packet" ? 2 : 20,
  };
};

/** Whether the boxes being packed are saved on the server. */
export interface SaveState {
  state: "saved" | "saving" | "failed";
  at: Date | null;
}

/** "✓ Saved 08:09" / "✓ Saved" / "Saving…" / "⚠ Not saved yet". */
export const saveText = (saved: SaveState): string =>
  saved.state === "saving"
    ? "Saving…"
    : saved.state === "failed"
      ? "⚠ Not saved yet: kept in this browser"
      : saved.at
        ? `✓ Saved ${saved.at.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`
        : "✓ Saved for every device";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "2026-11-13" → "13 Nov". */
export const dayText = (iso: string): string => {
  const [, month, day] = iso.slice(0, 10).split("-").map(Number);

  return `${day} ${MONTHS[month - 1] ?? ""}`.trim();
};

/** "13–14 Nov", "30 Nov–2 Dec", "13 Nov". */
export const rangeText = (from: string | null, to: string | null): string => {
  const end = to ?? from;

  if (!end) {
    return "";
  }

  if (!from || from.slice(0, 10) === end.slice(0, 10)) {
    return dayText(end);
  }

  const [a, b] = [dayText(from), dayText(end)];
  const [dayA, monthA] = a.split(" ");
  const [dayB, monthB] = b.split(" ");

  return monthA === monthB ? `${dayA}–${dayB} ${monthB}` : `${a}–${b}`;
};

export const MARKETPLACE_SHORT: Record<string, string> = { wildberries: "WB", ozon: "Ozon" };

const ARRIVAL_NAMES: Record<ArrivalState, string> = {
  unknown: "on the list",
  preparing: "being prepared",
  delayed: "delayed",
  in_transit: "on the way",
  ready_for_pickup: "at the pickup point",
};

/** One line on a delivery list: "WB: on the way · 13–14 Nov", "Ozon: at the pickup point until 18 Nov". */
export const lineArrivalText = (arrival: LineArrival): string => {
  const source = MARKETPLACE_SHORT[arrival.source] ?? arrival.source;

  if (arrival.gone) {
    return `${source}: left the delivery list ${dayText(arrival.gone)}: collected?`;
  }

  if (arrival.state === "ready_for_pickup") {
    return `${source}: at the pickup point${arrival.pickupUntil ? ` until ${dayText(arrival.pickupUntil)}` : ""}`;
  }

  const when = rangeText(arrival.from, arrival.to);
  const part = arrival.covered < arrival.qty ? ` · ${arrival.covered} of ${arrival.qty} on the list` : "";

  return `${source}: ${ARRIVAL_NAMES[arrival.state]}${when ? ` · ${when}` : ", no date yet"}${
    arrival.missed ? ` (was due ${dayText(arrival.missed)})` : ""
  }${part}`;
};

/** An order: "arrives 13–14 Nov", "at the pickup point until 18 Nov", "on the way, no date yet". */
export const arrivalText = (arrival: OrderArrival | null | undefined): string | null => {
  if (!arrival) {
    return null;
  }

  const missing = arrival.waiting - arrival.onList - arrival.gone;
  const tail = missing > 0 ? ` · ${missing} item${missing === 1 ? "" : "s"} not on the WB/Ozon lists` : "";

  if (arrival.by) {
    return `arrives ${rangeText(arrival.from, arrival.by)}${arrival.delayed ? " · delayed" : ""}${tail}`;
  }

  if (arrival.state === "ready_for_pickup") {
    return `at the pickup point${arrival.pickupUntil ? ` until ${dayText(arrival.pickupUntil)}` : ""}${tail}`;
  }

  return arrival.state ? `${ARRIVAL_NAMES[arrival.state]}, no date yet${tail}` : `left the list: collected?${tail}`;
};

/** When an order's goods are all with the intermediary: now, at the pickup point (to collect), on a day, or not
 * known (on the lists without a date, or not on them: not bought yet, or bought elsewhere). */
export type ArrivalWhen =
  | { kind: "now" }
  | { kind: "pickup" }
  | { kind: "day"; day: string }
  | { kind: "unknown"; why: string };

export const arrivalWhen = (row: KzPlanOrder): ArrivalWhen => {
  if (row.status === "ready") {
    return { kind: "now" };
  }

  const arrival = row.arrival;
  const listed = arrival ? arrival.onList + arrival.gone : 0;

  if (arrival && listed >= arrival.waiting) {
    if (arrival.by) {
      return { kind: "day", day: arrival.by };
    }

    if (arrival.state === "ready_for_pickup" || arrival.state === null) {
      return { kind: "pickup" };
    }

    return { kind: "unknown", why: "on the WB/Ozon list without a date" };
  }

  if (!arrival && row.buying === "at_pickup") {
    return { kind: "pickup" };
  }

  return {
    kind: "unknown",
    why:
      row.buying === "not_ordered" || row.buying === null
        ? "not bought yet"
        : row.buying === "problem"
          ? "a buying problem"
          : row.buying === "at_smolensk"
            ? "at Smolensk hub"
            : row.buying === "in_transit_hub"
              ? "in transit via Evropochta"
              : "not on the WB/Ozon delivery lists",
  };
};

/** One step of the arrival timeline: the orders whose goods are all there by then, and every order before. */
export interface ArrivalStep {
  key: string;
  label: string;
  /** The orders this step adds. */
  numbers: number[];
  /** Every order ready by this step. */
  total: number[];
}

/** The orders of Alexander's parcel by when their goods are all at his place: in hand now, at the pickup point,
 * then each expected day (a box of a step can leave that day); the ones nobody can date apart. */
export const arrivalSteps = (
  rows: KzPlanOrder[],
): { steps: ArrivalStep[]; unknown: Array<{ number: number; why: string }> } => {
  const now: number[] = [];
  const pickup: number[] = [];
  const days = new Map<string, number[]>();
  const unknown: Array<{ number: number; why: string }> = [];

  rows.forEach(row => {
    const when = arrivalWhen(row);

    if (when.kind === "now") {
      now.push(row.number);
    } else if (when.kind === "pickup") {
      pickup.push(row.number);
    } else if (when.kind === "day") {
      days.set(when.day, [...(days.get(when.day) ?? []), row.number]);
    } else {
      unknown.push({ number: row.number, why: when.why });
    }
  });

  const raw: Array<Omit<ArrivalStep, "total">> = [
    ...(now.length ? [{ key: "now", label: "In hand now", numbers: now }] : []),
    ...(pickup.length ? [{ key: "pickup", label: "At the pickup point", numbers: pickup }] : []),
    ...[...days.keys()].sort().map(day => ({ key: day, label: `By ${dayText(day)}`, numbers: days.get(day) ?? [] })),
  ];
  const steps: ArrivalStep[] = [];

  raw.forEach(step =>
    steps.push({ ...step, total: [...(steps[steps.length - 1]?.total ?? []), ...step.numbers] }),
  );

  return { steps, unknown };
};

/** When a box being packed has all its goods: the latest of its orders, the ones nobody can date, and the one
 * order that holds it back two days or more after the rest. */
export const boxReadiness = (
  numbers: number[],
  rows: Map<number, KzPlanOrder>,
): {
  by: string | null;
  allInHand: boolean;
  unknown: number[];
  late: { number: number; day: string; rest: string | null } | null;
} => {
  const dated: Array<{ number: number; day: string }> = [];
  const unknown: number[] = [];
  let waiting = 0;

  numbers.forEach(number => {
    const row = rows.get(number);

    if (!row) {
      return;
    }

    const when = arrivalWhen(row);

    if (when.kind !== "now") {
      waiting += 1;
    }

    if (when.kind === "day") {
      dated.push({ number, day: when.day });
    } else if (when.kind === "unknown") {
      unknown.push(number);
    }
  });
  dated.sort((a, b) => a.day.localeCompare(b.day));

  const last = dated[dated.length - 1];
  const before = dated[dated.length - 2];
  const gap = last && before ? (Date.parse(last.day) - Date.parse(before.day)) / 86_400_000 : 0;
  const late =
    last && gap >= 2 && dated.filter(entry => entry.day === last.day).length === 1
      ? { number: last.number, day: last.day, rest: before?.day ?? null }
      : null;

  return { by: last?.day ?? null, allInHand: waiting === 0, unknown, late };
};

/** How fresh the delivery lists are: "WB list read 14:16 · Ozon list read 14:16", or what is wrong. */
export const feedText = (
  deliveries: Partial<Record<string, DeliveryFeed>> | undefined,
): { text: string; stale: boolean } | null => {
  const entries = Object.entries(deliveries ?? {}).filter(
    (entry): entry is [string, DeliveryFeed] => entry[1] !== undefined,
  );

  if (entries.length === 0) {
    return null;
  }

  const time = (iso: string): string => {
    const at = new Date(iso);
    const today = new Date().toDateString() === at.toDateString();

    return today
      ? at.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
      : `${dayText(at.toISOString())} ${at.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`;
  };
  const parts = entries.map(([source, feed]) => {
    const name = MARKETPLACE_SHORT[source] ?? source;

    if (!feed.fetchedAt) {
      return `${name} list not read yet`;
    }

    return feed.stale
      ? `${name} list last read ${time(feed.fetchedAt)} (the computer is off?)`
      : `${name} list read ${time(feed.fetchedAt)}`;
  });

  return { text: parts.join(" · "), stale: entries.some(([, feed]) => feed.stale) };
};
