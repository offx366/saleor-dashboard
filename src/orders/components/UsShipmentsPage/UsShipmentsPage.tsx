import { TopNav } from "@dashboard/components/AppLayout/TopNav";
import { DashboardCard } from "@dashboard/components/Card";
import { Button, Skeleton } from "@saleor/macaw-ui-next";
import {
  ChevronDown,
  ChevronRight,
  Lightbulb,
  LightbulbOff,
  PauseCircle,
  RefreshCw,
  RotateCcw,
  SlidersHorizontal,
} from "lucide-react";
import { type DragEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useHistory, useLocation } from "react-router";

import {
  applyRoutes,
  autoDistribute,
  type AutoProposal,
  type Board,
  type BoardOrder,
  type BoxQuote,
  changeShipment,
  fetchBoard,
  HOLD,
  quoteBox,
  resetToAutomatic,
  ROUTE_NAMES,
  type RouteChoice,
  type RouteId,
  saveDrafts,
  updateOrder,
} from "./api";
import {
  boxesFromProposal,
  boxOf,
  createBox,
  type DraftBox,
  loadBoxes,
  loadHints,
  pruneBoxes,
  putInBox,
  repairName,
  saveBoxes,
  saveHints,
  setBoxGrams,
  splitBox,
  takeOut,
  withOrders,
} from "./boxes";
import { readDrop } from "./dnd";
import { Dock } from "./Dock";
import { KazakhstanPlan } from "./KazakhstanPlan";
import { DropZone, Lane } from "./Lane";
import { OrderCard } from "./OrderCard";
import { ProposalPanel, ResetPanel } from "./Planner";
import { PreviewProvider } from "./preview";
import { SentBoxes } from "./SentBoxes";
import { TariffsPage } from "./TariffsPage";
import { type Run } from "./types";
import styles from "./UsShipmentsPage.module.css";
import { describeSplit, lineChanges, sameRouteGroup, type SaveState, splitChanges } from "./utils";

const SPARE_ROUTES: RouteId[] = ["KZ_single", "AM_box", "KZ_mp"];

const EDGE_PX = 90;
const MAX_SCROLL_STEP = 22;

const findOrder = (board: Board, number: number): BoardOrder | undefined =>
  [...board.routes.flatMap(box => [...box.ready, ...box.waiting]), ...board.hand, ...board.held].find(
    order => order.number === number,
  );

const KZ_ROUTES: RouteId[] = ["KZ_mp", "KZ_box", "KZ_single"];

/** New boxes for Kazakhstan are Alexander's parcels (CDEK from Minsk and Ozon/WB together): one key for all. */
const boxRoute = (route: RouteId): RouteId => (KZ_ROUTES.includes(route) ? "KZ_box" : route);

/** A Kazakhstan order as its Kazakhstan lane shows it: a split order brings only the items that go that way. */
const findKzOrder = (board: Board, number: number): BoardOrder | undefined =>
  board.routes
    .filter(box => KZ_ROUTES.includes(box.route))
    .flatMap(box => [...box.ready, ...box.waiting])
    .find(order => order.number === number) ?? findOrder(board, number);

const HELP_KEY = "us-shipments-help";

const readHelp = (): boolean => {
  try {
    return window.localStorage.getItem(HELP_KEY) === "open";
  } catch {
    return false;
  }
};

const KZ_LANES_KEY = "us-shipments-kz-lanes";

const readFlag = (key: string): boolean => {
  try {
    return window.localStorage.getItem(key) === "on";
  } catch {
    return false;
  }
};

const saveFlag = (key: string, on: boolean): void => {
  try {
    window.localStorage.setItem(key, on ? "on" : "off");
  } catch {
    // Private windows: the choice lasts until the page reloads.
  }
};

const scrollParent = (element: HTMLElement | null): HTMLElement | null => {
  for (let node = element?.parentElement ?? null; node; node = node.parentElement) {
    const style = window.getComputedStyle(node);

    if (/(auto|scroll)/.test(style.overflowY) && node.scrollHeight > node.clientHeight) {
      return node;
    }
  }

  return (document.scrollingElement as HTMLElement | null) ?? null;
};

