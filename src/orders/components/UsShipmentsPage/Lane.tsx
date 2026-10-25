import { Button, Input } from "@saleor/macaw-ui-next";
import { Package } from "lucide-react";
import { type DragEvent, type ReactNode, useEffect, useState } from "react";

import { type BoxQuote, createShipment, ROUTE_NAMES, type RouteBox } from "./api";
import { isOurDrag } from "./dnd";
import { OrderCard } from "./OrderCard";
import { type Run } from "./types";
import styles from "./UsShipmentsPage.module.css";
import { kg, selectionTotals, usd, usd0 } from "./utils";

export const UK_BOX_VALUE_CAP = 700;

interface DropZoneProps {
  onDrop: (event: DragEvent) => void;
  className?: string;
  children: ReactNode;
}

/** A place cards and items can be dropped on; highlighted only while something is dragged over it. */
export const DropZone = ({ onDrop, className = "", children }: DropZoneProps): JSX.Element => {
  // Enter/leave fire for every child, so count them; any end of a drag anywhere resets the highlight.
  const [depth, setDepth] = useState(0);

  useEffect(function resetWhenAnyDragEnds() {
    const reset = (): void => setDepth(0);

    window.addEventListener("dragend", reset);
    window.addEventListener("drop", reset);

    return function stopListening(): void {
      window.removeEventListener("dragend", reset);
      window.removeEventListener("drop", reset);
    };
  }, []);

  return (
    <div
      className={`${className} ${depth > 0 ? styles.dropOver : ""}`}
      onDragEnter={event => {
        if (isOurDrag(event)) {
          setDepth(value => value + 1);
        }
      }}
      onDragLeave={() => setDepth(value => Math.max(0, value - 1))}
      onDragOver={event => {
        if (isOurDrag(event)) {
          event.preventDefault();
        }
      }}
      onDrop={event => {
        event.preventDefault();
        event.stopPropagation(); // the box zone sits inside its lane: handle the drop once
        setDepth(0);
        onDrop(event);
      }}
    >
      {children}
    </div>
  );
};

interface LaneProps {
  box: RouteBox;
  busy: boolean;
  run: Run;
  selected: Set<number>;
  quote: BoxQuote | null;
  onSelect: (numbers: Set<number>) => void;
  onDrop: (event: DragEvent, intoBox: boolean) => void;
}

