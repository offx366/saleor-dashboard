import { orderUrl } from "@dashboard/orders/urls";
import { Button } from "@saleor/macaw-ui-next";
import { Check, ExternalLink, ShoppingCart, X } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";

import {
  allocItem,
  LINE_STATUS_NAMES,
  LINE_STATUSES,
  type LineStatus,
  markLine,
  type ProcBoard,
  type ProcLine,
  type ProcOrder,
  type ProcSummary,
  SOURCE_NAMES,
  type View,
} from "./api";
import styles from "./Procurement.module.css";

/** Runs a change and puts the returned board or order on screen; resolves true when it worked. */
export type Act = (action: () => Promise<ProcBoard | ProcOrder>, done?: string) => Promise<boolean>;

const AUTO = "auto";

export const toneClass = (status: LineStatus | null | undefined): string =>
  status ? styles[`tone_${status}`] ?? "" : "";

export const SummaryPill = ({ summary }: { summary: ProcSummary }): JSX.Element | null =>
  summary.status ? (
    <span className={`${styles.pill} ${toneClass(summary.status)}`} title={summary.assumed ? "Taken as in hand" : ""}>
      {summary.label}
      {summary.manual ? " · manual" : ""}
    </span>
  ) : null;

interface StatusSelectProps {
  line: Pick<ProcLine, "status" | "auto" | "manual" | "assumed">;
  disabled: boolean;
  label: string;
  onChange: (status: LineStatus | null) => void;
}

/** Automatic (what the purchases say) or the owner's own status. */
export const StatusSelect = ({ line, disabled, label, onChange }: StatusSelectProps): JSX.Element => (
  <select
    className={`${styles.select} ${styles.statusSelect} ${toneClass(line.status)}`}
    aria-label={label}
    value={line.manual ? line.status : AUTO}
    disabled={disabled}
    onChange={event => onChange(event.target.value === AUTO ? null : (event.target.value as LineStatus))}
  >
    <option value={AUTO}>
      Auto · {LINE_STATUS_NAMES[line.auto]}
      {line.assumed ? " (assumed)" : ""}
    </option>
    {LINE_STATUSES.map(status => (
      <option key={status} value={status}>
        {LINE_STATUS_NAMES[status]}
      </option>
    ))}
  </select>
);

const NoteInput = ({ line, busy, onSave }: { line: ProcLine; busy: boolean; onSave: (note: string) => void }) => {
  const [note, setNote] = useState(line.note ?? "");

  useEffect(
    function followSavedNote() {
      setNote(line.note ?? "");
    },
    [line.note],
  );

  return (
    <input
      className={styles.input}
      placeholder="note"
      aria-label={`Note for ${line.name}`}
      value={note}
      disabled={busy}
      onChange={event => setNote(event.target.value)}
      onBlur={() => note !== (line.note ?? "") && onSave(note)}
      onKeyDown={event => event.key === "Enter" && (event.target as HTMLInputElement).blur()}
    />
  );
};

interface LineRowProps {
  line: ProcLine;
  where: View;
  busy: boolean;
  act: Act;
}

