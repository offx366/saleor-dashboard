import { orderUrl } from "@dashboard/orders/urls";
import { Button, Text } from "@saleor/macaw-ui-next";
import {
  ChevronDown,
  ChevronRight,
  ExternalLink,
  Hourglass,
  Link2,
  MessageSquare,
  Plus,
  RotateCcw,
  Send,
  Trash2,
  Unlink,
  X,
} from "lucide-react";
import { useState } from "react";
import { Link, useHistory, useLocation } from "react-router-dom";

import { OrderReopenFulfillmentDialog } from "../OrderReopenFulfillmentDialog/OrderReopenFulfillmentDialog";
import {
  addComment,
  type BoardOrder,
  changeShipment,
  deleteComment,
  deleteShipment,
  mergeOrders,
  moveShipmentOrder,
  reopenForUsShipping,
  ROUTE_NAMES,
  type RouteBox,
  sendBox,
  type Shipment,
  SHIPMENT_STATUS_NAMES,
  SHIPMENT_STATUSES,
  type ShipmentOrder,
  type ShipmentStatus,
  splitShipment,
  unmergeOrder,
  updateShipment,
} from "./api";
import { BreakdownTable } from "./Breakdown";
import { DestinationComparison } from "./DestinationComparison";
import { readDrop } from "./dnd";
import { HintsChip } from "./Hints";
import { DropZone } from "./Lane";
import { MergeHints } from "./Merge";
import { PreviewImage } from "./preview";
import { PackingHints } from "./Savings";
import { type Run } from "./types";
import styles from "./UsShipmentsPage.module.css";
import { boxCandidates, buyingName, hintSummary, kg, marginTone, orderList, parcels, usd } from "./utils";

const THUMBS = 10;
const stageNames: Record<string, string> = {
  label: "Awaiting pickup", transit: "In transit", out: "Out for delivery", pickup: "Ready for collection",
  delivered: "Delivered", issue: "Delivery exception", return: "Returning",
};
const phaseNames = { planned: "Planned", moving: "Before US prep", prep: "At US prep",
  lastMile: "Final delivery", delivered: "Delivered" };
const boxPhase = (box: Shipment): keyof typeof phaseNames =>
  box.progress?.phase ?? ({ planned: "planned", sent: "moving", at_hub: "moving", at_prep: "prep", delivered: "delivered" } as const)[box.status ?? "sent"];

const TONE_CLASS = {
  success1: styles.pillGood,
  warning1: styles.pillThin,
  critical1: styles.pillBad,
  default2: styles.pillNone,
};

const STATUS_CLASS: Record<ShipmentStatus, string> = {
  planned: styles.statusPlanned,
  sent: styles.statusSent,
  at_hub: styles.statusHub,
  at_prep: styles.statusPrep,
  delivered: styles.statusDone,
};

const when = (iso: string): string =>
  new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

const day = (iso: string): string =>
  new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

/** Report a box profit only when every included order has a known contribution. */
const boxMargin = (orders: ShipmentOrder[]): { net: number; margin: number } | null => {
  const known = orders.filter(order => !order.omitted && order.margin != null && order.net != null && order.revenue);
  const revenue = known.reduce((sum, order) => sum + (order.revenue ?? 0), 0);

  if (!revenue || known.length !== orders.filter(order => !order.omitted).length) {
    return null;
  }

  const net = known.reduce((sum, order) => sum + (order.net ?? 0), 0);

  return { net, margin: net / revenue };
};

interface OrderBlockProps {
  order: ShipmentOrder;
  busy: boolean;
  onTakeOut?: () => void;
  onReopen?: () => void;
  /** Other orders of the box it can be merged with into one parcel. */
  mergeWith?: ShipmentOrder[];
  onMerge?: (number: number) => void;
  onUnmerge?: () => void;
  /** Part of a merged parcel: its weight, postage and margin are the parcel's, shown once above. */
  inParcel?: boolean;
}

