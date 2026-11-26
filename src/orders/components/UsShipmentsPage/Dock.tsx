import { Button, Input } from "@saleor/macaw-ui-next";
import {
  ChevronDown,
  ChevronUp,
  Hourglass,
  Link2,
  Package,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
  Unlink,
  X,
} from "lucide-react";
import {
  type DragEvent,
  type ReactNode,
  type RefObject,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

import {
  type BoardOrder,
  type BoxQuote,
  createShipment,
  ROUTE_NAMES,
  type RouteId,
  unmergeOrder,
} from "./api";
import { type DraftBox, matchesDraftQuote } from "./boxes";
import { BreakdownTable } from "./Breakdown";
import { DropZone } from "./Lane";
import { MergeHints } from "./Merge";
import { type Run } from "./types";
import styles from "./UsShipmentsPage.module.css";
import {
  buyingName,
  buyingOf,
  kazpostLeg,
  kg,
  marginTone,
  orderList,
  parcels,
  type SaveState,
  saveText,
  straightSaving,
  usd,
  usd0,
} from "./utils";

const TONE_CLASS = {
  success1: styles.pillGood,
  warning1: styles.pillThin,
  critical1: styles.pillBad,
  default2: styles.pillNone,
};

// A Kazakhstan box takes CDEK and Ozon/WB orders alike (Alexander's parcel): no separate Ozon/WB box.
const ROUTES_WITH_BOXES: RouteId[] = ["KZ_box", "UK_box", "PL_box", "AM_box", "KZ_single"];
const KZ_GROUP: RouteId[] = ["KZ_box", "KZ_mp", "KZ_single"];

interface BoxPanelProps {
  box: DraftBox;
  orders: BoardOrder[];
  quote: BoxQuote | null;
  /** Hints switched on for every box; when off, a chip opens them box by box. */
  hints: boolean;
  active: boolean;
  busy: boolean;
  run: Run;
  onActivate: () => void;
  onRemoveOrder: (number: number) => void;
  onWeigh: (grams: number | null) => void;
  /** Keep the first group in this box and put each other group in a new box. */
  onSplit: (groups: number[][]) => void;
  /** Put an order in another box being packed (null: a new box on that route). */
  onMove: (number: number, route: RouteId, toBox: string | null) => void;
  /** Put a ready order not packed yet into this box. */
  onAdd: (number: number) => void;
  onDelete: () => void;
  onSent: () => void;
  onDrop: (event: DragEvent) => void;
}

/** "4.95" or "4,95" kg -> grams; empty clears the weighed weight. */
const parseKg = (text: string): number | null | undefined => {
  const value = Number(text.trim().replace(",", "."));

  if (text.trim() === "") {
    return null;
  }

  return Number.isFinite(value) && value >= 0.1 && value <= 60
    ? Math.round(value * 1000)
    : undefined;
};

export const BoxPanel = ({
  box,
  orders,
  quote,
  hints,
  active,
  busy,
  run,
  onActivate,
  onRemoveOrder,
  onWeigh,
  onSplit,
  onMove,
  onAdd,
  onDelete,
  onSent,
  onDrop,
}: BoxPanelProps): JSX.Element => {
  const [sending, setSending] = useState(false);
  // Send the orders still waiting too (Alexander collects them today).
  const [withWaiting, setWithWaiting] = useState(false);
  const [weight, setWeight] = useState(box.grams ? String(box.grams / 1000) : "");

  useEffect(
    function followBoxWeight() {
      setWeight(box.grams ? String(box.grams / 1000) : "");
    },
    [box.grams],
  );

  const commitWeight = (): void => {
    const grams = parseKg(weight);

    if (grams !== undefined && grams !== (box.grams ?? null)) {
      onWeigh(grams);
    }
  };
  const [tracking, setTracking] = useState("");
  const [note, setNote] = useState("");
  const [howOpen, setHowOpen] = useState(false);
  const fresh = matchesDraftQuote(box, quote);
  const [hintsHere, setHintsHere] = useState(false);
  const optionCount = fresh
    ? (quote.mergeHints?.length ?? 0) +
      (quote.moves?.length ?? 0) +
      (quote.adds?.length ?? 0) +
      (quote.advice?.length ?? 0) +
      Number(Boolean(quote.tier))
    : 0;
  const showHints = fresh && (hints || hintsHere);
  const against = fresh ? straightSaving(quote) : null;
  const difference = against ? Math.round(against.saving * 100) / 100 : 0;
  const directCount = fresh && quote.breakdown ? (quote.breakdown.direct ?? []).length : null;
  const warehouseCount = directCount === null ? null : box.orders.length - directCount;
  const packet = fresh ? kazpostLeg(quote.breakdown) : null;
  const goods = orders.reduce((sum, order) => sum + (order.unit?.goods_usd ?? 0), 0);
  const hasPartialProfit =
    fresh && Object.values(quote.details).some(order => order.netInBox == null);
  const profit = fresh && quote.margin !== null ? usd(quote.netUsd) : "Pending";
  const missingPickup =
    fresh &&
    quote.breakdown?.items.some(
      item => item.side === "first" && item.detail?.includes("not priced yet"),
    );
  // Boxes are planned before the goods arrive: only the orders in hand can leave.
  const waiting = orders.filter(order =>
    order.unit ? order.unit.status === "waiting" : order.status === "waiting",
  );
  const waitingSet = new Set(waiting.map(order => order.number));
  const inHand = box.orders.filter(number => !waitingSet.has(number));
  const allInHand = waiting.length === 0;
  const all = withWaiting && !allInHand;
  const leaving = all ? box.orders : inHand;
  const sendingPart = leaving.length < box.orders.length;
  const startsAtAlexander =
    KZ_GROUP.includes(box.route) &&
    orders
      .filter(order => leaving.includes(order.number))
      .every(order => (order.unit?.route ?? order.route) === "KZ_mp");

  const send = async (): Promise<void> => {
    const ok = await run(
      () =>
        createShipment({
          route: box.route,
          orderNumbers: leaving,
          tracking,
          note,
          boxGrams: sendingPart ? null : box.grams,
          // A Kazakhstan parcel of Ozon/WB goods only starts at Alexander's: no CDEK box leaves Minsk.
          status: startsAtAlexander ? "at_hub" : "sent",
          includeWaiting: all,
        }),
      all
        ? `${box.name} sent: all ${leaving.length} order(s); ${waiting.length} waiting set In hand`
        : allInHand
          ? `${box.name} sent: ${inHand.length} order(s)`
          : `${box.name}: ${inHand.length} order(s) in hand sent; ${waiting.length} still waiting stay in the box`,
    );

    if (ok) {
      if (allInHand || all) {
        onSent();
      } else {
        inHand.forEach(onRemoveOrder);
        setSending(false);
      }
    }
  };

  return (
    <DropZone
      className={`${styles.boxPanel} ${active ? styles.boxPanelActive : ""}`}
      onDrop={onDrop}
    >
      <div className={styles.boxPanelHead}>
        <Package size={18} />
        <span className={styles.boxName}>{box.name}</span>
        <span className={styles.count}>{box.orders.length}</span>
        <span className={styles.spacer} />
        {!active && (
          <button
            type="button"
            className={styles.linkButton}
            onClick={onActivate}
            title="Clicked cards go here"
          >
            Use for clicks
          </button>
        )}
        {active && <span className={styles.activeTag}>clicks go here</span>}
        <button
          type="button"
          className={styles.iconButton}
          onClick={onDelete}
          aria-label={`Delete ${box.name}`}
        >
          <Trash2 size={16} />
        </button>
      </div>

      {box.orders.length === 0 ? (
        <div className={styles.hint}>Drop cards here, or pick this box on a card.</div>
      ) : (
        <>
          <div className={styles.boxEstimate}>
            <div className={styles.boxMoney}>
              <div>
                <span>Delivery total</span>
                <strong>{fresh ? usd(quote.totalUsd) : "Calculating…"}</strong>
                {fresh && (
                  <small>{usd(quote.totalUsd / box.orders.length)} average per order</small>
                )}
              </div>
              <div>
                <span>Estimated {hasPartialProfit ? "partial profit" : "profit"}</span>
                <strong
                  className={
                    profit === "Pending" ? undefined : TONE_CLASS[marginTone(quote?.margin)]
                  }
                >
                  {profit}
                </strong>
                {fresh && quote.margin !== null && (
                  <small>{(quote.margin * 100).toFixed(1)}% margin</small>
                )}
              </div>
            </div>
            {warehouseCount !== null && warehouseCount > 0 && (
              <div className={styles.boxRouteMix}>
                {warehouseCount} via US warehouse{directCount ? ` · ${directCount} direct` : ""}
              </div>
            )}
            {against && (
              <div className={styles.boxComparison}>
                <span>Each order sent direct</span>
                <b>{usd(against.straight)}</b>
                <strong data-cheaper={difference >= 0}>
                  {difference === 0
                    ? "Same delivery cost"
                    : difference > 0
                      ? `Box plan saves ${usd(difference)} (${Math.round(against.share * 100)}%)`
                      : `Direct shipping saves ${usd(-difference)}`}
                </strong>
              </div>
            )}
          </div>
          {missingPickup && (
            <div className={styles.boxCostNotice}>
              Estimate excludes local Ozon/WB delivery and pickup costs.
            </div>
          )}
          {fresh &&
            packet &&
            packet.mode === "small packet" &&
            packet.heaviestKg > packet.limitKg * 0.9 && (
              <div className={styles.hint}>
                ⚖️ Kazpost small packet {packet.heaviestKg.toFixed(2)} kg of {packet.limitKg} kg:
                weigh it, over {packet.limitKg} kg it goes as a dearer parcel.
              </div>
            )}
          {fresh && !hints && optionCount > 0 && (
            <button
              type="button"
              className={styles.boxDetailsToggle}
              aria-expanded={hintsHere}
              onClick={() => setHintsHere(value => !value)}
            >
              <span>Packing options ({optionCount})</span>
              {hintsHere ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
            </button>
          )}
          {showHints && <MergeHints hints={quote.mergeHints} busy={busy} run={run} />}
          {showHints &&
            (quote.advice ?? []).map(advice => (
              <div
                key={advice.text}
                className={advice.kind === "split" ? styles.adviceSplit : styles.adviceNote}
              >
                <span>💡 {advice.text}</span>
                {advice.kind === "split" && advice.parts && (
                  <Button
                    size="small"
                    disabled={busy}
                    onClick={() => onSplit(advice.parts?.map(p => p.orders) ?? [])}
                  >
                    Split into {advice.parts.length} boxes
                  </Button>
                )}
              </div>
            ))}
          {showHints &&
            (quote.moves ?? []).map(move => (
              <div key={`move-${move.order}`} className={styles.adviceSplit}>
                <span>
                  💡 −{usd(move.saving)}: send #{move.order} ({kg(move.grams)}) in {move.toName}{" "}
                  instead of this box. Both boxes priced again with every fee
                  {move.route !== box.route
                    ? `; the order moves to ${ROUTE_NAMES[move.route]}`
                    : ""}
                  .
                </span>
                <Button
                  size="small"
                  disabled={busy}
                  onClick={() => onMove(move.order, move.route, move.toBox)}
                >
                  Move #{move.order}
                </Button>
              </div>
            ))}
          {showHints &&
            (quote.adds ?? []).map(add => (
              <div key={`add-${add.order}`} className={styles.adviceSplit}>
                <b>
                  Add #{add.order}
                  {add.waiting ? " · waiting" : ""}
                </b>
                <div className={styles.addMath}>
                  <span>Delivery total</span>
                  <b>
                    {usd(quote.totalUsd + add.extraUsd)} ({add.extraUsd >= 0 ? "+" : "−"}
                    {usd(Math.abs(add.extraUsd))})
                  </b>
                  <span>Average per order</span>
                  <b>
                    {usd(add.perOrderAfter)} (was {usd(add.perOrderNow)})
                  </b>
                </div>
                <Button
                  size="small"
                  disabled={busy}
                  onClick={() => onAdd(add.order)}
                  icon={<Plus size={14} />}
                >
                  Add #{add.order}
                </Button>
              </div>
            ))}
          {showHints && quote.tier && (
            <div className={styles.tierHint}>
              {kg(quote.tier.overGrams)} over the {kg(quote.tier.stepGrams)} price step: take out ~
              {quote.tier.overGrams} g
              {quote.tier.orders?.length
                ? ` (e.g. ${quote.tier.orders.map(item => `#${item.order}, ${kg(item.grams)}`).join(" or ")})`
                : ""}{" "}
              and send it in the next box to save ≈ {usd(quote.tier.savingUsd)}
            </div>
          )}
          {fresh && quote.ordersWithoutCost.length > 0 && (
            <div className={styles.warn}>
              No purchase cost (left out of the margin):{" "}
              {quote.ordersWithoutCost.map(number => `#${number}`).join(", ")}
            </div>
          )}
          {waiting.length > 0 && (
            <div className={styles.boxWaiting}>
              <Hourglass size={14} />
              <b>
                {inHand.length} of {box.orders.length} orders in hand
              </b>
            </div>
          )}
          <table className={styles.boxOrderTable} aria-label="Box order finances">
            <thead>
              <tr>
                <th>Order</th>
                <th>Delivery</th>
                <th>Profit</th>
                <th>Margin</th>
                <th aria-label="Actions" />
              </tr>
            </thead>
            <tbody>
              {parcels(
                box.orders.map(number => ({
                  number,
                  together: fresh
                    ? (quote.together ?? []).find(group => group.includes(number))
                    : undefined,
                })),
              ).map(group => {
                const numbers = group.map(order => order.number);
                const merged = numbers.length > 1;
                const details = fresh ? numbers.map(number => quote.details[String(number)]) : [];
                // A merged parcel has one margin: its orders' net over their revenue.
                const known = details.every(
                  detail => detail && detail.netInBox !== null && detail.revenue,
                );
                const revenue = details.reduce((sum, detail) => sum + (detail?.revenue ?? 0), 0);
                const margin = !fresh
                  ? undefined
                  : known && revenue
                    ? merged
                    ? details.reduce((sum, detail) => sum + (detail?.netInBox ?? 0), 0) / revenue
                    : details[0].marginInBox
                  : null;

                const late = numbers.filter(number => waitingSet.has(number));

                return (
                  <tr key={numbers.join("-")}>
                    <th scope="row">
                      <span
                        className={styles.boxOrderRef}
                        title={
                          late.length > 0
                            ? late
                                .map(number => {
                                  const order = orders.find(item => item.number === number);

                                  return `#${number} ${order ? buyingName(buyingOf(order)) : "waiting for goods"}`;
                                })
                                .join(", ")
                            : undefined
                        }
                      >
                        {late.length > 0 && <Hourglass size={12} aria-label="Waiting for goods" />}
                        {merged && <Link2 size={13} aria-label="One parcel" />}
                        {orderList(numbers)}
                      </span>
                    </th>
                    <td>
                      {fresh
                        ? usd(details.reduce((sum, detail) => sum + (detail?.postInBox ?? 0), 0))
                        : "…"}
                    </td>
                    <td className={margin != null && margin < 0 ? styles.boxNegative : undefined}>
                      {fresh && known
                        ? usd(details.reduce((sum, detail) => sum + (detail?.netInBox ?? 0), 0))
                        : "—"}
                    </td>
                    <td>{margin == null ? "—" : `${(margin * 100).toFixed(1)}%`}</td>
                    <td>
                      {merged && (
                        <button
                          type="button"
                          className={styles.iconButton}
                          aria-label={`Send ${orderList(numbers)} as separate parcels`}
                          title="Separate parcels again"
                          disabled={busy}
                          onClick={() =>
                            void run(
                              () => unmergeOrder(numbers[numbers.length - 1]),
                              `${orderList(numbers)} separated`,
                            )
                          }
                        >
                          <Unlink size={14} />
                        </button>
                      )}
                      <button
                        type="button"
                        className={styles.iconButton}
                        aria-label={`Take ${orderList(numbers)} out of ${box.name}`}
                        onClick={() => numbers.forEach(onRemoveOrder)}
                      >
                        <X size={14} />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {fresh && quote.breakdown && (
            <>
              <button
                type="button"
                className={styles.boxDetailsToggle}
                aria-expanded={howOpen}
                onClick={() => setHowOpen(value => !value)}
              >
                <span>Delivery breakdown</span>
                {howOpen ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
              </button>
              {howOpen && <BreakdownTable breakdown={quote.breakdown} />}
            </>
          )}
          <div className={styles.stats}>
            <span>Weight · goods sold</span>
            <b>
              {kg(
                fresh
                  ? quote.boxGrams
                  : orders.reduce((sum, order) => sum + (order.unit?.parcel_grams ?? 0), 0),
              )}
              {fresh && quote.weighed ? " weighed" : " est."} ·{" "}
              {usd0(fresh ? quote.goodsUsd : goods)}
            </b>
            <span>Actual weight</span>
            <span className={styles.weighRow}>
              <input
                className={`${styles.select} ${styles.weighInput}`}
                inputMode="decimal"
                placeholder="kg"
                aria-label={`Weighed weight of ${box.name}, kg`}
                value={weight}
                disabled={busy}
                onChange={event => setWeight(event.target.value)}
                onBlur={commitWeight}
                onKeyDown={event => {
                  if (event.key === "Enter") {
                    commitWeight();
                  }
                }}
              />
              {parseKg(weight) === undefined && <span className={styles.warn}>0.1–60 kg</span>}
            </span>
          </div>
          <div className={styles.boxActions}>
            {inHand.length === 0 && (
              <span className={styles.hint}>
                Mark goods <b>In hand</b> in Procurement when they arrive to enable sending.
              </span>
            )}
            <span className={styles.spacer} />
            {!allInHand && (
              <Button
                size="small"
                variant="secondary"
                disabled={busy}
                title="Every order leaves now, the ones still waiting too (their goods are collected today): their items are set In hand"
                onClick={() => {
                  setSending(value => !(value && withWaiting));
                  setWithWaiting(true);
                }}
              >
                Send all {box.orders.length}…
              </Button>
            )}
            <Button
              size="small"
              className={inHand.length === 0 ? styles.hidden : undefined}
              disabled={busy || inHand.length === 0}
              title={
                allInHand
                  ? undefined
                  : "Only the orders in hand leave now; the ones still waiting stay in this box for the next one"
              }
              onClick={() => {
                setSending(value => !(value && !withWaiting));
                setWithWaiting(false);
              }}
            >
              {allInHand ? "Send this box…" : `Send the ${inHand.length} in hand…`}
            </Button>
          </div>
          {sending && (
            <div className={styles.sendForm}>
              <Input
                name={`tracking-${box.id}`}
                label="Tracking of the box (optional)"
                value={tracking}
                maxLength={100}
                onChange={event => setTracking(event.target.value)}
              />
              <Input
                name={`note-${box.id}`}
                label="Note (optional)"
                value={note}
                maxLength={500}
                onChange={event => setNote(event.target.value)}
              />
              {sendingPart && box.grams && (
                <span className={styles.hint}>
                  Only the orders leaving now are priced. Their weight is estimated from those orders.
                </span>
              )}
              {all && (
                <span className={styles.hint}>
                  {waiting.map(order => `#${order.number}`).join(", ")} still wait for goods: they
                  leave with the box and their items are set <b>In hand</b>.
                </span>
              )}
              <Button disabled={busy || leaving.length === 0} onClick={() => void send()}>
                Mark {leaving.length} order(s) as sent in {box.name}
                {all || allInHand ? "" : ` (${waiting.length} waiting stay)`}
              </Button>
            </div>
          )}
        </>
      )}
    </DropZone>
  );
};

interface DockProps {
  /** The page the dock spans: it is fixed to the bottom of the screen at the page's left edge and width. */
  anchor: RefObject<HTMLDivElement>;
  onHeight: (height: number) => void;
  /** Proposal or reset confirmation shown above the boxes. */
  planner?: ReactNode;
  onAuto: () => void;
  onReset: () => void;
  boxes: DraftBox[];
  /** Whether the boxes being packed are saved on the server. */
  saved: SaveState;
  ordersByBox: Record<string, BoardOrder[]>;
  quotes: Record<string, BoxQuote | null>;
  hints: boolean;
  activeBoxes: Partial<Record<RouteId, string>>;
  busy: boolean;
  run: Run;
  onCreate: (route: RouteId) => void;
  onActivate: (box: DraftBox) => void;
  onRemoveOrder: (box: DraftBox, number: number) => void;
  onWeigh: (box: DraftBox, grams: number | null) => void;
  onSplit: (box: DraftBox, groups: number[][]) => void;
  onMove: (number: number, route: RouteId, toBox: string | null) => void;
  onAdd: (box: DraftBox, number: number) => void;
  onDelete: (box: DraftBox) => void;
  onSent: (box: DraftBox) => void;
  onDrop: (box: DraftBox, event: DragEvent) => void;
}

/** The boxes being packed, docked at the bottom of the screen so cards can be dropped on them from anywhere. */
export const Dock = ({
  anchor,
  onHeight,
  planner,
  onAuto,
  onReset,
  boxes,
  saved,
  ordersByBox,
  quotes,
  hints,
  activeBoxes,
  busy,
  run,
  onCreate,
  onActivate,
  onRemoveOrder,
  onWeigh,
  onSplit,
  onMove,
  onAdd,
  onDelete,
  onSent,
  onDrop,
}: DockProps): JSX.Element => {
  const [open, setOpen] = useState(true);
  const [frame, setFrame] = useState<{ left: number; width: number } | null>(null);
  const dockRef = useRef<HTMLDivElement>(null);
  const packed = boxes.reduce((sum, box) => sum + box.orders.length, 0);

  useLayoutEffect(
    function followThePage() {
      const measure = (): void => {
        const rect = anchor.current?.getBoundingClientRect();

        if (rect) {
          setFrame({ left: rect.left, width: rect.width });
        }
      };
      const observer = new ResizeObserver(measure);

      if (anchor.current) {
        observer.observe(anchor.current);
      }

      window.addEventListener("resize", measure);
      measure();

      return function stopFollowing(): void {
        observer.disconnect();
        window.removeEventListener("resize", measure);
      };
    },
    [anchor],
  );

  useEffect(
    function reportHeight() {
      const node = dockRef.current;

      if (!node) {
        return;
      }

      const observer = new ResizeObserver(() => onHeight(node.offsetHeight));

      observer.observe(node);
      onHeight(node.offsetHeight);

      return function stopReporting(): void {
        observer.disconnect();
      };
    },
    [onHeight],
  );

  return (
    <div
      ref={dockRef}
      className={styles.dock}
      style={frame ? { left: frame.left, width: frame.width } : undefined}
    >
      <div className={styles.dockHead}>
        <span className={styles.boxName}>Boxes being packed</span>
        <span className={styles.count}>{boxes.length}</span>
        <span
          className={saved.state === "failed" ? styles.saveFailed : styles.saveOk}
          title="Boxes being packed are kept on the server: every device sees them, nothing to press"
        >
          {saveText(saved)}
        </span>
        <span className={styles.hint}>
          {packed} order(s) packed · drop cards on a box from anywhere · × takes an order out
        </span>
        <span className={styles.spacer} />
        <Button disabled={busy} onClick={onAuto} icon={<Sparkles size={14} />}>
          Auto-distribute
        </Button>
        <Button
          variant="secondary"
          disabled={busy}
          onClick={onReset}
          icon={<RotateCcw size={14} />}
        >
          Reset…
        </Button>
        {ROUTES_WITH_BOXES.map(route => (
          <Button
            key={route}
            variant="secondary"
            size="small"
            disabled={busy}
            onClick={() => onCreate(route)}
            icon={<Plus size={14} />}
          >
            {ROUTE_NAMES[route]}
          </Button>
        ))}
        <button
          type="button"
          className={styles.iconButton}
          aria-label={open ? "Collapse the boxes" : "Expand the boxes"}
          onClick={() => setOpen(value => !value)}
        >
          {open ? <ChevronDown size={18} /> : <ChevronUp size={18} />}
        </button>
      </div>
      {planner}
      {open && (
        <div className={styles.dockRow}>
          {boxes.length === 0 && (
            <div className={styles.hint}>
              No boxes yet. Add one with the buttons above, or click a card: it starts a box for its
              route.
            </div>
          )}
          {boxes.map(box => (
            <BoxPanel
              key={box.id}
              box={box}
              orders={ordersByBox[box.id] ?? []}
              quote={quotes[box.id] ?? null}
              hints={hints}
              active={activeBoxes[box.route] === box.id}
              busy={busy}
              run={run}
              onActivate={() => onActivate(box)}
              onRemoveOrder={number => onRemoveOrder(box, number)}
              onWeigh={grams => onWeigh(box, grams)}
              onSplit={groups => onSplit(box, groups)}
              onMove={onMove}
              onAdd={number => onAdd(box, number)}
              onDelete={() => onDelete(box)}
              onSent={() => onSent(box)}
              onDrop={event => onDrop(box, event)}
            />
          ))}
        </div>
      )}
    </div>
  );
};
