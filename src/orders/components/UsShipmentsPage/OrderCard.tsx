import { orderUrl, orderZonosDraftPath } from "@dashboard/orders/urls";
import { Button } from "@saleor/macaw-ui-next";
import { Check, ChevronDown, ChevronRight, ExternalLink, Package, X } from "lucide-react";
import { type ReactNode, useState } from "react";
import { Link } from "react-router-dom";

import { StatusSelect } from "../Procurement/Lines";
import {
  type BoardLine,
  type BoardOrder,
  type Dest,
  DEST_NAMES,
  type BoxQuoteLine,
  HOLD,
  type LineChange,
  ROUTE_IDS,
  ROUTE_NAMES,
  type RouteChoice,
  type RouteId,
  setDest,
  type Shipment,
  updateOrder,
} from "./api";
import { type DraftBox } from "./boxes";
import { DestinationComparison, destinationLabels } from "./DestinationComparison";
import { isControlClick, startLineDrag, startOrderDrag } from "./dnd";
import { PreviewImage } from "./preview";
import { SkippedRow, SkipThumb, toggleSkip } from "./SkipThumb";
import { type Run } from "./types";
import styles from "./UsShipmentsPage.module.css";
import {
  dayText,
  kg,
  lineArrivalText,
  lineChanges,
  lineTags,
  marginLabel,
  marginTone,
  MARKETPLACE_SHORT,
  rangeText,
  sameRouteGroup,
  shortName,
  usd,
} from "./utils";

const AUTO = "AUTO";
const THUMBS = 6;

const TONE_CLASS = {
  success1: styles.pillGood,
  warning1: styles.pillThin,
  critical1: styles.pillBad,
  default2: styles.pillNone,
};

interface ItemRowProps {
  order: BoardOrder;
  line: BoardLine;
  busy: boolean;
  run: Run;
  /** The only item still to send: it cannot be left out (hold the order instead). */
  last?: boolean;
}