export const UsShipmentsPage = (): JSX.Element => {
  const [board, setBoard] = useState<Board | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const location = useLocation();
  const history = useHistory();
  const requestedTab = new URLSearchParams(location.search).get("tab");
  const tab = requestedTab === "tariffs" || requestedTab === "boxes" ? requestedTab : "progress";
  const trackingOnly = tab === "progress";
  const openTab = (next: "progress" | "boxes" | "tariffs"): void => {
    if (next !== tab) {
      history.push({ pathname: location.pathname, search: `?tab=${next}` });
    }
  };
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [rawBoxes, setRawBoxes] = useState<DraftBox[]>(() => loadBoxes());
  const [activeBoxes, setActiveBoxes] = useState<Partial<Record<RouteId, string>>>({});
  const [quotes, setQuotes] = useState<Record<string, BoxQuote | null>>({});
  const quoteTimer = useRef<number | undefined>(undefined);
  const pageRef = useRef<HTMLDivElement>(null);
  const [dockHeight, setDockHeight] = useState(0);
  const [proposal, setProposal] = useState<AutoProposal | null>(null);
  const [keepHandRoutes, setKeepHandRoutes] = useState(true);
  const [includeWaiting, setIncludeWaiting] = useState(true);
  const [confirmReset, setConfirmReset] = useState(false);
  const [hints, setHints] = useState<boolean>(() => loadHints());
  const [helpOpen, setHelpOpen] = useState<boolean>(readHelp);
  const [kzLanes, setKzLanesState] = useState<boolean>(() => readFlag(KZ_LANES_KEY));
  const setKzLanes = (on: boolean): void => {
    saveFlag(KZ_LANES_KEY, on);
    setKzLanesState(on);
  };
  const toggleHelp = (): void =>
    setHelpOpen(current => {
      try {
        window.localStorage.setItem(HELP_KEY, current ? "closed" : "open");
      } catch {
        // Private windows: the help just starts folded.
      }

      return !current;
    });
  const toggleHints = (): void =>
    setHints(current => {
      saveHints(!current);

      return !current;
    });

  const loadSequence = useRef(0);
  const load = useCallback(async (): Promise<void> => {
    const sequence = ++loadSequence.current;

    setLoading(true);

    try {
      const fresh = await fetchBoard(trackingOnly);

      if (sequence !== loadSequence.current) {
        return;
      }

      setBoard(fresh);
      setMessage(null);
    } catch (error) {
      if (sequence === loadSequence.current) {
        setMessage({ ok: false, text: error instanceof Error ? error.message : String(error) });
      }
    } finally {
      if (sequence === loadSequence.current) {
        setLoading(false);
      }
    }
  }, [trackingOnly]);

  useEffect(
    function loadBoard() {
      void load();

      return () => { loadSequence.current++; };
    },
    [load],
  );

  // Carrier updates only replace the sent boxes. Keep the locally edited packing plan intact.
  useEffect(() => {
    if (busy || loading || !board) {
      return;
    }

    let active = true;
    let checking = false;
    const refresh = async () => {
      if (document.visibilityState !== "visible" || checking) {
        return;
      }

      checking = true;

      try {
        const fresh = await fetchBoard(true);

        if (active) {
          setBoard(current => current && { ...current, shipments: fresh.shipments });
        }
      } catch {
        // Keep the last good snapshot and retry on the next tick.
      } finally {
        checking = false;
      }
    };
    const timer = window.setInterval(refresh, 120_000);

    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [board, busy, loading]);

  const saveTimer = useRef<number | undefined>(undefined);
  const [saved, setSaved] = useState<SaveState>({ state: "saved", at: null });
  const savePending = useRef(false);
  // The boxes saved on the server are taken over on the first load and on Refresh (another device may have
  // changed them); in between, this page is the one changing them.
  const adoptSaved = useRef(true);

  /** Change the boxes being packed: cached in this browser at once, saved on the server a moment later. */
  const setBoxes = (update: (current: DraftBox[]) => DraftBox[]): void =>
    setRawBoxes(current => {
      const next = update(current);

      saveBoxes(next);
      savePending.current = true;
      window.clearTimeout(saveTimer.current);
      saveTimer.current = window.setTimeout(() => {
        setSaved({ state: "saving", at: null });
        saveDrafts(next.map(({ id, route, name, orders, grams }) => ({ id, route, name, orders, grams: grams ?? null })))
          .then(() => setSaved({ state: "saved", at: new Date() }))
          .catch(error => {
            setSaved({ state: "failed", at: null });
            setMessage({
              ok: false,
              text: `${error instanceof Error ? error.message : String(error)}: the boxes stay in this browser and are saved with the next change`,
            });
          })
          .finally(() => {
            savePending.current = false;
          });
      }, 400);

      return next;
    });

  useEffect(
    function adoptSavedBoxes() {
      if (trackingOnly || !board?.drafts || !adoptSaved.current || savePending.current) {
        return;
      }

      adoptSaved.current = false;

      if (board.drafts.length > 0) {
        const saved = board.drafts.map(box => repairName({ ...box, grams: box.grams ?? null }));

        saveBoxes(saved);
        setRawBoxes(saved);
      } else if (rawBoxes.length > 0) {
        // Boxes packed in this browser before boxes were saved on the server: save them now.
        setBoxes(current => current);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [board, trackingOnly],
  );

  // Boxes only keep orders still ready on their route.
  const boxes = useMemo(() => (board ? pruneBoxes(rawBoxes, board) : rawBoxes), [board, rawBoxes]);
  const boxesKey = JSON.stringify(boxes.map(box => [box.id, box.route, [...box.orders].sort(), box.grams ?? null]));

  useEffect(
    function quoteBoxesBeingPacked() {
      window.clearTimeout(quoteTimer.current);

      if (trackingOnly) {
        return;
      }

      let active = true;

      setQuotes({});
      quoteTimer.current = window.setTimeout(() => {
        boxes.forEach(box => {
          if (box.orders.length === 0) {
            return;
          }

          quoteBox(box.route, box.orders, box.grams, {
            others: boxes
              .filter(other => other.id !== box.id)
              .map(other => ({ id: other.id, name: other.name, route: other.route, orders: other.orders })),
            packed: boxes.flatMap(other => other.orders),
          })
            .then(quote => {
              if (active) setQuotes(current => ({ ...current, [box.id]: quote }));
            })
            .catch(() => {
              if (active) setQuotes(current => ({ ...current, [box.id]: null }));
            });
        });
      }, 250);

      return function cancelQuote(): void {
        active = false;
        window.clearTimeout(quoteTimer.current);
      };
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [boxesKey, board, trackingOnly],
  );

  // Dragging near the top or bottom edge scrolls the page, so a card can travel to any lane or box.
  useEffect(function autoScrollWhileDragging() {
    let container: HTMLElement | null = null;
    const onDragOver = (event: globalThis.DragEvent): void => {
      container = container ?? scrollParent(pageRef.current);

      if (!container) {
        return;
      }

      const { clientY } = event;
      const height = window.innerHeight;

      if (clientY < EDGE_PX) {
        container.scrollBy(0, -Math.ceil(((EDGE_PX - clientY) / EDGE_PX) * MAX_SCROLL_STEP));
      } else if (clientY > height - EDGE_PX) {
        container.scrollBy(0, Math.ceil(((clientY - (height - EDGE_PX)) / EDGE_PX) * MAX_SCROLL_STEP));
      }
    };
    const forget = (): void => {
      container = null;
    };

    document.addEventListener("dragover", onDragOver);
    document.addEventListener("dragend", forget);

    return function stopAutoScroll(): void {
      document.removeEventListener("dragover", onDragOver);
      document.removeEventListener("dragend", forget);
    };
  }, []);

  const run: Run = async (action, done) => {
    setBusy(true);
    setMessage(null);

    try {
      setBoard(await action());

      if (done) {
        setMessage({ ok: true, text: done });
      }

      return true;
    } catch (error) {
      setMessage({ ok: false, text: error instanceof Error ? error.message : String(error) });

      return false;
    } finally {
      setBusy(false);
    }
  };

  const propose = async (keep: boolean, waiting: boolean = includeWaiting): Promise<void> => {
    setBusy(true);
    setMessage(null);
    setConfirmReset(false);

    try {
      setProposal(await autoDistribute(keep, waiting));
    } catch (error) {
      setMessage({ ok: false, text: error instanceof Error ? error.message : String(error) });
    } finally {
      setBusy(false);
    }
  };

  const applyProposal = async (): Promise<void> => {
    if (!proposal) {
      return;
    }

    const ok =
      proposal.routeChanges.length === 0 ||
      (await run(() => applyRoutes(proposal.routeChanges), `${proposal.routeChanges.length} route(s) changed`));

    if (ok) {
      setBoxes(() => boxesFromProposal(proposal.boxes));
      setActiveBoxes({});
      setMessage({
        ok: true,
        text: `Distributed: ${proposal.orders} order(s) in ${proposal.boxes.length} box(es), postage ${proposal.postUsd.toFixed(2)} USD`,
      });
      setProposal(null);
    }
  };

  const reset = async (): Promise<void> => {
    const ok = await run(resetToAutomatic, "Back to the start: boxes cleared, every order on its automatic route");

    if (ok) {
      setBoxes(() => []);
      setActiveBoxes({});
      setConfirmReset(false);
      setProposal(null);
    }
  };

  const newBox = (route: RouteId, orders: number[] = []): DraftBox => {
    const created = createBox(rawBoxes, boxRoute(route));

    setBoxes(() => orders.reduce((next, number) => putInBox(next, created.box.id, number), created.boxes));
    setActiveBoxes(current => ({ ...current, [boxRoute(route)]: created.box.id }));

    return created.box;
  };

  /** The box clicks go to on a route: the one marked, else the last one, else a new one. */
  const clickBox = (route: RouteId): string => {
    const marked = activeBoxes[boxRoute(route)];

    if (marked && rawBoxes.some(box => box.id === marked)) {
      return marked;
    }

    const last = [...rawBoxes].reverse().find(box => sameRouteGroup(box.route, route));

    if (last) {
      setActiveBoxes(current => ({ ...current, [boxRoute(route)]: last.id }));

      return last.id;
    }

    return newBox(route).id;
  };

  const toggle = (route: RouteId, number: number): void => {
    if (boxOf(boxes, number, route)) {
      setBoxes(current => takeOut(current, number));
    } else {
      const target = clickBox(route);

      setBoxes(current => putInBox(current, target, number));
    }
  };

  const pickBox = (route: RouteId, number: number, boxId: string): void => {
    if (boxId.startsWith("sent:")) {
      const id = Number(boxId.slice(5));

      setBoxes(current => takeOut(current, number));
      void run(() => changeShipment(id, { add: [number] }), `#${number} added to Box #${id}; the box is priced again`);
    } else if (!boxId) {
      setBoxes(current => takeOut(current, number));
    } else if (boxId === "new") {
      newBox(route, [number]);
    } else {
      setBoxes(current => putInBox(current, boxId, number));
    }
  };

  /** Put an order in another box being packed (or a new one), moving it to that box's route first. */
  const moveOrder = async (number: number, route: RouteId, toBox: string | null): Promise<void> => {
    const order = board ? findOrder(board, number) : undefined;
    const from = order?.unit?.route ?? order?.route;

    if (from !== route && !(await run(() => updateOrder({ orderNumber: number, route }), `#${number} → ${ROUTE_NAMES[route]}`))) {
      return;
    }

    if (toBox && rawBoxes.some(box => box.id === toBox)) {
      setBoxes(current => putInBox(current, toBox, number));
    } else {
      const created = createBox(rawBoxes, route);

      setBoxes(current => putInBox([...current, created.box], created.box.id, number));
    }
  };

  const changeRoute = async (target: RouteChoice | null, event: DragEvent): Promise<number | null> => {
    if (!board) {
      return null;
    }

    const payload = readDrop(event);
    const order = payload ? findOrder(board, payload.number) : undefined;

    if (!payload || !order) {
      return null;
    }

    const label = target === null ? "automatic" : target === HOLD ? "not shipping now" : ROUTE_NAMES[target];

    if (payload.type === "line") {
      const line = order.lines.find(item => item.sku === payload.sku);
      const ok = await run(
        () =>
          updateOrder({
            orderNumber: order.number,
            lines: lineChanges(order, payload.sku, {
              route: target === null || target === HOLD ? null : target,
            }),
          }),
        `#${order.number}: ${line?.name.slice(0, 40) ?? "item"} → ${label}`,
      );

      return ok ? order.number : null;
    }

    if (payload.from === target) {
      return order.number;
    }

    const ok = await run(
      () => updateOrder({ orderNumber: order.number, route: target }),
      `#${order.number} → ${label}`,
    );

    return ok ? order.number : null;
  };

  const dropOnBox = async (box: DraftBox, event: DragEvent): Promise<void> => {
    const number = await changeRoute(box.route, event);

    if (number !== null) {
      setBoxes(current => putInBox(current, box.id, number));
    }
  };

  // Kazakhstan packets, Ozon/WB for Kazakhstan and Armenia (books, now mostly via Poland) get a lane only when they
  // hold orders.
  const openShipments = (board?.shipments ?? []).filter(item => item.status !== "delivered");
  const kzPanel = Boolean(
    board?.kazakhstan && (board.kazakhstan.orders.length > 0 || (board.kazakhstan.boxes ?? []).length > 0),
  );
  // The Kazakhstan panel shows the same orders as cards: its lanes stay folded unless asked for.
  const lanes = (board?.routes ?? []).filter(
    box =>
      (!SPARE_ROUTES.includes(box.route) || box.ready.length > 0 || box.waiting.length > 0) &&
      !(kzPanel && !kzLanes && KZ_ROUTES.includes(box.route)),
  );
  const isEmpty = (route: RouteId): boolean => !lanes.some(box => box.route === route);
  const packetEmpty = isEmpty("KZ_single");
  const armeniaEmpty = isEmpty("AM_box");
  const marketplaceEmpty = isEmpty("KZ_mp");
  const ordersByBox = Object.fromEntries(
    boxes.map(box => {
      const seen = new Set<number>();
      const orders = (board?.routes ?? [])
        .filter(route => sameRouteGroup(route.route, box.route))
        .flatMap(route => [...route.ready, ...route.waiting])
        .filter(order => box.orders.includes(order.number) && !seen.has(order.number) && Boolean(seen.add(order.number)));

      return [box.id, orders];
    }),
  );

  const sentBoxes = board && (
    <DashboardCard>
      <DashboardCard.Header>
        <DashboardCard.Title>{trackingOnly ? "Shipment progress" : "Sent boxes"}</DashboardCard.Title>
      </DashboardCard.Header>
      <DashboardCard.Content>
        <SentBoxes shipments={board.shipments} routes={board.routes} hints={hints} busy={busy} run={run} />
      </DashboardCard.Content>
    </DashboardCard>
  );

  return (
    <PreviewProvider>
      <TopNav title="US shipments">
        <div className={styles.tabs}>
          <Button variant={trackingOnly ? "primary" : "secondary"} onClick={() => openTab("progress")}>
            Shipment progress
          </Button>
          <Button variant={tab === "boxes" ? "primary" : "secondary"} onClick={() => openTab("boxes")}>
            Pack orders
          </Button>
          <Button
            variant={tab === "tariffs" ? "primary" : "secondary"}
            onClick={() => openTab("tariffs")}
            icon={<SlidersHorizontal size={16} />}
          >
            Tariffs
          </Button>
        </div>
        <Button
          variant={hints ? "primary" : "secondary"}
          onClick={toggleHints}
          icon={hints ? <Lightbulb size={16} /> : <LightbulbOff size={16} />}
          title={
            hints
              ? "Hints on every box. Switch off: each box shows only a small chip with what it could save"
              : "Hints are off: each box shows a chip with what it could save. Switch on to show them all"
          }
        >
          Hints {hints ? "on" : "off"}
        </Button>
        <Button
          variant="secondary"
          disabled={loading || busy}
          onClick={() => {
            adoptSaved.current = true;
            void load();
          }}
          icon={<RefreshCw size={16} />}
        >
          Refresh
        </Button>
      </TopNav>
      <div className={styles.page} ref={pageRef} style={{ paddingBottom: tab === "boxes" ? dockHeight + 32 : 32 }}>
        {trackingOnly ? (
          <>
            {message && <div className={message.ok ? styles.ok : styles.error}>{message.text}</div>}
            {loading && !board && <Skeleton />}
            {sentBoxes}
          </>
        ) : tab === "tariffs" ? (
          <TariffsPage onSaved={() => void load()} />
        ) : (
          <>
            <div className={styles.help}>
              <button type="button" className={styles.linkButton} aria-expanded={helpOpen} onClick={toggleHelp}>
                {helpOpen ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                How this page works
              </button>
              {helpOpen && (
                <>
                  <div>
                    <b>1. Distribute.</b> Kazakhstan: on each card choose prep or straight, then a parcel (as many
                    parcels as you like). Other routes: <b>click</b> a card to put it in a box at the bottom, or{" "}
                    <b>drag</b> it onto a box or another route.
                  </div>
                  <div>
                    <b>2. Save.</b> Parcels are saved at once; a box at the bottom is saved with <b>Save as planned</b>.
                    Planned boxes sit in Sent boxes → Planned, goods on the way included.
                  </div>
                  <div>
                    <b>3. Send.</b> <b>Send the N in hand…</b> freezes the postage of what leaves; orders still waiting
                    for goods stay planned in a new box. Then follow each box in Sent boxes: at the intermediary, at the
                    US prep, delivered. Open <b>Items</b> on a card to mark goods that have not arrived.
                  </div>
                  <div className={styles.hint}>
                    Automatic: medicines, drops and dry supplements → Kazakhstan, bought on Ozon/WB for Alexander (goods only
                    a Belarusian pharmacy sells leave Minsk by CDEK) · liquids, cosmetics, orthoses → UK · books → Poland
                    (Meest), up to 5 kg a box.
                  </div>
                </>
              )}
            </div>
            {message && <div className={message.ok ? styles.ok : styles.error}>{message.text}</div>}
            {loading && !board && <Skeleton />}
            {board && (
              <>
                {board.kazakhstan && kzPanel && (
                  <KazakhstanPlan
                    plan={board.kazakhstan}
                    orderOf={number => findKzOrder(board, number)}
                    busy={busy}
                    run={run}
                    onTariffs={() => openTab("tariffs")}
                    lanesShown={kzLanes}
                    onToggleLanes={() => setKzLanes(!kzLanes)}
                    drafts={boxes.filter(box => KZ_ROUTES.includes(box.route))}
                    quotes={quotes}
                    onPick={(row, value) => pickBox(row.route, row.number, value)}
                    onNewBox={numbers => void newBox("KZ_box", numbers)}
                    onAddTo={(boxId, numbers) =>
                      setBoxes(current => numbers.reduce((next, number) => putInBox(next, boxId, number), current))
                    }
                    onRemove={number => setBoxes(current => takeOut(current, number))}
                    deliveries={board.deliveries}
                  />
                )}
                <div className={styles.workspace}>
                  {lanes.map(box => (
                    <Lane
                      quotes={quotes}
                      key={box.route}
                      box={box}
                      busy={busy}
                      run={run}
                      boxes={boxes}
                      sentBoxes={openShipments.filter(item => sameRouteGroup(item.route, box.route))}
                      boxOf={number => boxOf(boxes, number, box.route)}
                      onToggle={number => toggle(box.route, number)}
                      onPickBox={(number, boxId) => pickBox(box.route, number, boxId)}
                      onDrop={event => void changeRoute(box.route, event)}
                    />
                  ))}

                  <div className={styles.side}>
                    {packetEmpty && (
                      <DropZone className={styles.target} onDrop={event => void changeRoute("KZ_single", event)}>
                        <div className={styles.targetTitle}>{ROUTE_NAMES.KZ_single}</div>
                        <div className={styles.hint}>Drop here to send straight to the buyer by Kazpost</div>
                      </DropZone>
                    )}
                    {marketplaceEmpty && (
                      <DropZone className={styles.target} onDrop={event => void changeRoute("KZ_mp", event)}>
                        <div className={styles.targetTitle}>{ROUTE_NAMES.KZ_mp}</div>
                        <div className={styles.hint}>
                          Drop an order not bought yet: buy it on Ozon/WB for Alexander&apos;s pickup point, no CDEK
                          from Minsk
                        </div>
                      </DropZone>
                    )}
                    {armeniaEmpty && (
                      <DropZone className={styles.target} onDrop={event => void changeRoute("AM_box", event)}>
                        <div className={styles.targetTitle}>{ROUTE_NAMES.AM_box}</div>
                        <div className={styles.hint}>Drop a book order here to send it via Armenia</div>
                      </DropZone>
                    )}
                    <DropZone className={styles.target} onDrop={event => void changeRoute(null, event)}>
                      <div className={styles.targetTitle}>
                        <RotateCcw size={16} /> Back to automatic
                      </div>
                      <div className={styles.hint}>Drop an order here to undo its hand-picked route</div>
                    </DropZone>
                    <DropZone
                      className={`${styles.target} ${styles.holdTarget}`}
                      onDrop={event => void changeRoute(HOLD, event)}
                    >
                      <div className={styles.targetTitle}>
                        <PauseCircle size={16} /> Not shipping now
                        <span className={styles.count}>{board.held.length}</span>
                      </div>
                      <div className={styles.hint}>Cancelled, waiting for a decision or banned</div>
                      <div className={styles.cards}>
                        {board.held.map(order => (
                          <OrderCard key={order.number} order={order} lane={HOLD} busy={busy} run={run} />
                        ))}
                      </div>
                    </DropZone>

                    <div className={styles.handLane}>
                      <div className={styles.laneTitle}>
                        Decide by hand
                        <span className={styles.count}>{board.hand.length}</span>
                      </div>
                      <div className={styles.hint}>
                        Flammable goods, or tablets together with a liquid. Split them, drag them to a route, or hold them.
                      </div>
                      <div className={styles.cards}>
                        {board.hand.map(order => (
                          <OrderCard
                            key={order.number}
                            order={order}
                            lane={null}
                            busy={busy}
                            run={run}
                            footer={
                              order.splitSuggestion && Object.values(order.splitSuggestion).every(Boolean) ? (
                                <div className={styles.suggest}>
                                  <div className={styles.meta}>Suggested: {describeSplit(order, ROUTE_NAMES)}</div>
                                  <Button
                                    variant="secondary"
                                    size="small"
                                    disabled={busy}
                                    onClick={() =>
                                      void run(
                                        () => updateOrder({ orderNumber: order.number, lines: splitChanges(order) }),
                                        `#${order.number} split`,
                                      )
                                    }
                                  >
                                    Apply split
                                  </Button>
                                </div>
                              ) : null
                            }
                          />
                        ))}
                      </div>
                    </div>
                  </div>
                </div>

                <Dock
                  anchor={pageRef}
                  onHeight={setDockHeight}
                  planner={
                    proposal ? (
                      <ProposalPanel
                        proposal={proposal}
                        keepHandRoutes={keepHandRoutes}
                        busy={busy}
                        onKeepHandRoutes={keep => {
                          setKeepHandRoutes(keep);
                          void propose(keep);
                        }}
                        includeWaiting={includeWaiting}
                        onIncludeWaiting={waiting => {
                          setIncludeWaiting(waiting);
                          void propose(keepHandRoutes, waiting);
                        }}
                        onApply={() => void applyProposal()}
                        onCancel={() => setProposal(null)}
                      />
                    ) : confirmReset ? (
                      <ResetPanel busy={busy} onConfirm={() => void reset()} onCancel={() => setConfirmReset(false)} />
                    ) : null
                  }
                  onAuto={() => void propose(keepHandRoutes)}
                  onReset={() => {
                    setProposal(null);
                    setConfirmReset(true);
                  }}
                  boxes={boxes}
                  saved={saved}
                  ordersByBox={ordersByBox}
                  quotes={quotes}
                  hints={hints}
                  activeBoxes={activeBoxes}
                  busy={busy}
                  run={run}
                  onCreate={route => void newBox(route)}
                  onActivate={box => setActiveBoxes(current => ({ ...current, [boxRoute(box.route)]: box.id }))}
                  onRemoveOrder={(box, number) =>
                    setBoxes(current =>
                      current.map(item =>
                        item.id === box.id ? withOrders(item, item.orders.filter(n => n !== number)) : item,
                      ),
                    )
                  }
                  onWeigh={(box, grams) => setBoxes(current => setBoxGrams(current, box.id, grams))}
                  onSplit={(box, groups) => setBoxes(current => splitBox(current, box.id, groups))}
                  onMove={(number, route, toBox) => void moveOrder(number, route, toBox)}
                  onAdd={(box, number) => setBoxes(current => putInBox(current, box.id, number))}
                  onDelete={box => setBoxes(current => current.filter(item => item.id !== box.id))}
                  onSent={box => setBoxes(current => current.filter(item => item.id !== box.id))}
                  onDrop={(box, event) => void dropOnBox(box, event)}
                />

                {sentBoxes}
              </>
            )}
          </>
        )}
      </div>
    </PreviewProvider>
  );
};
