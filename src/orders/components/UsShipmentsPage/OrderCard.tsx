import { orderUrl } from "@dashboard/orders/urls";
import { Text } from "@saleor/macaw-ui-next";
import { Check, ChevronDown, ChevronRight, ExternalLink, GripVertical } from "lucide-react";
import { type ReactNode, useState } from "react";
import { Link } from "react-router-dom";

import {
  type BoardLine,
  type BoardOrder,
  HOLD,
  type LineChange,
  ROUTE_IDS,
  ROUTE_NAMES,
  type RouteChoice,
  type RouteId,
  updateOrder,
} from "./api";
import { isControlClick, startLineDrag, startOrderDrag } from "./dnd";
import { type Run } from "./types";
import styles from "./UsShipmentsPage.module.css";
import { kg, lineChanges, lineTags, marginLabel, marginTone, shortName, usd } from "./utils";

const AUTO = "AUTO";
const THUMBS = 5;

interface ItemRowProps {
  order: BoardOrder;
  line: BoardLine;
  busy: boolean;
  run: Run;
}

const ItemRow = ({ order, line, busy, run }: ItemRowProps): JSX.Element => {
  const change = (patch: Partial<Omit<LineChange, "sku">>): void => {
    void run(() => updateOrder({ orderNumber: order.number, lines: lineChanges(order, line.sku, patch) }));
  };
  const sent = line.shipment !== null;

  return (
    <div
      className={`${styles.item} ${line.status === "waiting" ? styles.itemWaiting : ""}`}
      draggable={!sent && !busy}
      onDragStart={event => startLineDrag(event, order.number, line.sku)}
      title={sent ? undefined : "Drag this item onto another route to split the order"}
    >
      {line.image ? (
        <img className={styles.itemImage} src={line.image} alt="" loading="lazy" />
      ) : (
        <span className={styles.itemImage} />
      )}
      <div className={styles.itemText}>
        <Text size={2}>
          {line.name} <b>× {line.qty}</b>
        </Text>
        <Text size={1} color="default2">
          {lineTags(line).join(" · ")} · {line.grams} g
          {line.route ? ` · own route: ${ROUTE_NAMES[line.route]}` : ""}
          {sent ? ` · sent in box #${line.shipment}` : ""}
        </Text>
      </div>
      {!sent && (
        <div className={styles.itemControls}>
          <select
            className={styles.select}
            aria-label="Goods"
            value={line.status}
            disabled={busy}
            onChange={event =>
              change({
                status: event.target.value as "ready" | "waiting",
                eta: event.target.value === "ready" ? null : line.eta,
              })
            }
          >
            <option value="ready">In hand</option>
            <option value="waiting">Not arrived yet</option>
          </select>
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
              change({ route: event.target.value === AUTO ? null : (event.target.value as RouteId) })
            }
          >
            <option value={AUTO}>With the order</option>
            {ROUTE_IDS.map(route => (
              <option key={route} value={route}>
                {ROUTE_NAMES[route]}
              </option>
            ))}
          </select>
        </div>
      )}
    </div>
  );
};

interface OrderCardProps {
  order: BoardOrder;
  lane: string | null;
  busy: boolean;
  run: Run;
  selected?: boolean;
  selectable?: boolean;
  onToggle?: () => void;
  footer?: ReactNode;
}

export const OrderCard = ({
  order,
  lane,
  busy,
  run,
  selected = false,
  selectable = false,
  onToggle,
  footer,
}: OrderCardProps): JSX.Element => {
  const [open, setOpen] = useState(order.status === "hand");
  const unit = order.unit;
  const lines = unit ? order.lines.filter(line => unit.skus.includes(line.sku)) : order.lines;
  const waiting = lines.filter(line => line.status === "waiting" && line.shipment === null);
  const autoName =
    order.auto && order.route && order.route in ROUTE_NAMES ? ` · ${ROUTE_NAMES[order.route as RouteId]}` : "";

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
      <div className={styles.cardHead}>
        <GripVertical size={14} className={styles.grip} aria-hidden />
        {selectable && (
          <span className={`${styles.tick} ${selected ? styles.tickOn : ""}`} aria-hidden>
            {selected && <Check size={12} />}
          </span>
        )}
        <div className={styles.cardTitle}>
          <Text size={3} fontWeight="bold">
            #{order.number}
          </Text>
          {order.store === "books" && <span className={styles.badge}>books</span>}
          {order.units.length > 1 && <span className={styles.badge}>split</span>}
          <Link
            to={orderUrl(order.orderId)}
            target="_blank"
            rel="noreferrer"
            className={styles.open}
            aria-label={`Open order #${order.number}`}
          >
            <ExternalLink size={12} />
          </Link>
        </div>
        <Text size={2} color={marginTone(order.margin)} className={styles.margin}>
          {marginLabel(order)}
        </Text>
      </div>
      <Text size={2} color="default2">
        {order.customer || "—"} · {kg(unit?.parcel_grams ?? order.parcelGrams)}
        {unit ? ` · post ${usd(unit.cost)}` : ""}
      </Text>
      <div className={styles.thumbs}>
        {lines.slice(0, THUMBS).map(line => (
          <span key={line.sku} className={styles.thumb} title={`${line.name} × ${line.qty}`}>
            {line.image ? <img src={line.image} alt="" loading="lazy" /> : null}
            {line.qty > 1 && <span className={styles.qty}>{line.qty}</span>}
          </span>
        ))}
        {lines.length > THUMBS && <span className={styles.more}>+{lines.length - THUMBS}</span>}
      </div>
      {waiting.length > 0 && (
        <Text size={1} color="warning1">
          Not arrived: {waiting.map(line => `${shortName(line)}${line.eta ? ` (${line.eta})` : ""}`).join(", ")}
        </Text>
      )}
      {order.notes.map(note => (
        <Text key={note} size={1} color="warning1">
          {note}
        </Text>
      ))}
      {!order.auto && order.warning && (
        <Text size={1} color="warning1">
          Against the rule: {order.warning}
        </Text>
      )}
      <div className={styles.cardFoot}>
        <button
          type="button"
          className={styles.linkButton}
          aria-expanded={open}
          onClick={() => setOpen(value => !value)}
        >
          {open ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
          {open ? "Hide items" : `Items (${order.lines.length})`}
        </button>
        <select
          className={styles.select}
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
      </div>
      {footer}
      {open && (
        <div className={styles.items}>
          {order.lines.map(line => (
            <ItemRow key={line.sku} order={order} line={line} busy={busy} run={run} />
          ))}
        </div>
      )}
    </div>
  );
};
