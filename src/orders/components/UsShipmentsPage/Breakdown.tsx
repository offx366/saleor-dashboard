import { Info } from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { type CostBreakdown, ROUTE_NAMES } from "./api";
import styles from "./UsShipmentsPage.module.css";
import { kg, usd } from "./utils";

const WIDTH_PX = 460;
const GAP = 8;

interface Place {
  left: number;
  top?: number;
  bottom?: number;
}

/** Below the icon, or above it when the icon sits in the lower half of the screen (the dock). */
const placeNear = (rect: DOMRect): Place => {
  const left = Math.min(Math.max(GAP * 2, rect.left - WIDTH_PX / 2), window.innerWidth - WIDTH_PX - GAP * 2);

  return rect.top > window.innerHeight / 2
    ? { left, bottom: window.innerHeight - rect.top + GAP }
    : { left, top: rect.bottom + GAP };
};

const orderCount = (breakdown: CostBreakdown): number =>
  breakdown.orders.reduce((sum, order) => sum + (order.together?.length ?? 1), 0);

/** Every leg of a box, the total and each order's own prep and label. */
export const BreakdownTable = ({ breakdown }: { breakdown: CostBreakdown }): JSX.Element => (
  <>
    <div className={styles.breakdownHead}>
      {ROUTE_NAMES[breakdown.route] ?? breakdown.route} · {kg(breakdown.boxGrams)} · {orderCount(breakdown)} order(s)
      {orderCount(breakdown) > breakdown.orders.length ? ` in ${breakdown.orders.length} parcels` : ""}
    </div>
    {(breakdown.how ?? []).map(text => (
      <div key={text} className={styles.breakdownDetail}>
        How: {text}
      </div>
    ))}
    <table className={styles.breakdownTable}>
      <tbody>
        {breakdown.items.map(item => (
          <tr key={item.label}>
            <td>
              {item.label}
              {item.detail && <div className={styles.breakdownDetail}>{item.detail}</div>}
            </td>
            <td className={styles.breakdownUsd}>{usd(item.usd)}</td>
          </tr>
        ))}
        <tr className={styles.breakdownTotal}>
          <td>Total to the buyers</td>
          <td className={styles.breakdownUsd}>
            {usd(breakdown.totalUsd)}
            {orderCount(breakdown) > 1 && (
              <div className={styles.breakdownDetail}>
                {usd(breakdown.totalUsd / orderCount(breakdown))} per order
              </div>
            )}
          </td>
        </tr>
      </tbody>
    </table>
    <div className={styles.breakdownSub}>Per order</div>
    {breakdown.orders.some(order => order.otherWay) && (
      <div className={styles.breakdownDetail}>
        Per-parcel fees and labels are shown below. Adding a parcel to either route can change the total for the whole box.
      </div>
    )}
    <table className={styles.breakdownTable}>
      <tbody>
        {breakdown.orders.map(order => (
          <tr key={order.number}>
            <td>
              {order.together ? `🔗 ${order.together.map(n => `#${n}`).join(" + ")} (one parcel)` : `#${order.number}`} ·{" "}
              {kg(order.grams)}
              <div className={styles.breakdownDetail}>
                {order.prepUsd > 0 ? `prep ${usd(order.prepUsd)} · ` : ""}
                {order.lastLabel}
              </div>
              {order.otherWay && order.otherUsd !== undefined && (
                <div className={styles.breakdownOther}>
                  {order.otherWay === "straight to the buyer" ? "Straight to the buyer" : "Via the US prep"}:{" "}
                  {order.otherUsd > 0.005 ? `${usd(order.otherUsd)} more for the box`
                    : order.otherUsd < -0.005 ? `${usd(-order.otherUsd)} less for the box` : "same total"}
                </div>
              )}
            </td>
            <td className={styles.breakdownUsd}>{usd(order.prepUsd + order.lastUsd)}</td>
          </tr>
        ))}
      </tbody>
    </table>
    <div className={styles.breakdownDetail}>
      The shared legs ({usd(breakdown.sharedUsd)}) are split between the orders by weight.
    </div>
  </>
);

/** An info icon that shows what a box costs, leg by leg, while hovered (or after a click). */
export const BreakdownInfo = ({ breakdown }: { breakdown: CostBreakdown | null | undefined }): JSX.Element | null => {
  const trigger = useRef<HTMLButtonElement>(null);
  const [hover, setHover] = useState(false);
  const [pinned, setPinned] = useState(false);
  const [place, setPlace] = useState<Place | null>(null);
  const open = (hover || pinned) && Boolean(breakdown);

  useLayoutEffect(
    function placePanel() {
      if (open && trigger.current) {
        setPlace(placeNear(trigger.current.getBoundingClientRect()));
      }
    },
    [open],
  );

  if (!breakdown) {
    return null;
  }

  return (
    <>
      <button
        ref={trigger}
        type="button"
        className={styles.infoButton}
        aria-label="What this postage is made of"
        aria-expanded={open}
        onMouseEnter={() => setHover(true)}
        onMouseLeave={() => setHover(false)}
        onFocus={() => setHover(true)}
        onBlur={() => {
          setHover(false);
          setPinned(false);
        }}
        onClick={() => setPinned(value => !value)}
      >
        <Info size={15} />
      </button>
      {open &&
        place &&
        createPortal(
          <div className={styles.breakdown} style={{ ...place, width: WIDTH_PX }} role="tooltip">
            <BreakdownTable breakdown={breakdown} />
          </div>,
          document.body,
        )}
    </>
  );
};
