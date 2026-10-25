import { Button, Input, Text } from "@saleor/macaw-ui-next";
import { Package } from "lucide-react";
import { type DragEvent, type ReactNode, useState } from "react";

import { type BoxQuote, createShipment, ROUTE_NAMES, type RouteBox } from "./api";
import { isOurDrag } from "./dnd";
import { OrderCard } from "./OrderCard";
import { type Run } from "./types";
import styles from "./UsShipmentsPage.module.css";
import { kg, selectionTotals, usd } from "./utils";

export const UK_BOX_VALUE_CAP = 700;

interface DropZoneProps {
  onDrop: (event: DragEvent) => void;
  className?: string;
  children: ReactNode;
}

/** A place cards and items can be dropped on; highlights while something is dragged over it. */
export const DropZone = ({ onDrop, className = "", children }: DropZoneProps): JSX.Element => {
  const [over, setOver] = useState(false);

  return (
    <div
      className={`${className} ${over ? styles.dropOver : ""}`}
      onDragOver={event => {
        if (isOurDrag(event)) {
          event.preventDefault();
          setOver(true);
        }
      }}
      onDragLeave={() => setOver(false)}
      onDrop={event => {
        event.preventDefault();
        event.stopPropagation(); // the box zone sits inside its lane: handle the drop once
        setOver(false);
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
  const quoteFits = quote && Object.keys(quote.orders).length === totals.orders;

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
      () =>
        createShipment({ route: box.route, orderNumbers: Array.from(selected), tracking, note }),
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
        <Text size={4} fontWeight="bold">
          {ROUTE_NAMES[box.route]}
        </Text>
        <Text size={3} color="default2">
          {box.ready.length} ready · {kg(box.boxGrams)} · goods {usd(box.goodsUsd)} · post ≈{" "}
          {usd(box.estCostUsd)}
          {box.cdekBoxes ? ` · ${box.cdekBoxes} CDEK box(es)` : ""}
        </Text>
        {box.valueWarning && (
          <Text size={2} color="warning1">
            {box.valueWarning}
          </Text>
        )}
      </div>

      <DropZone className={styles.box} onDrop={event => onDrop(event, true)}>
        <div className={styles.boxTitle}>
          <Package size={16} />
          <Text size={3} fontWeight="bold">
            Box being packed
          </Text>
        </div>
        {selected.size === 0 ? (
          <Text size={2} color="default2">
            Click cards below or drop them here.
          </Text>
        ) : (
          <>
            <Text size={3}>
              {totals.orders} order(s) · {kg(quote?.boxGrams ?? totals.grams)} · goods {usd(totals.goodsUsd)}
            </Text>
            <Text size={3} fontWeight="bold">
              Post for this box ≈ {quoteFits ? usd(quote.totalUsd) : "…"}
              {quoteFits && totals.orders ? ` (${usd(quote.totalUsd / totals.orders)} per order)` : ""}
              {quoteFits && quote.cdekBoxes ? ` · ${quote.cdekBoxes} CDEK box(es)` : ""}
            </Text>
            {capped && (
              <div className={styles.cap} title={`UK box goods limit $${UK_BOX_VALUE_CAP}`}>
                <span
                  className={`${styles.capFill} ${totals.goodsUsd > UK_BOX_VALUE_CAP ? styles.capOver : ""}`}
                  style={{ width: `${capShare * 100}%` }}
                />
                <Text size={2} className={styles.capText}>
                  {usd(totals.goodsUsd)} of ${UK_BOX_VALUE_CAP} UK limit
                </Text>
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
            All ready
          </Button>
          <Button variant="secondary" size="small" disabled={busy || selected.size === 0} onClick={() => onSelect(new Set())}>
            Clear
          </Button>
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
          <Text size={2} color="default2" className={styles.empty}>
            Drop orders or items here to send them this way.
          </Text>
        )}
      </div>
      {box.waiting.length > 0 && (
        <>
          <Text size={2} fontWeight="bold" className={styles.subhead}>
            Waiting for goods ({box.waiting.length})
          </Text>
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