const OrderBlock = ({
  order,
  busy,
  onTakeOut,
  onReopen,
  mergeWith = [],
  onMerge,
  onUnmerge,
  inParcel = false,
}: OrderBlockProps): JSX.Element => (
  <div className={styles.sentOrder}>
    <div className={styles.sentOrderHead}>
      <b>#{order.number}</b>
      {order.orderId && (
        <Link
          to={orderUrl(order.orderId)}
          target="_blank"
          rel="noreferrer"
          className={styles.open}
          aria-label={`Open order #${order.number}`}
        >
          <ExternalLink size={14} />
        </Link>
      )}
      {order.store === "books" && <span className={styles.badge}>books</span>}
      <span className={styles.sentCustomer}>{order.customer || "—"}</span>
      {order.omitted && <span className={styles.sentWaiting}>Outside this box</span>}
      {order.omitted && order.fulfilled && onReopen && (
        <button
          type="button"
          className={styles.reopenButton}
          disabled={busy}
          onClick={onReopen}
          title="Silently cancel fulfillment (zero buyer email), keep old tracking until UK→US dispatch, and return this order to US shipping"
          data-test-id={`sent-box-reopen-${order.number}`}
        >
          <RotateCcw size={12} /> Reopen silently
        </button>
      )}
      {order.omitted && !order.fulfilled && order.reopened && (
        <span className={styles.reopenPill}>Reopened · open in Pack</span>
      )}
      {order.lastMile && (
        <a className={styles.meta} target="_blank" rel="noreferrer"
          href={`https://tools.usps.com/go/TrackConfirmAction?tLabels=${encodeURIComponent(order.lastMile.tracking)}`}
          title={order.lastMile.tracking}>
          USPS · {stageNames[order.lastMile.stage] ?? "Tracking"} ↗
        </a>
      )}
      {order.waiting && (
        <span className={styles.sentWaiting} title="Its goods are still on the way: it leaves once they are in hand">
          <Hourglass size={12} /> {buyingName(order.buying ?? null)}
        </span>
      )}
      <span className={styles.spacer} />
      {!inParcel && !order.omitted && (
        <span className={styles.meta}>
          {kg(order.parcelGrams)} · post {usd(order.costUsd)}
          {order.costUsd !== order.estCostUsd ? ` (est. ${usd(order.estCostUsd)})` : ""}
        </span>
      )}
      {!order.omitted && (
        <span className={styles.meta}>
          {order.margin != null && order.net != null ? `Est. profit ${usd(order.net)}` : "Profit pending"}
        </span>
      )}
      {!order.omitted && !inParcel && order.margin !== undefined && (
        <span className={`${styles.pill} ${TONE_CLASS[marginTone(order.margin)]}`}>
          {order.margin === null ? "margin —" : `${(order.margin * 100).toFixed(1)}%`}
        </span>
      )}
      {onUnmerge && (
        <button
          type="button"
          className={styles.iconButton}
          aria-label={`Send #${order.number} as its own parcel`}
          title="Own parcel again: take it out of the merged parcel"
          disabled={busy}
          onClick={onUnmerge}
        >
          <Unlink size={14} />
        </button>
      )}
      {onMerge && mergeWith.length > 0 && (
        <select
          className={styles.mergeSelect}
          aria-label={`Merge #${order.number} with another order into one parcel`}
          title="One buyer, one parcel: one packing, one prep fee, one label"
          value=""
          disabled={busy}
          onChange={event => event.target.value && onMerge(Number(event.target.value))}
        >
          <option value="">🔗 Merge with…</option>
          {mergeWith.map(other => (
            <option key={other.number} value={other.number}>
              #{other.number} · {other.customer || "—"}
            </option>
          ))}
        </select>
      )}
      {onTakeOut && (
        <button
          type="button"
          className={styles.iconButton}
          aria-label={`Take #${order.number} out of the box`}
          title="Take out of this box: the order goes back to the open boxes"
          disabled={busy}
          onClick={onTakeOut}
        >
          <X size={14} />
        </button>
      )}
    </div>
    {order.destinationQuote && !order.omitted && (
      <details className={styles.destinationPanel}>
        <summary>Compare routes at current rates</summary>
        <DestinationComparison quote={order.destinationQuote} recorded />
      </details>
    )}
    <div className={styles.sentItems}>
      {order.lines.map(line => (
        <div key={line.sku || line.name} className={styles.sentItem}>
          <PreviewImage className={styles.itemImage} src={line.image} alt={line.name} />
          <span className={styles.itemName}>
            {line.name} <b>× {line.qty}</b>
          </span>
          <span className={styles.meta}>{usd(line.price)}</span>
        </div>
      ))}
    </div>
  </div>
);

