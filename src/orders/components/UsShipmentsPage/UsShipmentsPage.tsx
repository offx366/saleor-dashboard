import { TopNav } from "@dashboard/components/AppLayout/TopNav";
import { DashboardCard } from "@dashboard/components/Card";
import { Button, Skeleton } from "@saleor/macaw-ui-next";
import { PauseCircle, RefreshCw, RotateCcw } from "lucide-react";
import { type DragEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";

import {
  type Board,
  type BoardOrder,
  type BoxQuote,
  fetchBoard,
  HOLD,
  quoteBox,
  ROUTE_NAMES,
  type RouteChoice,
  type RouteId,
  updateOrder,
} from "./api";
import { readDrop } from "./dnd";
import { DropZone, Lane } from "./Lane";
import { OrderCard } from "./OrderCard";
import { PreviewProvider } from "./preview";
import { SentBoxes } from "./SentBoxes";
import { type Run } from "./types";
import styles from "./UsShipmentsPage.module.css";
import { describeSplit, lineChanges, splitChanges } from "./utils";

type Selection = Partial<Record<RouteId, Set<number>>>;

const findOrder = (board: Board, number: number): BoardOrder | undefined =>
  [...board.routes.flatMap(box => [...box.ready, ...box.waiting]), ...board.hand, ...board.held].find(
    order => order.number === number,
  );

export const UsShipmentsPage = (): JSX.Element => {
  const [board, setBoard] = useState<Board | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [picked, setPicked] = useState<Selection>({});
  const [quotes, setQuotes] = useState<Partial<Record<RouteId, BoxQuote | null>>>({});
  const quoteTimer = useRef<number | undefined>(undefined);

  const load = useCallback(async (): Promise<void> => {
    setLoading(true);

    try {
      setBoard(await fetchBoard());
      setMessage(null);
    } catch (error) {
      setMessage({ ok: false, text: error instanceof Error ? error.message : String(error) });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(
    function loadBoard() {
      void load();
    },
    [load],
  );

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

  // Only ready orders still in a lane can stay in its box.
  const selection = useMemo(() => {
    const out: Record<string, Set<number>> = {};

    (board?.routes ?? []).forEach(box => {
      const chosen = picked[box.route] ?? new Set<number>();

      out[box.route] = new Set(box.ready.map(order => order.number).filter(number => chosen.has(number)));
    });

    return out;
  }, [board, picked]);
  const selectionKey = JSON.stringify(
    Object.entries(selection).map(([route, numbers]) => [route, Array.from(numbers).sort()]),
  );

  useEffect(
    function quoteBoxesBeingPacked() {
      window.clearTimeout(quoteTimer.current);
      quoteTimer.current = window.setTimeout(() => {
        Object.entries(selection).forEach(([route, numbers]) => {
          if (numbers.size === 0) {
            return;
          }

          quoteBox(route as RouteId, Array.from(numbers))
            .then(quote => setQuotes(current => ({ ...current, [route]: quote })))
            .catch(() => setQuotes(current => ({ ...current, [route]: null })));
        });
      }, 300);

      return function cancelQuote(): void {
        window.clearTimeout(quoteTimer.current);
      };
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [selectionKey, board],
  );

  const select = (route: RouteId, numbers: Set<number>): void =>
    setPicked(current => ({ ...current, [route]: numbers }));

  const moveTo = (target: RouteChoice | null, event: DragEvent, intoBox = false): void => {
    if (!board) {
      return;
    }

    const payload = readDrop(event);

    if (!payload) {
      return;
    }

    const order = findOrder(board, payload.number);

    if (!order) {
      return;
    }

    const label = target === null ? "automatic" : target === HOLD ? "not shipping now" : ROUTE_NAMES[target];

    if (payload.type === "line") {
      const line = order.lines.find(item => item.sku === payload.sku);

      void run(
        () =>
          updateOrder({
            orderNumber: order.number,
            lines: lineChanges(order, payload.sku, {
              route: target === null || target === HOLD ? null : target,
            }),
          }),
        `#${order.number}: ${line?.name.slice(0, 40) ?? "item"} → ${label}`,
      );

      return;
    }

    const sameLane = payload.from === target;

    if (!sameLane) {
      void run(
        () => updateOrder({ orderNumber: order.number, route: target }),
        `#${order.number} → ${label}`,
      );
    }

    if (intoBox && target && target !== HOLD) {
      const route = target as RouteId;

      setPicked(current => ({
        ...current,
        [route]: new Set([...(current[route] ?? []), order.number]),
      }));
    }
  };

  const lanes = (board?.routes ?? []).filter(
    box => box.route !== "KZ_single" || box.ready.length > 0 || box.waiting.length > 0,
  );
  const packet = (board?.routes ?? []).find(box => box.route === "KZ_single");
  const packetEmpty = !packet || (packet.ready.length === 0 && packet.waiting.length === 0);

  return (
    <PreviewProvider>
      <TopNav title="US shipments">
        <Button
          variant="secondary"
          disabled={loading || busy}
          onClick={() => void load()}
          icon={<RefreshCw size={16} />}
        >
          Refresh
        </Button>
      </TopNav>
      <div className={styles.page}>
        <div className={styles.help}>
          <div>
            <b>Drag</b> a card to another route · <b>click</b> cards to put them in the box being packed · open{" "}
            <b>Items</b> to mark goods that have not arrived, or drag one item to another route to split the order ·{" "}
            <b>Send box…</b> freezes the postage of what you packed.
          </div>
          <div className={styles.hint}>
            Automatic: medicines, drops and dry supplements → Kazakhstan · liquids, cosmetics, orthoses → UK · books →
            Armenia.
          </div>
        </div>
        {message && <div className={message.ok ? styles.ok : styles.error}>{message.text}</div>}
        {loading && !board && <Skeleton />}
        {board && (
          <>
            <div className={styles.workspace}>
              {lanes.map(box => (
                <Lane
                  key={box.route}
                  box={box}
                  busy={busy}
                  run={run}
                  selected={selection[box.route] ?? new Set()}
                  quote={quotes[box.route] ?? null}
                  onSelect={numbers => select(box.route, numbers)}
                  onDrop={(event, intoBox) => moveTo(box.route, event, intoBox)}
                />
              ))}

              <div className={styles.side}>
                {packetEmpty && (
                  <DropZone className={styles.target} onDrop={event => moveTo("KZ_single", event)}>
                    <div className={styles.targetTitle}>{ROUTE_NAMES.KZ_single}</div>
                    <div className={styles.hint}>Drop here to send straight to the buyer by Kazpost</div>
                  </DropZone>
                )}
                <DropZone className={styles.target} onDrop={event => moveTo(null, event)}>
                  <div className={styles.targetTitle}>
                    <RotateCcw size={16} /> Back to automatic
                  </div>
                  <div className={styles.hint}>Drop an order here to undo its hand-picked route</div>
                </DropZone>
                <DropZone className={`${styles.target} ${styles.holdTarget}`} onDrop={event => moveTo(HOLD, event)}>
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

            <DashboardCard>
              <DashboardCard.Header>
                <DashboardCard.Title>Sent boxes</DashboardCard.Title>
              </DashboardCard.Header>
              <DashboardCard.Content>
                <SentBoxes shipments={board.shipments} busy={busy} run={run} />
              </DashboardCard.Content>
            </DashboardCard>
          </>
        )}
      </div>
    </PreviewProvider>
  );
};
