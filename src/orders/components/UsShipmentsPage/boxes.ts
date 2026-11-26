import { type Board, type BoxQuote, type ProposalBox, ROUTE_NAMES, type RouteId } from "./api";
import { sameRouteGroup } from "./utils";

/** A box the owner is packing: saved on the server (and cached in this browser) until it is sent. */
export interface DraftBox {
  id: string;
  route: RouteId;
  name: string;
  orders: number[];
  /** Weight of the packed box on the scales, grams; null while only estimated. */
  grams?: number | null;
}

/** Ignore estimates left over while the membership or measured weight changes. */
export const matchesDraftQuote = (
  box: DraftBox,
  quote: BoxQuote | null | undefined,
): quote is BoxQuote =>
  quote != null &&
  quote.route === box.route &&
  (box.grams ? quote.weighed === true && quote.boxGrams === box.grams : !quote.weighed) &&
  Object.keys(quote.orders).length === box.orders.length &&
  box.orders.every(number => quote.orders[number] != null);

const STORAGE_KEY = "ghw-us-shipments-boxes-v1";
const HINTS_KEY = "ghw-us-shipments-hints-v1";

/** Hints on every box (default) or only behind a chip per box; remembered in this browser. */
export const loadHints = (): boolean => {
  try {
    return window.localStorage.getItem(HINTS_KEY) !== "off";
  } catch {
    return true;
  }
};

export const saveHints = (on: boolean): void => {
  try {
    window.localStorage.setItem(HINTS_KEY, on ? "on" : "off");
  } catch {
    // Private mode: the choice lasts until the page reloads.
  }
};

/** A page older than a new route names its boxes "undefined 1": rename them once the route is known. */
export const repairName = (box: DraftBox): DraftBox =>
  box.name.startsWith("undefined") && ROUTE_NAMES[box.route]
    ? { ...box, name: box.name.replace(/^undefined/, ROUTE_NAMES[box.route]) }
    : box;

export const loadBoxes = (): DraftBox[] => {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? (JSON.parse(raw) as DraftBox[]) : [];

    return Array.isArray(parsed)
      ? parsed.filter(box => box && box.id && box.route && Array.isArray(box.orders)).map(repairName)
      : [];
  } catch {
    return [];
  }
};

export const saveBoxes = (boxes: DraftBox[]): void => {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(boxes));
  } catch {
    // Private mode or full storage: boxes then live only until the page reloads.
  }
};

export const createBox = (boxes: DraftBox[], route: RouteId): { boxes: DraftBox[]; box: DraftBox } => {
  const used = boxes
    .filter(box => box.route === route)
    .map(box => Number(box.name.match(/(\d+)$/)?.[1] ?? 0));
  const box: DraftBox = {
    id: `${route}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    route,
    name: `${ROUTE_NAMES[route]} ${Math.max(0, ...used) + 1}`,
    orders: [],
  };

  return { boxes: [...boxes, box], box };
};

/** An order sits in at most one box: putting it in one takes it out of the others. */
/** New contents: a weight taken on the scales no longer holds once an order goes in or out. */
export const withOrders = (box: DraftBox, orders: number[]): DraftBox =>
  orders.length === box.orders.length && orders.every(number => box.orders.includes(number))
    ? box
    : { ...box, orders, grams: null };

export const putInBox = (boxes: DraftBox[], boxId: string, number: number): DraftBox[] =>
  boxes.map(box =>
    box.id === boxId
      ? withOrders(box, box.orders.includes(number) ? box.orders : [...box.orders, number])
      : withOrders(box, box.orders.filter(n => n !== number)),
  );

export const takeOut = (boxes: DraftBox[], number: number): DraftBox[] =>
  boxes.map(box => withOrders(box, box.orders.filter(n => n !== number)));

export const boxOf = (boxes: DraftBox[], number: number, route: RouteId): DraftBox | undefined =>
  boxes.find(box => sameRouteGroup(box.route, route) && box.orders.includes(number));

/** Only orders still open on the box's route can stay in it: in hand, or still waiting for goods (boxes are
 * planned before the goods arrive). Sent ones and ones moved to another route drop out. A Kazakhstan box is
 * Alexander's parcel: it keeps orders of every Kazakhstan route. */
export const pruneBoxes = (boxes: DraftBox[], board: Board): DraftBox[] =>
  boxes.map(box => {
    const lanes = board.routes.filter(route => sameRouteGroup(route.route, box.route));
    const open = new Set(lanes.flatMap(lane => [...lane.ready, ...lane.waiting]).map(order => order.number));

    return withOrders(box, box.orders.filter(number => open.has(number)));
  });

/** Draft boxes laid out as the automatic distribution proposes, numbered per route. */
export const boxesFromProposal = (proposal: ProposalBox[]): DraftBox[] =>
  proposal.reduce<DraftBox[]>((boxes, item) => {
    const created = createBox(boxes, item.route);

    return [...created.boxes.slice(0, -1), { ...created.box, orders: [...item.orders] }];
  }, []);

export const setBoxGrams = (boxes: DraftBox[], boxId: string, grams: number | null): DraftBox[] =>
  boxes.map(box => (box.id === boxId ? { ...box, grams } : box));

/** Keep the first group of orders in the box and put every other group in a new box on the same route. */
export const splitBox = (boxes: DraftBox[], boxId: string, groups: number[][]): DraftBox[] => {
  const box = boxes.find(item => item.id === boxId);

  if (!box || groups.length < 2) {
    return boxes;
  }

  return groups.slice(1).reduce(
    (current, group) => {
      const created = createBox(current, box.route);

      return group.reduce((next, number) => putInBox(next, created.box.id, number), created.boxes);
    },
    boxes.map(item => (item.id === boxId ? withOrders(item, groups[0]) : item)),
  );
};
