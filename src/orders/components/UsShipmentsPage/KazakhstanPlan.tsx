import { orderUrl } from "@dashboard/orders/urls";
import { Button } from "@saleor/macaw-ui-next";
import { ChevronDown, ChevronRight, ExternalLink, Package, Pin, Send } from "lucide-react";
import { type DragEvent, useState } from "react";
import { Link } from "react-router-dom";

import {
  type BoardOrder,
  type BreakdownItem,
  type Dest,
  type KzPlan,
  type KzPlanOrder,
  type KzPlanSide,
  setDest,
} from "./api";
import { readDrop, startOrderDrag } from "./dnd";
import { DropZone } from "./Lane";
import { type Run } from "./types";
import styles from "./UsShipmentsPage.module.css";
import { kg, marginLabel, marginTone, usd, usd0, whereNow } from "./utils";

const TONE_CLASS = {
  success1: styles.pillGood,
  warning1: styles.pillThin,
  critical1: styles.pillBad,
  default2: styles.pillNone,
};

const SIDES: Record<Dest, { title: string; other: string; move: string; empty: string }> = {
  prep: {
    title: "Box to my US prep",
    other: "Straight",
    move: "→ Straight",
    empty:
      "Drop orders here: Alexander packs each one in its own mailer, sends them in one Kazpost parcel to the prep, the prep puts a USPS label on each.",
  },
  direct: {
    title: "Alexander → buyer directly",
    other: "Via my prep",
    move: "→ To my prep",
    empty: "Drop orders here: Alexander sends each one by Kazpost straight to its buyer.",
  },
};

const percent = (margin: number | null | undefined): string =>
  margin === null || margin === undefined ? "—" : `≈ ${Math.round(margin * 100)}%`;

