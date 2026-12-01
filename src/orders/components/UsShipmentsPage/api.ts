import { createFetch } from "@dashboard/legacy-sdk";

import { type LineStatus } from "../Procurement/api";

const ORDER_OPS_API = "https://api.ruslibrary.com/order-ops/api";
const authenticatedFetch = createFetch({ refreshOnUnauthorized: false });

export type RouteId = "AM_box" | "KZ_box" | "KZ_single" | "UK_box" | "PL_box" | "KZ_mp";
export const HOLD = "HOLD";
export type RouteChoice = RouteId | typeof HOLD;
export const ROUTE_IDS: RouteId[] = ["KZ_box", "UK_box", "PL_box", "AM_box", "KZ_single", "KZ_mp"];
export const ROUTE_NAMES: Record<RouteId, string> = {
  KZ_box: "Kazakhstan box",
  KZ_single: "Kazakhstan packet",
  UK_box: "UK box",
  AM_box: "Armenia box",
  PL_box: "Poland box (Meest)",
  KZ_mp: "Kazakhstan · Ozon/WB",
};

/** Where the intermediary sends an order: with the box to the US prep, or straight to its buyer. */
export type Dest = "prep" | "direct";
export const DEST_NAMES: Record<Dest, string> = {
  prep: "Via the US prep",
  direct: "Straight to the buyer",
};
/** Ozon/WB pickup points in Ust-Kamenogorsk where Alexander collects the orders. */
export const KZ_PICKUP = "WB: Vinogradova 19 · Ozon: Potanina 15b (Ust-Kamenogorsk)";

export interface LineProcurement {
  status: LineStatus;
  auto: LineStatus;
  manual: boolean;
  assumed: boolean;
  covered: number;
  /** The Ozon/WB delivery list moved it forward (ordered → at the pickup point). */
  listed?: boolean;
}

/** How far a position on the Ozon/WB delivery list is. */
export type ArrivalState = "unknown" | "preparing" | "delayed" | "in_transit" | "ready_for_pickup";

/** What the Ozon/WB delivery lists (read on the owner's computer) say about an order line's goods. */
export interface LineArrival {
  source: "wildberries" | "ozon";
  /** The position's title on the marketplace. */
  title: string;
  qty: number;
  /** How many of the line's units the list shows. */
  covered: number;
  state: ArrivalState;
  statusText: string | null;
  from: string | null;
  to: string | null;
  /** The marketplace's own words for the date ("Ожидаем 13 – 14 ноября"). */
  text: string | null;
  pickupUntil: string | null;
  /** A day the marketplace missed (WB). */
  missed: string | null;
  lastEvent: string | null;
  /** How surely the title names this product (1 = the same product id). */
  score: number | null;
  how: string | null;
  firstSeen: string;
  lastSeen: string;
  readySince: string | null;
  /** It left the active list then: collected, or cancelled (nobody confirmed which). */
  gone: string | null;
  observedAt: string | null;
}

/** When an order's goods still on the way arrive, by the Ozon/WB delivery lists. */
export interface OrderArrival {
  /** The least advanced state of its lines on a list; null when every listed line left the list. */
  state: ArrivalState | null;
  /** The latest expected day of its lines on the way (the order is complete then). */
  by: string | null;
  from: string | null;
  /** Lines with a date. */
  dated: number;
  /** Lines on a list now. */
  onList: number;
  /** Lines not in hand yet. */
  waiting: number;
  /** Lines that left a list (collected?). */
  gone: number;
  pickupUntil: string | null;
  delayed: boolean;
  sources: string[];
}

/** One marketplace's delivery list: when it was read and what no order line matched. */
export interface DeliveryFeed {
  observedAt: string | null;
  fetchedAt: string | null;
  /** Not read for more than two hours (the computer is off, or the API stopped). */
  stale: boolean;
  positions: number;
  lines: number;
  unmatched: Array<{
    title: string;
    qty: number;
    state: ArrivalState;
    from: string | null;
    to: string | null;
  }>;
  error: string | null;
  errorAt: string | null;
}

export interface BoardLine {
  procurement?: LineProcurement | null;
  arrival?: LineArrival | null;
  sku: string;
  name: string;
  qty: number;
  status: "ready" | "waiting";
  eta: string | null;
  route: RouteId | null;
  shipment: number | null;
  kind: string;
  liquid: boolean;
  drops: boolean;
  spray: boolean;
  flammable: boolean;
  grams: number;
  image: string | null;
  /** The owner does not send it: out of the weight, postage, purchase cost and buying lists; the money stays. */
  skipped?: boolean;
}