interface ShipmentCardProps {
  shipment: Shipment;
  /** Open orders that could still go in (ready ones; while it is planned, waiting ones too). */
  candidates: BoardOrder[];
  /** Hints switched on for every box; when off, a chip opens them box by box. */
  hints: boolean;
  busy: boolean;
  run: Run;
}

const ShipmentCard = ({ shipment, candidates, hints, busy, run }: ShipmentCardProps): JSX.Element => {
  const [open, setOpen] = useState(false);
  const [actual, setActual] = useState(shipment.actualCostUsd !== null ? String(shipment.actualCostUsd) : "");
  const [tracking, setTracking] = useState(shipment.tracking ?? "");
  const [comment, setComment] = useState("");
  const [confirmUndo, setConfirmUndo] = useState(false);
  const [hintsHere, setHintsHere] = useState(false);
  const [sending, setSending] = useState(false);
  const [reopenTarget, setReopenTarget] = useState<ShipmentOrder | null>(null);
  const packing = shipment.packing;
  const summary = hintSummary([
    ...(shipment.better ? [shipment.better.saving] : []),
    ...(shipment.mergeHints ?? []).map(hint => hint.saving),
    ...(packing?.moves ?? []).map(move => move.saving),
    ...(packing?.adds ?? []).map(item => -item.extraUsd),
    ...(packing?.split ? [packing.split.saving] : []),
    ...(packing?.tier ? [packing.tier.savingUsd] : []),
  ]);
  const showHints = hints || hintsHere;
  const status = shipment.status ?? "sent";
  const details = shipment.details ?? [];
  const comments = shipment.comments ?? [];
  const lines = details.filter(order => !order.omitted).flatMap(order => order.lines);
  const result = boxMargin(details);
  const ledger = shipment.ledger;
  const progress = shipment.progress;
  const cost = ledger ? ledger.transport + ledger.prep + ledger.labels : shipment.actualCostUsd ?? shipment.estCostUsd;
  const name = `Box #${shipment.id}`;
  const open_ = status !== "delivered";
  const planned = status === "planned";
  const waiting = shipment.waiting ?? [];
  const inHand = shipment.orders.length - waiting.length;
  // A Kazakhstan parcel of goods bought on Ozon/WB only starts at Alexander's: no CDEK box leaves Minsk.
  const startsThere =
    shipment.route === "KZ_mp" || details.every(order => (order.route ?? shipment.route) === "KZ_mp");
  const [where, setWhere] = useState<ShipmentStatus>(startsThere ? "at_hub" : "sent");
  const send = async (): Promise<void> => {
    const left = waiting.length > 0 ? `; ${orderList(waiting)} stay planned in a new box` : "";

    if (await run(() => sendBox(shipment.id, where, tracking), `${name}: ${inHand} order(s) left${left}`)) {
      setSending(false);
    }
  };
  const add = (numbers: number[]): void =>
    void run(
      () => changeShipment(shipment.id, { add: numbers }),
      `${numbers.map(n => `#${n}`).join(", ")} added to ${name}; the box is priced again`,
    );
  const merge = (numbers: number[]): void =>
    void run(() => mergeOrders(numbers), `${orderList(numbers)} merged into one parcel; ${name} is priced again`);
  const unmerge = (number: number): void =>
    void run(() => unmergeOrder(number), `#${number} goes as its own parcel again; ${name} is priced again`);
  const takeOut = (number: number): void =>
    void run(() => changeShipment(shipment.id, { remove: [number] }), `#${number} taken out of ${name}`);

  const save = (): void =>
    void run(
      () =>
        updateShipment({
          id: shipment.id,
          tracking,
          actualCostUsd: actual.trim() ? Number(actual.replace(",", ".")) : null,
        }),
      `${name} saved`,
    );

  const postComment = async (): Promise<void> => {
    if (comment.trim() && (await run(() => addComment(shipment.id, comment.trim())))) {
      setComment("");
    }
  };

  return (
    <DropZone
      className={`${styles.sentCard} ${open ? styles.sentCardOpen : ""}`}
      onDrop={event => {
        const payload = readDrop(event);

        if (payload?.type === "order" && open_ && !shipment.orders.includes(payload.number)) {
          add([payload.number]);
        }
      }}
    >
      <div
        className={styles.sentHead}
        role="button"
        tabIndex={0}
        aria-expanded={open}
        onClick={() => setOpen(value => !value)}
        onKeyDown={event => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            setOpen(value => !value);
          }
        }}
      >
        {open ? <ChevronDown size={18} /> : <ChevronRight size={18} />}
        <span className={styles.boxName}>{name}</span>
        <span className={styles.chip}>{ROUTE_NAMES[shipment.route] ?? shipment.label}</span>
        <span className={styles.meta}>{day(shipment.shippedAt)}</span>
        <span className={styles.meta}>
          {details.length ? details.filter(order => !order.omitted).length : shipment.orders.length} order(s){shipment.boxGrams ? ` · ${kg(shipment.boxGrams)}` : ""}
        </span>
        <span className={styles.meta}>
          {usd(cost)}
          {ledger ? " · labels paid, prep estimated" : shipment.actualCostUsd != null ? " · recorded delivery" : " · delivery estimate"}
        </span>
        {result && (
          <span className={`${styles.pill} ${TONE_CLASS[marginTone(result.margin)]}`}>
            Est. profit {usd(result.net)} · {(result.margin * 100).toFixed(1)}%
          </span>
        )}
        {!result && <span className={styles.meta}>Profit pending</span>}
        {planned && waiting.length > 0 && (
          <span className={styles.sentWaiting} title={`Still waiting for goods: ${orderList(waiting)}`}>
            <Hourglass size={12} /> {waiting.length} waiting for goods
          </span>
        )}
        {comments.length > 0 && (
          <span className={`${styles.meta} ${styles.withInfo}`} title={`${comments.length} comment(s)`}>
            <MessageSquare size={14} /> {comments.length}
          </span>
        )}
        {!hints && (
          <HintsChip
            count={summary.count}
            best={summary.best}
            open={hintsHere}
            onToggle={() => setHintsHere(value => !value)}
          />
        )}
        <span className={styles.spacer} />
        {progress && (
          <span className={styles.carrierPhase} data-phase={progress.phase}>{phaseNames[progress.phase]}</span>
        )}
        {(open || !progress) && (
          <>
            <small className={styles.meta}>Manual status</small>
            <select
              className={`${styles.select} ${styles.statusSelect} ${STATUS_CLASS[status]}`}
              aria-label={`Status of ${name}`}
              value={status}
              disabled={busy}
              onClick={event => event.stopPropagation()}
              onKeyDown={event => event.stopPropagation()}
              onChange={event =>
                void run(
                  () => updateShipment({ id: shipment.id, status: event.target.value as ShipmentStatus }),
                  `${name}: ${SHIPMENT_STATUS_NAMES[event.target.value as ShipmentStatus]}`,
                )
              }
            >
              {SHIPMENT_STATUSES.map(value => (
                <option key={value} value={value}>
                  {SHIPMENT_STATUS_NAMES[value]}
                </option>
              ))}
            </select>
          </>
        )}
      </div>

      {progress && !planned && (
        <div className={styles.deliveryProgress}>
          {progress.phase === "prep" && progress.labels > 0 && progress.labels === progress.parcels &&
            progress.handedOff === 0 && progress.issues === 0 && <strong>Awaiting carrier pickup</strong>}
          {progress.parcels > 0 && (
            <div className={styles.parcelCounts}>
              {([
                ["labeled", progress.labels],
                ["with carrier or delivered", progress.handedOff],
                ["delivered", progress.delivered],
              ] as const).map(([label, count]) => (
                <span key={label}>
                  {count}/{progress.parcels} {label}
                  <progress aria-label={label} value={count} max={progress.parcels} />
                </span>
              ))}
            </div>
          )}
          {progress.issues > 0 && <b>{progress.issues} need attention</b>}
          {progress.latestScan && <small>{progress.latestScan}</small>}
        </div>
      )}
      {planned && (
        <div className={styles.plannedBar}>
          <span>
            <b>Planned:</b> saved here while it is formed.{" "}
            {waiting.length === 0
              ? "Every order is in hand: it can leave."
              : inHand > 0
                ? `${inHand} of ${shipment.orders.length} in hand; ${orderList(waiting)} still on the way.`
                : "Nothing in hand yet: it leaves once the goods are there."}
          </span>
          <span className={styles.spacer} />
          <Button
            variant={waiting.length === 0 ? "primary" : "secondary"}
            size="small"
            disabled={busy || inHand === 0}
            onClick={() => setSending(value => !value)}
          >
            <Send size={14} />
            {waiting.length === 0 ? "Send this box…" : `Send the ${inHand} in hand…`}
          </Button>
          {sending && (
            <div className={styles.plannedSend}>
              <select
                className={styles.select}
                aria-label={`Where ${name} is now`}
                value={where}
                disabled={busy}
                onChange={event => setWhere(event.target.value as ShipmentStatus)}
              >
                <option value="sent">{SHIPMENT_STATUS_NAMES.sent}: packed, leaves Minsk</option>
                <option value="at_hub">{SHIPMENT_STATUS_NAMES.at_hub}: it starts there</option>
              </select>
              <input
                className={styles.select}
                aria-label="Tracking"
                placeholder="tracking (optional)"
                value={tracking}
                disabled={busy}
                onChange={event => setTracking(event.target.value)}
              />
              <Button size="small" disabled={busy} onClick={() => void send()}>
                Mark {inHand} order(s) as left
                {waiting.length > 0 ? ` (${waiting.length} stay planned)` : ""}
              </Button>
            </div>
          )}
        </div>
      )}
      {showHints && shipment.better && (
        <div className={styles.betterNow}>
          <span>
            💡 Cheaper now: {shipment.better.how.join("; ") || "a cheaper way"}: {usd(shipment.better.usd)} instead
            of {usd(shipment.estCostUsd)} (−{usd(shipment.better.saving)})
          </span>
          <Button
            size="small"
            disabled={busy}
            onClick={() =>
              void run(() => changeShipment(shipment.id, {}), `${name} priced the cheapest way: ${usd(shipment.better?.usd)}`)
            }
          >
            Switch to it
          </Button>
        </div>
      )}
      {showHints && (
        <MergeHints hints={shipment.mergeHints} busy={busy} run={run} className={styles.mergeHintSent} />
      )}
      <PackingHints
        advice={showHints ? packing : null}
        route={shipment.route}
        busy={busy}
        onMove={move =>
          void run(
            () => moveShipmentOrder({ order: move.order, from: shipment.id, to: move.toBox, route: move.route }),
            `#${move.order} moved from ${name} to ${move.toName}; both boxes priced again`,
          )
        }
        onAdd={number => add([number])}
        onSplit={groups =>
          void run(() => splitShipment(shipment.id, groups), `${name} split into ${groups.length} boxes`)
        }
      />
      {!open && lines.length > 0 && (
        <div className={styles.sentThumbs}>
          {lines.slice(0, THUMBS).map((line, index) => (
            <span key={`${line.sku}-${index}`} className={styles.thumb} title={`${line.name} × ${line.qty}`}>
              <PreviewImage src={line.image} alt={line.name} />
              {line.qty > 1 && <span className={styles.qty}>×{line.qty}</span>}
            </span>
          ))}
          {lines.length > THUMBS && <span className={styles.more}>+{lines.length - THUMBS}</span>}
        </div>
      )}

      {open && (
        <div className={styles.sentBody}>
          <div className={styles.sentOrders}>
            {details.length > 0 ? (
              parcels(details).map(group => {
                const blocks = group.map(order => (
                  <OrderBlock
                    key={order.number}
                    order={order}
                    busy={busy}
                    onTakeOut={open_ ? () => takeOut(order.number) : undefined}
                    onReopen={
                      order.omitted && order.fulfilled
                        ? () => setReopenTarget(order)
                        : undefined
                    }
                    mergeWith={details.filter(
                      other => other.number !== order.number && !(order.together ?? []).includes(other.number),
                    )}
                    onMerge={open_ ? other => merge([order.number, other]) : undefined}
                    onUnmerge={open_ && group.length > 1 ? () => unmerge(order.number) : undefined}
                    inParcel={group.length > 1}
                  />
                ));
                const together = boxMargin(group);

                return group.length > 1 ? (
                  <div key={group[0].number} className={styles.parcel}>
                    <div className={styles.parcelHead}>
                      <Link2 size={14} /> One parcel to {group[0].customer || "one buyer"} ·{" "}
                      {orderList(group.map(order => order.number))}
                      <span className={styles.spacer} />
                      <span className={styles.meta}>
                        {kg(group.reduce((sum, order) => sum + order.parcelGrams, 0))} · post{" "}
                        {usd(group.reduce((sum, order) => sum + order.costUsd, 0))}
                        {together ? ` · net ${usd(together.net)}` : ""}
                      </span>
                      {together && (
                        <span
                          className={`${styles.pill} ${TONE_CLASS[marginTone(together.margin)]}`}
                          title="Margin of the parcel: its orders' net over their revenue"
                        >
                          {(together.margin * 100).toFixed(1)}%
                        </span>
                      )}
                    </div>
                    {blocks}
                  </div>
                ) : (
                  blocks
                );
              })
            ) : (
              <Text size={2}>{shipment.orders.map(number => `#${number}`).join(", ")}</Text>
            )}
            {open_ && (
              <div className={styles.sentAdd}>
                <Plus size={16} />
                <select
                  className={styles.select}
                  aria-label={`Add an order to ${name}`}
                  value=""
                  disabled={busy || candidates.length === 0}
                  onChange={event => event.target.value && add([Number(event.target.value)])}
                >
                  <option value="">
                    {candidates.length
                      ? `Add an order to this box (${candidates.length} ${planned ? "open" : "ready"} on this route)…`
                      : `No ${planned ? "open" : "ready"} orders on this route to add`}
                  </option>
                  {candidates.map(order => (
                    <option key={order.number} value={order.number}>
                      #{order.number} · {order.customer || "—"} · {kg(order.unit?.parcel_grams ?? order.parcelGrams)}
                    </option>
                  ))}
                </select>
                <span className={styles.hint}>or drag a card onto this box</span>
              </div>
            )}
          </div>

          <div className={styles.sentSide}>
            <section className={styles.sentSection}>
              {ledger && <div className={styles.ledger}>
                <b>Shipping used for profit</b>
                <span>To US prep <strong>{usd(ledger.transport)}</strong></span>
                <span>US prep estimate <strong>{usd(ledger.prep)}</strong></span>
                <span>Purchased labels <strong>{usd(ledger.labels)}</strong></span>
                <small>{ledger.note}</small>
              </div>}
              <div className={styles.sentSectionTitle}>{ledger ? "Original shipping budget" : "What the postage is made of"}</div>
              {shipment.breakdown ? (
                <>
                  <BreakdownTable breakdown={shipment.breakdown} />
                  {shipment.breakdownRecomputed && (
                    <div className={styles.hint}>
                      Sent before breakdowns were kept: shown at today&apos;s tariffs. The frozen estimate is{" "}
                      {usd(shipment.estCostUsd)}.
                    </div>
                  )}
                </>
              ) : (
                <div className={styles.hint}>Estimate {usd(shipment.estCostUsd)}.</div>
              )}
            </section>

            <section className={styles.sentSection}>
              <div className={styles.sentSectionTitle}>Real cost and tracking</div>
              <div className={styles.inline}>
                <input
                  className={styles.select}
                  aria-label="Real cost, USD"
                  placeholder="real cost, $"
                  inputMode="decimal"
                  value={actual}
                  disabled={busy}
                  onChange={event => setActual(event.target.value)}
                />
                <input
                  className={styles.select}
                  aria-label="Tracking"
                  placeholder="tracking"
                  value={tracking}
                  disabled={busy}
                  onChange={event => setTracking(event.target.value)}
                />
                <Button variant="secondary" size="small" disabled={busy} onClick={save}>
                  Save
                </Button>
              </div>
              {shipment.actualCostUsd !== null && shipment.estCostUsd !== null && (
                <div className={styles.hint}>
                  Recorded {usd(shipment.actualCostUsd)} vs original estimate {usd(shipment.estCostUsd)} (
                  {shipment.actualCostUsd >= shipment.estCostUsd ? "+" : ""}
                  {usd(shipment.actualCostUsd - shipment.estCostUsd)}), spread over the orders by weight.
                </div>
              )}
            </section>

            <section className={styles.sentSection}>
              <div className={styles.sentSectionTitle}>Comments</div>
              {shipment.note && (
                <div className={styles.comment}>
                  <div className={styles.commentMeta}>
                    Note when sent{shipment.createdBy ? ` · ${shipment.createdBy}` : ""}
                  </div>
                  {shipment.note}
                </div>
              )}
              {comments.map(item => (
                <div key={item.id} className={styles.comment}>
                  <div className={styles.commentMeta}>
                    {when(item.at)}
                    {item.by ? ` · ${item.by}` : ""}
                    <span className={styles.spacer} />
                    <button
                      type="button"
                      className={styles.iconButton}
                      aria-label="Delete this comment"
                      disabled={busy}
                      onClick={() => void run(() => deleteComment(item.id), "Comment deleted")}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                  {item.body}
                </div>
              ))}
              <textarea
                className={styles.textarea}
                aria-label={`Comment on ${name}`}
                placeholder="Write a comment: what happened, what to check…"
                rows={2}
                value={comment}
                disabled={busy}
                onChange={event => setComment(event.target.value)}
                onKeyDown={event => {
                  if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
                    void postComment();
                  }
                }}
              />
              <div className={styles.boxActions}>
                <span className={styles.hint}>Ctrl+Enter to add</span>
                <span className={styles.spacer} />
                <Button size="small" disabled={busy || !comment.trim()} onClick={() => void postComment()}>
                  Add comment
                </Button>
              </div>
            </section>

            <div className={styles.boxActions}>
              <span className={styles.spacer} />
              {confirmUndo ? (
                <>
                  <span className={styles.hint}>The orders go back to the open boxes.</span>
                  <Button
                    variant="error"
                    size="small"
                    disabled={busy}
                    onClick={() => void run(() => deleteShipment(shipment.id), `${name} undone`)}
                  >
                    Undo box
                  </Button>
                  <Button variant="secondary" size="small" onClick={() => setConfirmUndo(false)}>
                    Keep
                  </Button>
                </>
              ) : (
                <Button variant="secondary" size="small" disabled={busy} onClick={() => setConfirmUndo(true)}>
                  Undo…
                </Button>
              )}
            </div>
          </div>
        </div>
      )}
      {reopenTarget && (
        <OrderReopenFulfillmentDialog
          open={Boolean(reopenTarget)}
          orderId={reopenTarget.orderId ?? undefined}
          orderNumber={reopenTarget.number}
          shipmentId={shipment.id}
          onClose={() => setReopenTarget(null)}
          onSubmitCustom={async ({ markInHand, note }) => {
            let apiError: Error | null = null;
            const ok = await run(
              async () => {
                try {
                  return await reopenForUsShipping(reopenTarget.number, {
                    shipmentId: shipment.id,
                    markInHand,
                    note,
                  });
                } catch (err) {
                  apiError = err instanceof Error ? err : new Error(String(err));
                  throw apiError;
                }
              },
              `#${reopenTarget.number} reopened silently for US shipping (no buyer email)`,
            );

            if (!ok) {
              throw apiError ?? new Error(`Could not reopen #${reopenTarget.number}`);
            }
          }}
        />
      )}
    </DropZone>
  );
};

