import { type Board, type ProposalBox, ROUTE_NAMES, type RouteId } from "./api";

/** A box the owner is packing: kept in this browser until it is sent. */
export interface DraftBox {
  id: string;
  route: RouteId;
  name: string;
  orders: number[];
}

const STORAGE_KEY = "ghw-us-shipments-boxes-v1";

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
export const putInBox = (boxes: DraftBox[], boxId: string, number: number): DraftBox[] =>
  boxes.map(box =>
    box.id === boxId
      ? { ...box, orders: box.orders.includes(number) ? box.orders : [...box.orders, number] }
      : { ...box, orders: box.orders.filter(n => n !== number) },
  );

export const takeOut = (boxes: DraftBox[], number: number): DraftBox[] =>
  boxes.map(box => ({ ...box, orders: box.orders.filter(n => n !== number) }));

export const boxOf = (boxes: DraftBox[], number: number, route: RouteId): DraftBox | undefined =>
  boxes.find(box => box.route === route && box.orders.includes(number));

/** Only orders still ready on the box's route can stay in it. */
export const pruneBoxes = (boxes: DraftBox[], board: Board): DraftBox[] =>
  boxes.map(box => {
    const lane = board.routes.find(route => route.route === box.route);
    const ready = new Set((lane?.ready ?? []).map(order => order.number));

    return { ...box, orders: box.orders.filter(number => ready.has(number)) };
  });

/** Draft boxes laid out as the automatic distribution proposes, numbered per route. */
export const boxesFromProposal = (proposal: ProposalBox[]): DraftBox[] =>
  proposal.reduce<DraftBox[]>((boxes, item) => {
    const created = createBox(boxes, item.route);

    return [...created.boxes.slice(0, -1), { ...created.box, orders: [...item.orders] }];
  }, []);
