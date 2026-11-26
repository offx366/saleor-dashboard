import { Button } from "@saleor/macaw-ui-next";
import { type DragEvent, type ReactNode, useEffect, useState } from "react";

import { applyRoutes, type BoxQuote, KZ_PICKUP, ROUTE_NAMES, type RouteBox, type Shipment } from "./api";
import { type DraftBox, matchesDraftQuote } from "./boxes";
import { BreakdownInfo } from "./Breakdown";
import { isOurDrag } from "./dnd";
import { OrderCard } from "./OrderCard";
import { type Run } from "./types";
import styles from "./UsShipmentsPage.module.css";
import { kg, usd, usd0 } from "./utils";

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
        event.stopPropagation(); // nested zones: handle the drop once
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
  quotes?: Record<string, BoxQuote | null>;
  busy: boolean;
  run: Run;
  boxes: DraftBox[];
  sentBoxes?: Shipment[];
  boxOf: (number: number) => DraftBox | undefined;
  onToggle: (number: number) => void;
  onPickBox: (number: number, boxId: string) => void;
  onDrop: (event: DragEvent) => void;
}

export const Lane = ({
  box,
  busy,
  run,
  boxes,
  quotes = {},
  sentBoxes = [],
  boxOf,
  onToggle,
  onPickBox,
  onDrop,
}: LaneProps): JSX.Element => {
  const packed = [...box.ready, ...box.waiting].filter(order => boxOf(order.number)).length;
  const everyOnMarketplace = box.marketplaceAll;
  const packedLine = (number: number) => {
    const draft = boxOf(number);
    const estimate = draft ? quotes[draft.id] : null;

    return draft && matchesDraftQuote(draft, estimate) ? estimate.details[number] : undefined;
  };


  return (
    <DropZone className={styles.lane} onDrop={onDrop}>
      <div className={styles.laneHead}>
        <div className={styles.laneTitle}>
          {ROUTE_NAMES[box.route] ?? box.label}
          <span className={styles.count}>{box.ready.length}</span>
          {packed > 0 && <span className={styles.hint}>{packed} in boxes</span>}
        </div>
        <div className={styles.chips}>
          <span className={styles.chip}>{kg(box.boxGrams)}</span>
          <span className={styles.chip}>goods {usd0(box.goodsUsd)}</span>
          <span className={`${styles.chip} ${styles.withInfo}`}>
            post ≈ {usd0(box.estCostUsd)}
            <BreakdownInfo breakdown={box.breakdown} />
          </span>
          {box.cdekBoxes > 0 && <span className={styles.chip}>{box.cdekBoxes} {box.route === "AM_box" ? "CDEK" : "outbound"}</span>}
        </div>
      </div>

      {everyOnMarketplace && (
        <div className={styles.suggest}>
          <div className={styles.meta}>
            💡 Buy {everyOnMarketplace.orders.map(number => `#${number}`).join(", ")} on Ozon/WB for Alexander&apos;s
            pickup point: no CDEK box leaves Minsk, {usd(everyOnMarketplace.saving)} less in all
          </div>
          <Button
            variant="secondary"
            size="small"
            disabled={busy}
            onClick={() =>
              void run(
                () =>
                  applyRoutes(
                    everyOnMarketplace.orders.map(number => ({ orderNumber: number, from: box.route, to: "KZ_mp" })),
                  ),
                `${everyOnMarketplace.orders.length} orders → ${ROUTE_NAMES.KZ_mp}`,
              )
            }
          >
            Buy them on Ozon/WB
          </Button>
        </div>
      )}
      {box.route === "KZ_mp" && <div className={styles.hint}>Order with delivery to {KZ_PICKUP}</div>}

      <div className={styles.cards}>
        {box.ready.map(order => (
          <OrderCard
            key={`${order.number}-${box.route}`}
            order={order}
            lane={box.route}
            busy={busy}
            run={run}
            selectable
            box={boxOf(order.number)}
            packedLine={packedLine(order.number)}
            boxes={boxes}
            sentBoxes={sentBoxes}
            onToggle={() => onToggle(order.number)}
            onPickBox={boxId => onPickBox(order.number, boxId)}
          />
        ))}
        {box.ready.length === 0 && box.waiting.length === 0 && (
          <div className={styles.empty}>Drop orders or items here to send them this way.</div>
        )}
      </div>
      {box.waiting.length > 0 && (
        <>
          <div className={styles.subhead}>
            Waiting for goods ({box.waiting.length})
            <span className={styles.hint}> · plan them into a box now; the box leaves once they are in hand</span>
          </div>
          <div className={styles.cards}>
            {box.waiting.map(order => (
              <OrderCard
                key={`${order.number}-${box.route}-w`}
                order={order}
                lane={box.route}
                busy={busy}
                run={run}
                selectable
                box={boxOf(order.number)}
            packedLine={packedLine(order.number)}
                boxes={boxes}
                sentBoxes={sentBoxes.filter(item => item.status === "planned")}
                onToggle={() => onToggle(order.number)}
                onPickBox={boxId => onPickBox(order.number, boxId)}
              />
            ))}
          </div>
        </>
      )}
    </DropZone>
  );
};