export interface DestinationPrice {
  boxTotal?: number;
  postage: number;
  net: number | null;
  margin: number | null;
}

export type DestinationQuote = Record<Dest, DestinationPrice> & { selected: Dest; automatic?: boolean; directEnabled?: boolean; directTolerance?: number };

export interface BoardUnit {
  projectedQuote?: DestinationQuote | null;
  readyQuote?: DestinationQuote | null;
  route: RouteId;
  skus: string[];
  parcel_grams: number;
  goods_usd?: number;
  status: "ready" | "waiting" | "shipped";
  cost: number | null;
  shipment: number | null;
}

export interface BoardOrder {
  number: number;
  orderId: string;
  store: string;
  customer: string;
  created: string;
  revenue?: number;
  net?: number;
  margin?: number | null;
  costStatus?: string;
  route: string | null;
  status: "ready" | "waiting" | "hand" | "held" | "shipped";
  override: RouteChoice | null;
  auto: boolean;
  warning: string | null;
  notes: string[];
  splitSuggestion: Record<string, RouteId | null> | null;
  postage: number | null;
  parcelGrams: number;
  units: BoardUnit[];
  lines: BoardLine[];
  /** Items the owner does not send (shown crossed out; the order total still counts in full). */
  skipped?: BoardLine[];
  /** Silently reopened from an earlier fulfillment and awaiting onward UK/hub -> US dispatch. */
  reopened?: boolean;
  trackingHold?: boolean;
  unit?: BoardUnit;
  /** The orders of the parcel it is merged into (itself included). */
  together?: number[] | null;
  /** The owner's choice of where the intermediary sends it; null = the cheaper way. */
  dest?: Dest | null;
  /** Not bought yet for Kazakhstan: what buying it on Ozon/WB for Alexander saves all Kazakhstan boxes. */
  marketplace?: { saving: number } | null;
  arrival?: OrderArrival | null;
}

/** Orders in one box going to the same address, not merged yet: what one parcel would save. */
export interface MergeHint {
  orders: number[];
  saving: number;
  customers: string[];
  /** "the same address", "the same buyer e-mail", "the same name and ZIP" */
  reason?: string;
  sameAddress?: boolean;
}

/** An order that costs less in another box being packed, or in a new box on another route. */
export interface MoveHint {
  order: number;
  /** The box being packed to put it in; null = a new box on `route`. */
  toBox: string | null;
  toName: string;
  route: RouteId;
  saving: number;
  grams: number;
}

/** A ready order not packed yet that makes this box cheaper per order. */
export interface AddHint {
  order: number;
  customer: string;
  grams: number;
  extraUsd: number;
  perOrderNow: number;
  perOrderAfter: number;
  saving: number;
  /** Not in hand yet: the box is planned before its goods arrive. */
  waiting?: boolean;
}

export interface BoxAdvice {
  kind: "note" | "split";
  text: string;
  saving: number;
  total?: number;
  parts?: Array<{ orders: number[]; grams: number; usd: number }>;
}

export interface BreakdownItem {
  label: string;
  usd: number;
  detail: string;
  /** Which part of the trip: to the intermediary ("first"), the box to the US prep, or straight to the buyers. */
  side?: "first" | "prep" | "direct";
}

export interface BreakdownOrder {
  number: number;
  grams: number;
  prepUsd: number;
  lastUsd: number;
  lastLabel: string;
  /** A merged parcel: its orders. */
  together?: number[];
  /** The way not taken ("straight to the buyer" / "via the US prep") and how much more the box would cost. */
  otherWay?: string;
  otherUsd?: number;
}

/** What a box costs, leg by leg; the items add up to totalUsd. */
export interface CostBreakdown {
  route: RouteId;
  boxGrams: number;
  sharedUsd: number;
  items: BreakdownItem[];
  orders: BreakdownOrder[];
  totalUsd: number;
  /** How the price is reached: what to tell the intermediaries. */
  how?: string[];
  /** Orders that go straight from the intermediary to their buyers. */
  direct?: number[];
}

export interface RouteBox {
  route: RouteId;
  label: string;
  ready: BoardOrder[];
  waiting: BoardOrder[];
  breakdown?: CostBreakdown | null;
  boxGrams: number;
  cdekBoxes: number;
  goodsUsd: number;
  estCostUsd: number;
  valueWarning: string | null;
  /** Every Kazakhstan order not bought yet bought on Ozon/WB: no CDEK box from Minsk. */
  marketplaceAll?: { orders: number[]; saving: number; minskLeft: number[] } | null;
}