const Items = ({ items }: { items: BreakdownItem[] }): JSX.Element | null =>
  items.length === 0 ? null : (
    <table className={styles.kzItems}>
      <tbody>
        {items.map(item => (
          <tr key={item.label}>
            <td>
              {item.label}
              {item.detail && <div className={styles.breakdownDetail}>{item.detail}</div>}
            </td>
            <td className={styles.breakdownUsd}>{usd(item.usd)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );

interface RowProps {
  row: KzPlanOrder;
  order: BoardOrder | undefined;
  busy: boolean;
  run: Run;
}

const Row = ({ row, order, busy, run }: RowProps): JSX.Element => {
  const other: Dest = row.dest === "prep" ? "direct" : "prep";

  return (
    <div
      className={styles.kzRow}
      draggable={!busy && !row.fixed}
      onDragStart={event => startOrderDrag(event, row.number, "KZ_plan")}
      title={row.fixed ? undefined : "Drag to the other side"}
    >
      <div className={styles.kzRowTop}>
        <span className={styles.number}>#{row.number}</span>
        {order && (
          <Link
            to={orderUrl(order.orderId)}
            target="_blank"
            rel="noreferrer"
            className={styles.open}
            aria-label={`Open order #${row.number}`}
            title="Open the order in a new tab"
          >
            <ExternalLink size={14} />
          </Link>
        )}
        <span className={styles.kzCustomer}>{order?.customer || "—"}</span>
        <span className={styles.spacer} />
        <span className={styles.meta} title="Its postage this way, every fee counted">
          {usd(row.costUsd)}
        </span>
        {order && (
          <span
            className={`${styles.pill} ${TONE_CLASS[marginTone(order.margin)]}`}
            title={order.net !== undefined ? `Net ${usd(order.net)} with this postage` : undefined}
          >
            {marginLabel(order)}
          </span>
        )}
      </div>
      <div className={styles.kzRowBottom}>
        <span className={styles.meta}>
          {kg(row.grams)} · {whereNow(row)}
        </span>
        {row.together && row.together.length > 1 && (
          <span className={styles.badge} title="Merged: one parcel for one buyer">
            🔗{" "}
            {row.together
              .filter(number => number !== row.number)
              .map(number => `#${number}`)
              .join(", ")}
          </span>
        )}
        <span className={styles.spacer} />
        {row.otherUsd !== null && (
          <span
            className={styles.kzOther}
            title="What all Kazakhstan orders cost more if this one went the other way"
          >
            {SIDES[row.dest].other}: {row.otherUsd > 0.005 ? `+${usd(row.otherUsd)}` : "same"}
            {row.otherMargin !== null ? ` · ${percent(row.otherMargin)}` : ""}
          </span>
        )}
        {row.fixed ? (
          <span className={styles.badge}>Kazakhstan packet: always straight</span>
        ) : (
          <>
            {row.chosen ? (
              <button
                type="button"
                className={styles.kzPinned}
                disabled={busy}
                title="You chose this side. Click to let the cheaper way decide again"
                onClick={() =>
                  void run(() => setDest([row.number], null), `#${row.number}: the cheaper way`)
                }
              >
                <Pin size={13} /> your choice ×
              </button>
            ) : (
              <span
                className={styles.kzAuto}
                title="Chosen as the cheaper way; it can change when orders come and go"
              >
                cheaper way
              </span>
            )}
            <Button
              variant="secondary"
              size="small"
              disabled={busy}
              onClick={() =>
                void run(
                  () => setDest([row.number], other),
                  `#${row.number} → ${other === "prep" ? "box to the US prep" : "straight to the buyer"}`,
                )
              }
            >
              {SIDES[row.dest].move}
            </Button>
          </>
        )}
      </div>
    </div>
  );
};

interface ColumnProps {
  side: Dest;
  summary: KzPlanSide;
  rows: KzPlanOrder[];
  orderOf: (number: number) => BoardOrder | undefined;
  busy: boolean;
  run: Run;
  onDrop: (event: DragEvent) => void;
}

const Column = ({ side, summary, rows, orderOf, busy, run, onDrop }: ColumnProps): JSX.Element => {
  const unpriced = summary.orders - summary.priced;

  return (
    <DropZone className={styles.kzColumn} onDrop={onDrop}>
      <div className={styles.laneTitle}>
        {side === "prep" ? <Package size={18} /> : <Send size={18} />}
        {SIDES[side].title}
        <span className={styles.count}>{summary.orders}</span>
      </div>
      {summary.orders > 0 && (
        <div className={styles.chips}>
          <span className={styles.chip}>{kg(summary.grams)}</span>
          <span className={styles.chip}>
            post {usd(summary.costUsd)} · {usd(summary.costUsd / summary.orders)} each
          </span>
          <span
            className={styles.chip}
            title={unpriced > 0 ? `${unpriced} order(s) without purchase costs left out` : ""}
          >
            net {usd0(summary.netUsd)} · {percent(summary.margin)}
            {unpriced > 0 ? ` (${summary.priced} of ${summary.orders})` : ""}
          </span>
        </div>
      )}
      <Items items={summary.items} />
      <div className={styles.cards}>
        {rows.map(row => (
          <Row key={row.number} row={row} order={orderOf(row.number)} busy={busy} run={run} />
        ))}
        {rows.length === 0 && <div className={styles.empty}>{SIDES[side].empty}</div>}
      </div>
    </DropZone>
  );
};

interface KazakhstanPlanProps {
  plan: KzPlan;
  orderOf: (number: number) => BoardOrder | undefined;
  busy: boolean;
  run: Run;
}

/** What Alexander sends where: the box to the owner's US prep and the orders straight to their buyers. */
export const KazakhstanPlan = ({ plan, orderOf, busy, run }: KazakhstanPlanProps): JSX.Element => {
  const [open, setOpen] = useState(true);
  const movable = plan.orders.filter(row => !row.fixed).map(row => row.number);
  const chosen = plan.orders.filter(row => row.chosen !== null).map(row => row.number);
  const net = plan.prep.netUsd + plan.direct.netUsd;
  const priced = plan.prep.priced + plan.direct.priced;
  const revenue = plan.orders.reduce((sum, row) => {
    const order = orderOf(row.number);

    return order?.margin !== null && order?.margin !== undefined ? sum + (order.revenue ?? 0) : sum;
  }, 0);

  const drop =
    (side: Dest) =>
    (event: DragEvent): void => {
      const payload = readDrop(event);

      if (!payload || payload.type !== "order") {
        return;
      }

      const row = plan.orders.find(item => item.number === payload.number);

      if (!row) {
        void run(() => Promise.reject(new Error(`#${payload.number} is not a Kazakhstan order`)));
      } else if (row.fixed) {
        void run(() =>
          Promise.reject(new Error(`#${payload.number} is a Kazakhstan packet: always straight`)),
        );
      } else if (row.dest !== side || row.chosen !== side) {
        void run(
          () => setDest([row.number], side),
          `#${row.number} → ${side === "prep" ? "box to the US prep" : "straight to the buyer"}`,
        );
      }
    };

  return (
    <section className={styles.kzPlan}>
      <div className={styles.kzHead}>
        <button
          type="button"
          className={styles.linkButton}
          aria-expanded={open}
          onClick={() => setOpen(value => !value)}
        >
          {open ? <ChevronDown size={18} /> : <ChevronRight size={18} />}
        </button>
        <div className={styles.laneTitle}>
          Kazakhstan · what Alexander sends where
          <span className={styles.count}>{plan.orders.length}</span>
        </div>
        <div className={styles.chips}>
          <span className={styles.chip}>post {usd(plan.totalUsd)}</span>
          <span className={styles.chip}>
            net {usd0(net)} · {percent(revenue ? net / revenue : null)}
            {priced < plan.orders.length ? ` (${priced} of ${plan.orders.length} priced)` : ""}
          </span>
        </div>
        <span className={styles.spacer} />
        <div className={styles.boxActions}>
          <Button
            variant="secondary"
            size="small"
            disabled={busy || chosen.length === 0}
            title="Forget the sides picked by hand: each order goes the cheaper way"
            onClick={() =>
              void run(() => setDest(chosen, null), "Kazakhstan: the cheaper way for every order")
            }
          >
            Cheaper way for all
          </Button>
          <Button
            variant="secondary"
            size="small"
            disabled={busy || movable.length === 0}
            onClick={() =>
              void run(() => setDest(movable, "prep"), "Kazakhstan: every order to the US prep")
            }
          >
            All to my prep
          </Button>
          <Button
            variant="secondary"
            size="small"
            disabled={busy || movable.length === 0}
            onClick={() =>
              void run(() => setDest(movable, "direct"), "Kazakhstan: every order straight")
            }
          >
            All straight
          </Button>
        </div>
      </div>
      {open && (
        <>
          <div className={styles.hint}>
            Every open Kazakhstan order, bought or not yet, priced as the box Alexander will send.
            Move an order with its button or drag it; the postage and margins of every order follow
            at once. “Cheaper way” orders can switch sides when orders come and go; your choices
            stay.
          </div>
          {plan.first.length > 0 && (
            <div className={styles.kzFirst}>
              <b>To Alexander:</b>{" "}
              {plan.first
                .map(
                  item => `${item.label} ${usd(item.usd)}${item.detail ? ` (${item.detail})` : ""}`,
                )
                .join(" · ")}
            </div>
          )}
          {plan.how.length > 0 && (
            <ul className={styles.kzHow}>
              {plan.how.map(text => (
                <li key={text}>{text}</li>
              ))}
            </ul>
          )}
          <div className={styles.kzColumns}>
            {(["prep", "direct"] as Dest[]).map(side => (
              <Column
                key={side}
                side={side}
                summary={plan[side]}
                rows={plan.orders.filter(row => row.dest === side)}
                orderOf={orderOf}
                busy={busy}
                run={run}
                onDrop={drop(side)}
              />
            ))}
          </div>
        </>
      )}
    </section>
  );
};