export const ItemRow = ({ order, line, busy, run, last = false }: ItemRowProps): JSX.Element => {
  const change = (patch: Partial<Omit<LineChange, "sku">>): void => {
    void run(() =>
      updateOrder({ orderNumber: order.number, lines: lineChanges(order, line.sku, patch) }),
    );
  };
  const sent = line.shipment !== null;

  return (
    <div
      className={`${styles.item} ${line.status === "waiting" ? styles.itemWaiting : ""}`}
      draggable={!sent && !busy}
      onDragStart={event => startLineDrag(event, order.number, line.sku)}
      title={sent ? undefined : "Drag this item onto another route to split the order"}
    >
      <PreviewImage className={styles.itemImage} src={line.image} alt={line.name} />
      <div className={styles.itemText}>
        <span className={styles.itemName}>
          {line.name} <b>× {line.qty}</b>
        </span>
        <span className={styles.meta}>
          {lineTags(line).join(" · ")} · {line.grams} g
          {line.route ? ` · own route: ${ROUTE_NAMES[line.route]}` : ""}
          {sent ? ` · sent in box #${line.shipment}` : ""}
        </span>
        {!sent && line.status === "waiting" && line.arrival && (
          <span
            className={
              line.arrival.state === "delayed" || line.arrival.missed
                ? styles.kzArrivalLate
                : styles.kzArrival
            }
            title={`On the ${MARKETPLACE_SHORT[line.arrival.source] ?? line.arrival.source} delivery list as «${
              line.arrival.title
            }»${line.arrival.text ? ` · ${line.arrival.text}` : ""}${
              line.arrival.lastEvent ? ` · ${line.arrival.lastEvent}` : ""
            }`}
          >
            {lineArrivalText(line.arrival)}
          </span>
        )}
        {!sent && (
          <div className={styles.itemControls}>
            <StatusSelect
              line={
                line.procurement ?? {
                  status: line.status === "ready" ? "in_hand" : "ordered",
                  auto: line.status === "ready" ? "in_hand" : "ordered",
                  manual: false,
                  assumed: false,
                }
              }
              disabled={busy}
              label={`Buying status of ${line.name}`}
              onChange={status =>
                change({ procurement: status, eta: status === "in_hand" ? null : line.eta })
              }
            />
            {line.status === "waiting" && (
              <input
                type="date"
                className={styles.select}
                aria-label="Expected"
                value={line.eta ?? ""}
                disabled={busy}
                onChange={event => change({ eta: event.target.value || null })}
              />
            )}
            <select
              className={styles.select}
              aria-label="Route of this item"
              value={line.route ?? AUTO}
              disabled={busy}
              onChange={event =>
                change({
                  route: event.target.value === AUTO ? null : (event.target.value as RouteId),
                })
              }
            >
              <option value={AUTO}>Goes with the order</option>
              {ROUTE_IDS.map(route => (
                <option key={route} value={route}>
                  {ROUTE_NAMES[route]}
                </option>
              ))}
            </select>
            {!last && (
              <button
                type="button"
                className={styles.linkButton}
                disabled={busy}
                title="Weight and postage without it, no purchase cost; the order total stays"
                onClick={() => void toggleSkip(run, order, line)}
              >
                <X size={14} /> Do not send
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

interface OrderCardProps {
  order: BoardOrder;
  lane: string | null;
  busy: boolean;
  run: Run;
  selectable?: boolean;
  box?: DraftBox;
  packedLine?: BoxQuoteLine;
  boxes?: DraftBox[];
  /** Boxes on this route already sent and not delivered: the order can still go in. */
  sentBoxes?: Shipment[];
  onToggle?: () => void;
  /** "" takes the order out of its box, "new" starts a new box for its route. */
  onPickBox?: (boxId: string) => void;
  footer?: ReactNode;
}

export const OrderCard = ({
  order,
  lane,
  busy,
  run,
  selectable = false,
  box,
  packedLine,
  boxes = [],
  sentBoxes = [],
  onToggle,
  onPickBox,
  footer,
}: OrderCardProps): JSX.Element => {
  const selected = Boolean(box);
  const routeBoxes = boxes.filter(
    item => lane !== null && sameRouteGroup(item.route, lane as RouteId),
  );
  const [open, setOpen] = useState(order.status === "hand");
  const unit = order.unit;
  const [basis, setBasis] = useState("projected");
  const quote = box ? packedLine?.destinationQuote : basis === "ready" ? unit?.readyQuote : unit?.projectedQuote;
  const price = quote?.[quote.selected];
  const margin = box ? packedLine?.marginInBox : price ? price.margin : order.margin;
  const marginText = box || price
    ? margin == null ? "Margin pending" : `${(margin * 100).toFixed(1)}%`
    : marginLabel(order);
  const lines = unit ? order.lines.filter(line => unit.skus.includes(line.sku)) : order.lines;
  // Left-out items show on the order's card (on a split order's parts they would repeat).
  const skipped = order.units.length > 1 && unit ? [] : (order.skipped ?? []);
  const toSend = order.lines.filter(line => line.shipment === null);
  const waiting = lines.filter(line => line.status === "waiting" && line.shipment === null);
  const autoName =
    order.auto && order.route && order.route in ROUTE_NAMES
      ? ` · ${ROUTE_NAMES[order.route as RouteId]}`
      : "";
  const route = box?.route ?? unit?.route ?? lane ?? order.route;
  const activeRoute = Boolean(route && ROUTE_IDS.includes(route as RouteId) && order.status !== "held");
  const fixed = route === "KZ_single";
  const choosesDest = activeRoute && !fixed;
  const destination = fixed ? "direct" : quote?.selected ?? order.dest;
  const mode = fixed ? "Fixed" : (quote?.automatic ?? !order.dest) ? "Auto" : "Manual";

  return (
    <div
      className={[
        styles.card,
        selected ? styles.cardSelected : "",
        unit?.status === "waiting" ? styles.cardWaiting : "",
        selectable ? styles.cardSelectable : "",
      ].join(" ")}
      draggable={!busy}
      onDragStart={event => startOrderDrag(event, order.number, lane)}
      onClick={event => {
        if (selectable && onToggle && !isControlClick(event.target)) {
          onToggle();
        }
      }}
    >
      <div className={styles.cardTop}>
        {selectable && (
          <span className={`${styles.tick} ${selected ? styles.tickOn : ""}`} aria-hidden>
            {selected && <Check size={14} strokeWidth={3} />}
          </span>
        )}
        <span className={styles.number}>#{order.number}</span>
        {order.store === "books" && <span className={styles.badge}>books</span>}
        {box && <span className={styles.boxBadge}>{box.name}</span>}
        {order.units.length > 1 && <span className={styles.badge}>split</span>}
        {order.reopened && (
          <span
            className={styles.reopenPill}
            title="Silently reopened: buyer emails muted and old tracking preserved until dispatched from UK/hub to US"
          >
            {order.trackingHold ? "Reopened · old track held" : "Reopened"}
          </span>
        )}
        <Link
          to={orderUrl(order.orderId)}
          target="_blank"
          rel="noreferrer"
          className={styles.open}
          aria-label={`Open order #${order.number}`}
          title="Open the order in a new tab"
        >
          <ExternalLink size={14} />
        </Link>
        {activeRoute && (
          <span className={styles.dispatchBadge} aria-label="Selected delivery mode">
            {destination ? (
              <>Selected · {destinationLabels[destination]} <small>{mode}</small></>
            ) : (
              <>Auto · awaiting estimate</>
            )}
          </span>
        )}
        <span className={styles.spacer} />
        {activeRoute && route !== "UK_box" && (
          <Link to={orderZonosDraftPath(order.number)} target="_blank" rel="noreferrer" className={styles.open}>
            Zonos
          </Link>
        )}
        <span className={`${styles.pill} ${TONE_CLASS[marginTone(margin)]}`}
          title={box ? `Margin in ${box.name}` : undefined}>
          {marginText}
        </span>
      </div>
      <div className={styles.customer}>
        {order.customer || "—"}
        {order.together && order.together.length > 1 && (
          <span
            className={styles.badge}
            title="Merged: travels in one parcel with these orders (one packing, one prep fee, one label)"
          >
            {" "}
            🔗{" "}
            {order.together
              .filter(number => number !== order.number)
              .map(number => `#${number}`)
              .join(", ")}
          </span>
        )}
      </div>
      <div className={styles.meta}>
        {kg(unit?.parcel_grams ?? order.parcelGrams)}
        {box && packedLine && (
          <> · delivery {usd(packedLine.postInBox)} · {packedLine.netInBox != null ? `est. profit ${usd(packedLine.netInBox)}` : "Profit pending"}</>
        )}
        {!box && unit && !unit.projectedQuote && ` · post ${usd(unit.cost)}`}
        {!box && !unit && order.postage !== null && ` · post ${usd(order.postage)}`}
      </div>
      {(box || unit?.projectedQuote) && (
        <div className={styles.destinationPanel}>
          {box ? <strong>Estimate · {box.name}</strong> : (
            <label>
              Estimate{" "}
              <select className={styles.select} value={basis} onChange={event => setBasis(event.target.value)}>
                <option value="projected">With all planned orders</option>
                <option value="ready">With ready orders only</option>
              </select>
            </label>
          )}
          {quote
            ? <DestinationComparison quote={quote} showDecision={false} />
            : box && !packedLine && <small>Box estimate pending</small>}
        </div>
      )}
      {lines.length + skipped.length > 0 && (
        <div className={styles.thumbs}>
          {[...lines, ...skipped].slice(0, THUMBS).map(line => (
            <SkipThumb
              key={line.sku}
              className={styles.thumb}
              order={order}
              line={line}
              busy={busy}
              run={run}
              last={toSend.length <= 1}
            />
          ))}
          {lines.length + skipped.length > THUMBS && (
            <span className={styles.more}>+{lines.length + skipped.length - THUMBS}</span>
          )}
        </div>
      )}
      {waiting.length > 0 && (
        <div className={styles.warn}>
          Not in hand yet:{" "}
          {waiting
            .map(line => {
              const arrival = line.arrival;
              const when = arrival
                ? arrival.gone
                  ? "collected?"
                  : arrival.state === "ready_for_pickup"
                    ? "at the pickup point"
                    : rangeText(arrival.from, arrival.to) || "no date yet"
                : line.eta
                  ? dayText(line.eta)
                  : null;

              return `${shortName(line)}${when ? ` (${when})` : ""}`;
            })
            .join(", ")}
        </div>
      )}
      {order.notes.map(note => (
        <div key={note} className={styles.warn}>
          {note}
        </div>
      ))}
      {!order.auto && order.warning && (
        <div className={styles.warn}>Against the rule: {order.warning}</div>
      )}
      {order.marketplace && (
        <div className={styles.suggest}>
          <div className={styles.meta}>
            💡 Not bought yet: buying it on Ozon/WB for Alexander saves{" "}
            {usd(order.marketplace.saving)} on the Kazakhstan boxes
          </div>
          <Button
            variant="secondary"
            size="small"
            disabled={busy}
            onClick={() =>
              void run(
                () => updateOrder({ orderNumber: order.number, route: "KZ_mp" }),
                `#${order.number} → ${ROUTE_NAMES.KZ_mp}`,
              )
            }
          >
            Buy on Ozon/WB
          </Button>
        </div>
      )}
      <div className={styles.cardFoot}>
        <button
          type="button"
          className={styles.linkButton}
          aria-expanded={open}
          onClick={() => setOpen(value => !value)}
        >
          {open ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
          {open ? "Hide items" : `Items (${order.lines.length})`}
        </button>
        <select
          className={`${styles.select} ${styles.routeSelect}`}
          aria-label={`Route of order #${order.number}`}
          value={order.override ?? AUTO}
          disabled={busy}
          onChange={event =>
            void run(() =>
              updateOrder({
                orderNumber: order.number,
                route: event.target.value === AUTO ? null : (event.target.value as RouteChoice),
              }),
            )
          }
        >
          <option value={AUTO}>Auto{autoName}</option>
          {ROUTE_IDS.map(route => (
            <option key={route} value={route}>
              {ROUTE_NAMES[route]}
            </option>
          ))}
          <option value={HOLD}>Not shipping now</option>
        </select>
        {choosesDest && (
          <select
            className={`${styles.select} ${styles.routeSelect}`}
            aria-label={`Where the intermediary sends order #${order.number}`}
            title="Where the intermediary sends it: with the box to the US prep, or straight to the buyer"
            value={order.dest ?? AUTO}
            disabled={busy}
            onChange={event => {
              const dest = event.target.value === AUTO ? null : event.target.value as Dest;

              void run(() => setDest(order.together?.length ? order.together : [order.number], dest));
            }}
          >
            <option value={AUTO}>{quote && !order.dest ? `Auto · ${DEST_NAMES[quote.selected]}` : "Auto · optimize box cost"}</option>
            {(Object.keys(DEST_NAMES) as Dest[]).map(dest => (
              <option key={dest} value={dest}>
                {DEST_NAMES[dest]}
              </option>
            ))}
          </select>
        )}
      </div>
      {selectable && onPickBox && (
        <div className={styles.boxPick}>
          <Package size={16} />
          <select
            className={`${styles.select} ${styles.boxSelect}`}
            aria-label={`Box for order #${order.number}`}
            value={box?.id ?? ""}
            disabled={busy}
            onChange={event => onPickBox(event.target.value)}
          >
            <option value="">Not in a box</option>
            {routeBoxes.map(item => (
              <option key={item.id} value={item.id}>
                {item.name} ({item.orders.length})
              </option>
            ))}
            <option value="new">+ New box</option>
            {sentBoxes.map(item => (
              <option key={`sent-${item.id}`} value={`sent:${item.id}`}>
                Box #{item.id} · {item.status === "planned" ? "planned" : "already sent"} (
                {item.orders.length}) — add to it
              </option>
            ))}
          </select>
        </div>
      )}
      {footer}
      {open && (
        <div className={styles.items}>
          {order.lines.map(line => (
            <ItemRow
              key={line.sku}
              order={order}
              line={line}
              busy={busy}
              run={run}
              last={toSend.length <= 1}
            />
          ))}
          {skipped.map(line => (
            <SkippedRow key={line.sku} order={order} line={line} busy={busy} run={run} />
          ))}
        </div>
      )}
    </div>
  );
};