/** planned: formed and saved, its goods may still be on the way; then packed in Minsk, at the intermediary… */
export type ShipmentStatus = "planned" | "sent" | "at_hub" | "at_prep" | "delivered";

export const SHIPMENT_STATUSES: ShipmentStatus[] = ["sent", "at_hub", "at_prep", "delivered"];

export const SHIPMENT_STATUS_NAMES: Record<ShipmentStatus, string> = {
  planned: "Planned · forming",
  sent: "Packing in Minsk",
  at_hub: "At the intermediary",
  at_prep: "At the US prep",
  delivered: "Delivered to buyers",
};

export interface ShipmentLine {
  sku: string;
  name: string;
  qty: number;
  price: number;
  image: string | null;
}

export interface ShipmentOrder {
  destinationQuote?: DestinationQuote | null;
  lastMile?: { tracking: string; stage: string; postage: number | null };
  omitted?: boolean;
  fulfilled?: boolean;
  reopened?: boolean;
  trackingHold?: boolean;
  reopenedFromBox?: boolean;

  number: number;
  orderId: string | null;
  store: "pharmacy" | "books";
  customer: string;
  parcelGrams: number;
  estCostUsd: number;
  costUsd: number;
  revenue?: number | null;
  net?: number | null;
  margin?: number | null;
  lines: ShipmentLine[];
  together?: number[] | null;
  /** Its own route when it is not the box's (Alexander's parcel: Ozon/WB orders in a Kazakhstan box). */
  route?: RouteId;
  /** How far the buying of its goods in this box is (open orders only). */
  buying?: LineStatus | null;
  /** Its goods in this box are still on the way. */
  waiting?: boolean;
  arrival?: OrderArrival | null;
}

export interface ShipmentComment {
  id: number;
  body: string;
  by: string | null;
  at: string;
}

export interface Shipment {
  progress?: {
    phase: "planned" | "moving" | "prep" | "lastMile" | "delivered";
    parcels: number;
    labels: number;
    handedOff: number;
    delivered: number;
    issues: number;
    latestScan?: string;
  };
  ledger?: { transport: number; prep: number; labels: number; note: string };

  id: number;
  route: RouteId;
  label: string;
  shippedAt: string;
  tracking: string | null;
  note: string | null;
  createdBy: string | null;
  boxGrams: number | null;
  estCostUsd: number | null;
  actualCostUsd: number | null;
  orders: number[];
  status?: ShipmentStatus;
  details?: ShipmentOrder[];
  breakdown?: CostBreakdown | null;
  /** Sent before breakdowns were kept: rebuilt from the frozen weights at today's tariffs. */
  breakdownRecomputed?: boolean;
  comments?: ShipmentComment[];
  /** The same box sent the cheapest way known now, when that saves money while it is on its way. */
  better?: { usd: number; saving: number; how: string[] } | null;
  mergeHints?: MergeHint[];
  /** A box still in Minsk ("Packing in Minsk") or planned: how to pack it cheaper. */
  packing?: PackingAdvice | null;
  /** Orders whose goods are still on the way (planned boxes). */
  waiting?: number[];
}

export interface PackingAdvice {
  moves: Array<Omit<MoveHint, "toBox"> & { toBox: number | null }>;
  adds: AddHint[];
  split: BoxAdvice | null;
  tier: BoxQuote["tier"];
}

/** One Kazakhstan order in Alexander's plan: the box to the US prep or straight to its buyer. */
export interface KzPlanOrder {
  number: number;
  /** How it reaches Alexander: bought on Ozon/WB (KZ_mp) or in the CDEK box from Minsk. */
  route: RouteId;
  status: "ready" | "waiting";
  /** The least advanced buying status of its goods. */
  buying: LineStatus | null;
  /** When its goods reach Alexander, by the Ozon/WB delivery lists. */
  arrival?: OrderArrival | null;
  dest: Dest;
  /** The owner's choice; null = the cheaper way. */
  chosen: Dest | null;
  /** A Kazakhstan packet: always straight to the buyer. */
  fixed: boolean;
  grams: number;
  /** Its expected postage, every fee counted. */
  costUsd: number | null;
  /** What all Kazakhstan orders would cost more if it went the other way (null: chosen by hand). */
  otherUsd: number | null;
  otherMargin: number | null;
  together?: number[] | null;
  /** Put on a Kazakhstan route by hand: the route it would take on its own and what every open box would cost
   * more (negative: less) with it back there. */
  own?: KzOwnRoute | null;
}