export const LineRow = ({ line, where, busy, act }: LineRowProps): JSX.Element => {
  const mark = (status: LineStatus | null, extra: { eta?: string | null; note?: string | null } = {}): void =>
    void act(
      () =>
        markLine(where, {
          orderNumber: line.orderNumber,
          sku: line.sku,
          status,
          eta: extra.eta !== undefined ? extra.eta : line.eta,
          note: extra.note !== undefined ? extra.note : line.note,
        }),
      `#${line.orderNumber}: ${line.name.slice(0, 40)} → ${status ? LINE_STATUS_NAMES[status] : "automatic"}`,
    );

  return (
    <div className={styles.line}>
      {line.image ? <img className={styles.image} src={line.image} alt="" /> : <span className={styles.image} />}
      <div className={styles.lineMain}>
        <span className={styles.lineName}>
          {line.name} <b>× {line.qty}</b>
        </span>
        <div className={styles.row}>
          {line.source && (
            <span className={styles.hint}>
              {SOURCE_NAMES[line.source] ?? line.source}
              {line.sourceSku ? ` ${line.sourceSku}` : ""}
            </span>
          )}
          {line.buyUrl && (
            <a className={styles.linkButton} href={line.buyUrl} target="_blank" rel="noreferrer">
              <ShoppingCart size={14} /> open in shop
            </a>
          )}
          {line.covered > 0 && line.covered < line.qty && (
            <span className={styles.warn}>
              {line.covered} of {line.qty} bought
            </span>
          )}
        </div>
        {line.purchases.length > 0 && (
          <div className={styles.chips}>
            {line.purchases.map(purchase => (
              <span
                key={`${purchase.itemId}`}
                className={`${styles.chip} ${purchase.confirmed ? "" : styles.chipPending}`}
                title={purchase.name}
              >
                {SOURCE_NAMES[purchase.source] ?? purchase.source}
                {purchase.supplierOrder ? ` ${purchase.supplierOrder}` : ""} · {purchase.qty} pcs
                {purchase.stage ? ` · ${LINE_STATUS_NAMES[purchase.stage]}` : " · cancelled"}
                {purchase.price !== null ? ` · ${purchase.price} ${purchase.currency}` : ""}
                {!purchase.confirmed && (
                  <>
                    {" "}
                    <span className={styles.hint}>
                      {purchase.matchedBy === "luna" ? "Luna" : "suggested"}
                      {purchase.confidence !== null ? ` ${Math.round(purchase.confidence * 100)}%` : ""}
                    </span>
                    <button
                      type="button"
                      className={styles.iconButton}
                      aria-label="Confirm this match"
                      disabled={busy}
                      onClick={() =>
                        void act(
                          () =>
                            allocItem(where, {
                              itemId: purchase.itemId,
                              orderNumber: line.orderNumber,
                              sku: line.sku,
                              action: "confirm",
                            }),
                          "Match confirmed",
                        )
                      }
                    >
                      <Check size={14} />
                    </button>
                  </>
                )}
                <button
                  type="button"
                  className={styles.iconButton}
                  aria-label="Take this purchase off the line"
                  disabled={busy}
                  onClick={() =>
                    void act(
                      () =>
                        allocItem(where, {
                          itemId: purchase.itemId,
                          orderNumber: line.orderNumber,
                          sku: line.sku,
                          action: "remove",
                        }),
                      "Purchase taken off the line",
                    )
                  }
                >
                  <X size={14} />
                </button>
              </span>
            ))}
          </div>
        )}
        <NoteInput line={line} busy={busy} onSave={note => mark(line.manual ? line.status : null, { note })} />
      </div>
      <div className={styles.lineSide}>
        <StatusSelect
          line={line}
          disabled={busy}
          label={`Status of ${line.name}`}
          onChange={status => mark(status, status === "in_hand" ? { eta: null } : {})}
        />
        {line.manual && <span className={styles.manual}>set by hand{line.markedBy ? ` · ${line.markedBy}` : ""}</span>}
        {(line.status === "ordered" || line.status === "at_pickup") && (
          <input
            type="date"
            className={styles.input}
            aria-label={`Expected date of ${line.name}`}
            value={line.eta ?? ""}
            disabled={busy}
            onChange={event => mark(line.status, { eta: event.target.value || null })}
          />
        )}
      </div>
    </div>
  );
};

interface OrderBlockProps {
  order: ProcOrder;
  where: View;
  busy: boolean;
  act: Act;
  orderId?: string | null;
  showHead?: boolean;
}

/** An order's lines with the buttons that set all of them at once. */
export const OrderBlock = ({ order, where, busy, act, orderId, showHead = true }: OrderBlockProps): JSX.Element => {
  const all = (status: LineStatus | null): void =>
    void act(
      () => markLine(where, { orderNumber: order.number, status }),
      `#${order.number}: every line → ${status ? LINE_STATUS_NAMES[status] : "automatic"}`,
    );

  return (
    <div className={styles.card}>
      <div className={styles.cardHead}>
        {showHead && (
          <>
            <span className={styles.number}>#{order.number}</span>
            {orderId && (
              <Link to={orderUrl(orderId)} target="_blank" rel="noreferrer" aria-label={`Open order #${order.number}`}>
                <ExternalLink size={14} />
              </Link>
            )}
            {order.created && (
              <span className={styles.hint}>{new Date(order.created).toLocaleDateString("en-GB")}</span>
            )}
          </>
        )}
        <SummaryPill summary={order.summary} />
        <span className={styles.spacer} />
        <span className={styles.hint}>All lines:</span>
        <Button size="small" variant="secondary" disabled={busy} onClick={() => all("ordered")}>
          Ordered
        </Button>
        <Button size="small" variant="secondary" disabled={busy} onClick={() => all("in_hand")}>
          In hand
        </Button>
        <Button size="small" variant="secondary" disabled={busy} onClick={() => all(null)}>
          Auto
        </Button>
      </div>
      <div className={styles.lines}>
        {order.lines.map(line => (
          <LineRow key={line.sku} line={line} where={where} busy={busy} act={act} />
        ))}
      </div>
    </div>
  );
};