type Filter = "all" | keyof typeof phaseNames;

interface SentBoxesProps {
  shipments: Shipment[];
  /** Hints on every box (default), or only behind a chip per box. */
  hints?: boolean;
  /** The open lanes: their ready orders can still go into a sent box. */
  routes?: RouteBox[];
  busy: boolean;
  run: Run;
}

export const SentBoxes = ({ shipments, routes = [], hints = true, busy, run }: SentBoxesProps): JSX.Element => {
  const history = useHistory();
  const location = useLocation();
  const params = new URLSearchParams(location.search);
  const phase = params.get("phase");
  const filter: Filter = phase && Object.prototype.hasOwnProperty.call(phaseNames, phase) ? phase as Filter : "all";
  const setFilter = (value: Filter): void => {
    if (value !== filter) {
      if (value === "all") {
        params.delete("phase");
      } else {
        params.set("phase", value);
      }

      history.push({ pathname: location.pathname, search: params.toString() });
    }
  };

  if (shipments.length === 0) {
    return (
      <Text size={2} color="default2">
        No boxes sent yet. Pack orders in a box at the bottom and press “Send this box…”.
      </Text>
    );
  }

  const groups: Record<Exclude<Filter, "all">, Shipment[]> = {
    planned: shipments.filter(shipment => boxPhase(shipment) === "planned"),
    moving: shipments.filter(shipment => boxPhase(shipment) === "moving"),
    prep: shipments.filter(shipment => boxPhase(shipment) === "prep"),
    lastMile: shipments.filter(shipment => boxPhase(shipment) === "lastMile"),
    delivered: shipments.filter(shipment => boxPhase(shipment) === "delivered"),
  };
  const shown = filter === "all" ? shipments : groups[filter];
  const filters: Array<[Filter, string, number]> = [
    ["all", "All", shipments.length],
    // Boxes being packed live at the bottom of the page; old planned boxes, if any, still show here.
    ...(groups.planned.length > 0 ? [["planned", "Planned", groups.planned.length] as [Filter, string, number]] : []),
    ["moving", "Before US prep", groups.moving.length],
    ["prep", "At US prep", groups.prep.length],
    ["lastMile", "Final delivery", groups.lastMile.length],
    ["delivered", "Delivered", groups.delivered.length],
  ];

  return (
    <div className={styles.sentList}>
      <div className={styles.filterChips}>
        {filters.map(([value, label, count]) => (
          <button
            key={value}
            type="button"
            className={`${styles.filterChip} ${filter === value ? styles.filterChipOn : ""}`}
            aria-pressed={filter === value}
            onClick={() => setFilter(value)}
          >
            {label} · {count}
          </button>
        ))}
      </div>
      {shown.length === 0 && <Text size={2} color="default2">No boxes at this stage.</Text>}
      {shown.map(shipment => (
        <ShipmentCard
          key={shipment.id}
          shipment={shipment}
          candidates={boxCandidates(shipment, routes)}
          hints={hints}
          busy={busy}
          run={run}
        />
      ))}
    </div>
  );
};