export interface KzOwnRoute {
  route: RouteId;
  label: string;
  deltaUsd: number;
}

/** The whole Kazakhstan plan sent one way, against how it goes now. */
export interface KzWay {
  key: "now" | "prep" | "straight" | "cheapest";
  totalUsd: number;
  /** Postage more (negative: less) than now. */
  deltaUsd: number;
  /** Orders Alexander sends straight to their buyers this way. */
  direct: number[];
  /** Orders in the parcel to the US prep this way. */
  prep: number;
  netUsd: number;
  margin: number | null;
}

/** A Kazakhstan box still packed in Minsk or at Alexander's, which the open orders could join. */
export interface KzBox {
  id: number;
  status: ShipmentStatus;
  note: string | null;
  tracking: string | null;
  orders: number;
  grams: number | null;
  shippedAt: string | null;
  numbers: number[];
  /** Orders in it that leave Minsk in the CDEK box (the rest are bought on Ozon/WB). */
  fromMinsk: number;
  /** Orders Alexander sends straight to their buyers. */
  direct: number[];
  costUsd: number | null;
  netUsd: number | null;
  margin: number | null;
  /** What it costs less than sending each of its orders straight to its buyer (negative: more). */
  straightSavingUsd: number;
  /** Orders whose goods are still on the way. */
  waiting: number[];
  /** What one parcel to the US prep with the open orders saves against two. */
  joinSavingUsd: number;
  /** Open orders that can go in it now (any, while it is planned; then only the goods at Alexander's). */
  addable: number[];
}

export interface KzPlanSide {
  orders: number;
  grams: number;
  costUsd: number;
  items: BreakdownItem[];
  netUsd: number;
  margin: number | null;
  /** Orders whose margin is known (purchase costs in). */
  priced: number;
}

/** Everything Alexander sends from Kazakhstan: one box to the US prep and the orders he sends straight. */
export interface KzPlan {
  orders: KzPlanOrder[];
  /** How the goods reach Alexander: the CDEK box from Minsk, Ozon/WB to his pickup point. */
  first: BreakdownItem[];
  prep: KzPlanSide;
  direct: KzPlanSide;
  how: string[];
  totalUsd: number;
  breakdown: CostBreakdown | null;
  ways?: KzWay[];
  /** What every open box would cost more (negative: less) with the orders moved here back on their own routes. */
  movedUsd?: number | null;
  boxes?: KzBox[];
}

/** A box being packed, as saved on the server (every device sees the same boxes). */
export interface ServerDraft {
  id: string;
  route: RouteId;
  name: string;
  orders: number[];
  grams?: number | null;
}

export interface Board {
  routes: RouteBox[];
  /** The boxes being packed; missing on an older server. */
  drafts?: ServerDraft[];
  hand: BoardOrder[];
  held: BoardOrder[];
  shipments: Shipment[];
  usdByn: number;
  kazakhstan?: KzPlan | null;
  /** The Ozon/WB delivery lists by marketplace; missing on an older server. */
  deliveries?: Partial<Record<"wildberries" | "ozon", DeliveryFeed>>;
}

export interface LineChange {
  sku: string;
  eta: string | null;
  route: RouteId | null;
  /** The buying status set by hand; null = automatic again. Left out = unchanged. */
  procurement?: LineStatus | null;
}