export const Lane = ({ box, busy, run, selected, quote, onSelect, onDrop }: LaneProps): JSX.Element => {
  const [sending, setSending] = useState(false);
  const [tracking, setTracking] = useState("");
  const [note, setNote] = useState("");
  const totals = selectionTotals(box.ready, selected);
  const capped = box.route === "UK_box" && box.ready.some(o => selected.has(o.number) && o.store !== "books");
  const capShare = capped ? Math.min(1, totals.goodsUsd / UK_BOX_VALUE_CAP) : 0;
  const quoteFits = quote !== null && Object.keys(quote.orders).length === totals.orders;

  const toggle = (number: number): void => {
    const next = new Set(selected);

    if (next.has(number)) {
      next.delete(number);
    } else {
      next.add(number);
    }

    onSelect(next);
  };

  const send = async (): Promise<void> => {
    const ok = await run(
      () => createShipment({ route: box.route, orderNumbers: Array.from(selected), tracking, note }),
      `Box sent: ${totals.orders} order(s) via ${ROUTE_NAMES[box.route]}`,
    );

    if (ok) {
      onSelect(new Set());
      setSending(false);
      setTracking("");
      setNote("");
    }
  };

  return (
    <DropZone className={styles.lane} onDrop={event => onDrop(event, false)}>
      <div className={styles.laneHead}>
        <div className={styles.laneTitle}>
          {ROUTE_NAMES[box.route]}
          <span className={styles.count}>{box.ready.length}</span>
        </div>
        <div className={styles.chips}>
          <span className={styles.chip}>{kg(box.boxGrams)}</span>
          <span className={styles.chip}>goods {usd0(box.goodsUsd)}</span>
          <span className={styles.chip}>post ≈ {usd0(box.estCostUsd)}</span>
          {box.cdekBoxes > 0 && <span className={styles.chip}>{box.cdekBoxes} CDEK</span>}
        </div>
        {box.valueWarning && <div className={styles.warn}>{box.valueWarning}</div>}
      </div>

      <DropZone
        className={`${styles.box} ${selected.size > 0 ? styles.boxActive : ""}`}
        onDrop={event => onDrop(event, true)}
      >
        <div className={styles.boxTitle}>
          <Package size={18} />
          Box being packed
          {selected.size > 0 && <span className={styles.count}>{selected.size}</span>}
        </div>
        {selected.size === 0 ? (
          <div className={styles.hint}>Click cards below or drop them here.</div>
        ) : (
          <>
            <div className={styles.stats}>
              <span>Weight</span>
              <b>{kg(quoteFits ? quote.boxGrams : totals.grams)}</b>
              <span>Goods</span>
              <b>{usd(totals.goodsUsd)}</b>
              <span>Postage</span>
              <b>
                {quoteFits ? usd(quote.totalUsd) : "…"}
                {quoteFits && totals.orders > 1 ? ` · ${usd(quote.totalUsd / totals.orders)} each` : ""}
              </b>
              {quoteFits && quote.cdekBoxes > 0 && (
                <>
                  <span>CDEK boxes</span>
                  <b>{quote.cdekBoxes}</b>
                </>
              )}
            </div>
            {capped && (
              <div className={styles.cap} title={`UK box goods limit $${UK_BOX_VALUE_CAP}`}>
                <span
                  className={`${styles.capFill} ${totals.goodsUsd > UK_BOX_VALUE_CAP ? styles.capOver : ""}`}
                  style={{ width: `${capShare * 100}%` }}
                />
                <span className={styles.capText}>
                  {usd0(totals.goodsUsd)} of ${UK_BOX_VALUE_CAP} UK limit
                </span>
              </div>
            )}
          </>
        )}
        <div className={styles.boxActions}>
          <Button
            variant="secondary"
            size="small"
            disabled={busy || box.ready.length === 0}
            onClick={() => onSelect(new Set(box.ready.map(order => order.number)))}
          >
            Select all
          </Button>
          <Button
            variant="secondary"
            size="small"
            disabled={busy || selected.size === 0}
            onClick={() => onSelect(new Set())}
          >
            Clear
          </Button>
          <span className={styles.spacer} />
          <Button size="small" disabled={busy || selected.size === 0} onClick={() => setSending(value => !value)}>
            Send box…
          </Button>
        </div>
        {sending && selected.size > 0 && (
          <div className={styles.sendForm}>
            <Input
              name={`tracking-${box.route}`}
              label="Tracking of the box (optional)"
              value={tracking}
              maxLength={100}
              onChange={event => setTracking(event.target.value)}
            />
            <Input
              name={`note-${box.route}`}
              label="Note (optional)"
              value={note}
              maxLength={500}
              onChange={event => setNote(event.target.value)}
            />
            <Button disabled={busy} onClick={() => void send()}>
              Mark {totals.orders} order(s) as sent in one box
            </Button>
          </div>
        )}
      </DropZone>

      <div className={styles.cards}>
        {box.ready.map(order => (
          <OrderCard
            key={`${order.number}-${box.route}`}
            order={order}
            lane={box.route}
            busy={busy}
            run={run}
            selectable
            selected={selected.has(order.number)}
            onToggle={() => toggle(order.number)}
          />
        ))}
        {box.ready.length === 0 && box.waiting.length === 0 && (
          <div className={styles.empty}>Drop orders or items here to send them this way.</div>
        )}
      </div>
      {box.waiting.length > 0 && (
        <>
          <div className={styles.subhead}>Waiting for goods ({box.waiting.length})</div>
          <div className={styles.cards}>
            {box.waiting.map(order => (
              <OrderCard key={`${order.number}-${box.route}-w`} order={order} lane={box.route} busy={busy} run={run} />
            ))}
          </div>
        </>
      )}
    </DropZone>
  );
};