const post = async (path: string, body: unknown): Promise<Board> => {
  const response = await authenticatedFetch(`${ORDER_OPS_API}/${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const payload = (await response.json().catch(() => ({}))) as { board?: Board; error?: string };

  if (!response.ok || !payload.board) {
    throw new Error(payload.error || `Request failed with ${response.status}`);
  }

  return payload.board;
};

export const fetchBoard = (readOnly = false): Promise<Board> => post("us-board", { readOnly });

export const updateOrder = (body: {
  orderNumber: number;
  route?: RouteChoice | null;
  dest?: Dest | null;
  lines?: LineChange[];
}): Promise<Board> => post("us-order-update", body);

/** Do not send this item (or send it again): the rest of the order goes as usual, the money stays whole. */
export const skipLine = (orderNumber: number, sku: string, skip: boolean): Promise<Board> =>
  post("us-order-update", { orderNumber, lines: [{ sku, skip }] });

/** Where Alexander (any intermediary) sends these orders; null = the cheaper way. */
export const setDest = (orderNumbers: number[], dest: Dest | null): Promise<Board> =>
  post("us-dest", { orderNumbers, dest });

/** Silently unfulfill a missed order (zero buyer emails, old tracking held until UK/hub -> US dispatch). */
export const reopenForUsShipping = (
  orderNumber: number,
  options?: { shipmentId?: number; markInHand?: boolean; note?: string },
): Promise<Board> =>
  post("order-reopen-fulfillment", {
    orderNumber,
    shipmentId: options?.shipmentId,
    markInHand: Boolean(options?.markInHand),
    note: options?.note ?? "",
    includeBoard: true,
  });

export const createShipment = (body: {
  route: RouteId;
  orderNumbers: number[];
  tracking: string;
  note: string;
  boxGrams?: number | null;
  /** "at_hub": a parcel that starts at the intermediary (Alexander's, goods bought on Ozon/WB). */
  status?: ShipmentStatus;
  /** Orders still waiting for goods leave too (collected today): their items become In hand. */
  includeWaiting?: boolean;
}): Promise<Board> => post("us-shipment-create", body);

export const updateShipment = (body: {
  id: number;
  tracking?: string;
  note?: string;
  actualCostUsd?: number | null;
  status?: ShipmentStatus;
}): Promise<Board> => post("us-shipment-update", body);

/** A planned box leaves: the orders in hand go with it, the ones still waiting stay planned in a new box. */
export const sendBox = (id: number, status: ShipmentStatus, tracking: string): Promise<Board> =>
  post("us-shipment-send", { id, status, tracking });

/** Put more orders into a box already sent, or take some out; the box is priced again. */
export const changeShipment = (
  id: number,
  change: { add?: number[]; remove?: number[] },
): Promise<Board> => post("us-shipment-change", { id, ...change });

export const addComment = (id: number, body: string): Promise<Board> =>
  post("us-shipment-comment", { id, body });

export const deleteComment = (commentId: number): Promise<Board> =>
  post("us-shipment-comment", { deleteId: commentId });

/** Orders for one buyer travel as one parcel: one packing, one prep fee, one label. Boxes on their way are priced again. */
export const mergeOrders = (orders: number[]): Promise<Board> => post("us-merge", { orders });

/** The order travels on its own again. */
export const unmergeOrder = (number: number): Promise<Board> => post("us-merge", { split: number });

/** Move an order from a box still in Minsk to another one (or a new box on `route`). */
export const moveShipmentOrder = (body: {
  order: number;
  from: number;
  to: number | null;
  route: RouteId;
}) => post("us-shipment-move", body);

/** Keep the first group in the box, a new box still in Minsk for each other group. */
export const splitShipment = (id: number, groups: number[][]): Promise<Board> =>
  post("us-shipment-split", { id, groups });

export const deleteShipment = (id: number): Promise<Board> => post("us-shipment-delete", { id });

export interface BoxQuoteLine {
  destinationQuote?: DestinationQuote | null;
  postNow: number | null;
  postInBox: number;
  revenue: number | null;
  netInBox: number | null;
  marginInBox: number | null;
  costMissing: boolean;
  /** Still waiting for goods. */
  waiting?: boolean;
}

export interface BoxQuote {
  /** Every order of the box straight from the intermediary to its buyer (null: not offered on this route). */
  straightUsd?: number | null;
  route: RouteId;
  orders: Record<string, number>;
  details: Record<string, BoxQuoteLine>;
  totalUsd: number;
  boxGrams: number;
  /** boxGrams is the weighed weight, not the estimate. */
  weighed?: boolean;
  breakdown?: CostBreakdown | null;
  /** Ways to pay less (a cheaper split into several boxes). */
  advice?: BoxAdvice[];
  /** How the price above is reached: what to tell the intermediaries (already counted). */
  howToSend?: string[];
  mergeHints?: MergeHint[];
  /** Merged parcels in this box. */
  together?: number[][];
  goodsUsd: number;
  revenueUsd: number;
  netUsd: number;
  margin: number | null;
  ordersWithoutCost: number[];
  /** Orders in the box still waiting for goods: the box can leave once they are in hand. */
  waiting?: number[];
  cdekBoxes: number;
  /** The box is just over a price step: grams to take out and what that saves. */
  tier: {
    stepGrams: number;
    overGrams: number;
    savingUsd: number;
    /** Orders heavy enough to take out to get under the step. */
    orders?: Array<{ order: number; grams: number }>;
  } | null;
  moves?: MoveHint[];
  adds?: AddHint[];
}

/** The other boxes being packed: where an order could go instead, and which orders are packed already. */
export interface PackingContext {
  others: Array<{ id: string; name: string; route: RouteId; orders: number[] }>;
  packed: number[];
}

/** Save the boxes being packed (all of them, as the page has them now). */
export const saveDrafts = async (boxes: ServerDraft[]): Promise<ServerDraft[]> => {
  const response = await authenticatedFetch(`${ORDER_OPS_API}/us-drafts`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ boxes }),
  });
  const payload = (await response.json().catch(() => ({}))) as {
    drafts?: ServerDraft[];
    error?: string;
  };

  if (!response.ok || !payload.drafts) {
    throw new Error(payload.error || `Could not save the boxes (${response.status})`);
  }

  return payload.drafts;
};

export const quoteBox = async (
  route: RouteId,
  orderNumbers: number[],
  boxGrams?: number | null,
  context?: PackingContext,
): Promise<BoxQuote> => {
  const response = await authenticatedFetch(`${ORDER_OPS_API}/us-box-quote`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ route, orderNumbers, boxGrams: boxGrams ?? null, ...context }),
  });
  const payload = (await response.json().catch(() => ({}))) as { quote?: BoxQuote; error?: string };

  if (!response.ok || !payload.quote) {
    throw new Error(payload.error || `Request failed with ${response.status}`);
  }

  return payload.quote;
};

export interface ProposalBox {
  route: RouteId;
  orders: number[];
  /** Its orders still waiting for goods. */
  waiting?: number[];
  grams: number;
  goodsUsd: number;
  postUsd: number;
}

export interface RouteChange {
  orderNumber: number;
  from: RouteId;
  to: RouteId;
}

export interface AutoProposal {
  boxes: ProposalBox[];
  routeChanges: RouteChange[];
  postUsd: number;
  rulesPostUsd: number;
  savingUsd: number;
  openPlanPostUsd: number;
  orders: number;
  keepHandRoutes: boolean;
  /** Orders still waiting for goods planned into the boxes too. */
  includeWaiting?: boolean;
  waitingOrders?: number;
}

export const autoDistribute = async (
  keepHandRoutes: boolean,
  includeWaiting = true,
): Promise<AutoProposal> => {
  const response = await authenticatedFetch(`${ORDER_OPS_API}/us-auto-distribute`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ keepHandRoutes, includeWaiting }),
  });
  const payload = (await response.json().catch(() => ({}))) as {
    proposal?: AutoProposal;
    error?: string;
  };

  if (!response.ok || !payload.proposal) {
    throw new Error(payload.error || `Request failed with ${response.status}`);
  }

  return payload.proposal;
};

export const applyRoutes = (routeChanges: RouteChange[]): Promise<Board> =>
  post("us-auto-apply", { routeChanges });

export const resetToAutomatic = (): Promise<Board> => post("us-reset", {});

export type TariffRow = [number, number];
export type TariffValue = number | TariffRow[];

export interface TariffField {
  key: string;
  label: string;
  unit: string;
  help: string;
  kind: "number" | "table";
  columns: string[] | null;
  default: TariffValue;
  value: TariffValue;
  changed: boolean;
  updatedBy: string | null;
  updatedAt: string | null;
}

export interface TariffGroup {
  id: string;
  title: string;
  formula: string;
  fields: TariffField[];
}

export interface TariffChange {
  key: string;
  label: string;
  old: TariffValue | null;
  new: TariffValue | null;
  by: string | null;
  at: string;
}

export interface Tariffs {
  groups: TariffGroup[];
  history: TariffChange[];
  bynPerUsd: number | null;
}

const readTariffs = async (response: Response): Promise<{ tariffs: Tariffs; changed?: number }> => {
  const payload = (await response.json().catch(() => ({}))) as {
    tariffs?: Tariffs;
    changed?: number;
    error?: string;
  };

  if (!response.ok || !payload.tariffs) {
    throw new Error(payload.error || `Request failed with ${response.status}`);
  }

  return { tariffs: payload.tariffs, changed: payload.changed };
};

export const fetchTariffs = async (): Promise<Tariffs> =>
  (await readTariffs(await authenticatedFetch(`${ORDER_OPS_API}/us-tariffs`, { method: "GET" })))
    .tariffs;

/** null puts a tariff back to its default. */
export const saveTariffs = async (
  changes: Record<string, TariffValue | null>,
): Promise<{ tariffs: Tariffs; changed?: number }> =>
  readTariffs(
    await authenticatedFetch(`${ORDER_OPS_API}/us-tariffs`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ changes }),
    }),
  );
