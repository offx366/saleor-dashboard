import { orderUrl, orderZonosDraftPath } from "@dashboard/orders/urls";
import { Button } from "@saleor/macaw-ui-next";
import {
  AlertTriangle,
  ArrowRight,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  ExternalLink,
  MapPin,
  Package,
  Pin,
  Send,
  ShoppingBag,
  Truck,
} from "lucide-react";
import { type DragEvent, type ReactNode, useState } from "react";
import { Link } from "react-router-dom";

import {
  type Board,
  type BoardOrder,
  type BoxQuote,
  type BreakdownItem,
  type Dest,
  type KzPlan,
  type KzPlanOrder,
  type KzPlanSide,
  setDest,
} from "./api";
import { type DraftBox, matchesDraftQuote } from "./boxes";
import { DestinationComparison, destinationLabels } from "./DestinationComparison";
import { readDrop, startOrderDrag } from "./dnd";
import { KzParcel } from "./KzParcel";
import { DropZone } from "./Lane";
import { ItemRow } from "./OrderCard";
import { SkippedRow, SkipThumb } from "./SkipThumb";
import { type Run } from "./types";
import styles from "./UsShipmentsPage.module.css";
import {
  arrivalText,
  byStage,
  kg,
  KZ_SOURCE,
  KZ_STAGE_FILTERS,
  KZ_STAGES,
  type KzStage,
  kzStage,
  kzStageName,
  marginLabel,
  marginTone,
  shortName,
  usd,
  usd0,
} from "./utils";

const THUMBS = 4;
const OPEN_KEY = "us-shipments-kz-plan-open";

const TONE_CLASS = {
  success1: styles.pillGood,
  warning1: styles.pillThin,
  critical1: styles.pillBad,
  default2: styles.pillNone,
};

const STAGE_CLASS: Record<KzStage, string> = {
  in_hand: styles.kzStageInHand,
  at_pickup: styles.kzStagePickup,
  ordered: styles.kzStageOrdered,
  not_ordered: styles.kzStageToBuy,
  problem: styles.kzStageProblem,
};

const SIDES: Record<
  Dest,
  { title: string; how: string; other: string; move: string; moved: string; empty: string }
> = {
  prep: {
    title: "To my US prep",
    how: "Alexander packs each order in its own mailer and sends them all in one Kazpost parcel; the prep puts a USPS label on each",
    other: "Straight",
    move: "→ Straight",
    moved: "straight to the buyer",
    empty: "Drag cards here: they go via the US prep",
  },
  direct: {
    title: "Alexander → buyer directly",
    how: "Alexander sends each order by Kazpost straight to its buyer, no US prep",
    other: "Via my prep",
    move: "→ To my prep",
    moved: "parcel to the US prep",
    empty: "Drag cards here: Alexander sends each one by Kazpost straight to its buyer",
  },
};

const percent = (margin: number | null | undefined): string =>
  margin === null || margin === undefined ? "—" : `${Math.round(margin * 100)}%`;

const readOpen = (): boolean => {
  try {
    return window.localStorage.getItem(OPEN_KEY) !== "closed";
  } catch {
    return true;
  }
};

const saveOpen = (open: boolean): void => {
  try {
    window.localStorage.setItem(OPEN_KEY, open ? "open" : "closed");
  } catch {
    // Private windows: the panel just opens every time.
  }
};

const Kpi = ({
  label,
  value,
  sub,
  tone,
}: {
  label: string;
  value: string;
  sub: string;
  tone?: string;
}): JSX.Element => (
  <div className={styles.kzKpi}>
    <span className={styles.kzKpiLabel}>{label}</span>
    <span className={`${styles.kzKpiValue} ${tone ?? ""}`}>{value}</span>
    <span className={styles.kzKpiSub}>{sub}</span>
  </div>
);

const FlowNode = ({
  icon,
  title,
  value,
  detail,
  muted = false,
}: {
  icon: ReactNode;
  title: string;
  value?: string;
  detail?: string;
  muted?: boolean;
}): JSX.Element => (
  <div className={`${styles.kzNode} ${muted ? styles.kzNodeMuted : ""}`}>
    <span className={styles.kzNodeIcon}>{icon}</span>
    <div className={styles.kzNodeText}>
      <span className={styles.kzNodeTitle}>{title}</span>
      {value && <span className={styles.kzNodeValue}>{value}</span>}
      {detail && <span className={styles.kzNodeDetail}>{detail}</span>}
    </div>
  </div>
);

/** The way the goods travel: to Alexander, then to the US prep or straight to the buyers. */
const Flow = ({ plan }: { plan: KzPlan }): JSX.Element => {
  const marketplace = plan.orders.filter(row => row.route === "KZ_mp").length;
  const minsk = plan.orders.length - marketplace;
  const atAlexander = plan.orders.filter(row => row.route === "KZ_mp" && row.status === "ready");
  const count = (item: BreakdownItem): number | null =>
    /ozon|wb/i.test(item.label) ? marketplace : /cdek|minsk/i.test(item.label) ? minsk : null;

  return (
    <div className={styles.kzFlow}>
      <div className={styles.kzFlowStack}>
        {plan.first.length === 0 && (
          <FlowNode icon={<Truck size={18} />} title="Goods to Alexander" value="nothing to send" />
        )}
        {plan.first.map(item => {
          const orders = count(item);

          return (
            <FlowNode
              key={item.label}
              icon={/ozon|wb/i.test(item.label) ? <ShoppingBag size={18} /> : <Truck size={18} />}
              title={item.label}
              value={`${usd(item.usd)}${orders !== null ? ` · ${orders} order${orders === 1 ? "" : "s"}` : ""}`}
              detail={item.detail}
            />
          );
        })}
      </div>
      <ArrowRight className={styles.kzFlowArrow} size={22} />
      <FlowNode
        icon={<MapPin size={18} />}
        title="Alexander · Ust-Kamenogorsk"
        value={
          marketplace > 0
            ? `${atAlexander.length} of ${marketplace} Ozon/WB orders collected`
            : "collects and packs"
        }
        detail="packs every order in its own mailer"
      />
      <ArrowRight className={styles.kzFlowArrow} size={22} />
      <div className={styles.kzFlowStack}>
        {(["prep", "direct"] as Dest[]).map(side => (
          <FlowNode
            key={side}
            muted={plan[side].orders === 0}
            icon={side === "prep" ? <Package size={18} /> : <Send size={18} />}
            title={SIDES[side].title}
            value={
              plan[side].orders > 0
                ? `${plan[side].orders} order${plan[side].orders === 1 ? "" : "s"} · ${kg(plan[side].grams)} · ${usd(plan[side].costUsd)}`
                : "no orders"
            }
          />
        ))}
      </div>
    </div>
  );
};

/** What to tell Alexander, with a button that copies it. */
const Instructions = ({ how }: { how: string[] }): JSX.Element => {
  const [copied, setCopied] = useState(false);
  const copy = (): void => {
    navigator.clipboard
      ?.writeText(how.join("\n"))
      .then(() => {
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1500);
      })
      .catch(() => setCopied(false));
  };

  return (
    <div className={styles.kzTell}>
      <div className={styles.kzTellHead}>
        <b>What to tell Alexander</b>
        <span className={styles.spacer} />
        <button type="button" className={styles.linkButton} onClick={copy}>
          {copied ? <Check size={15} /> : <Copy size={15} />} {copied ? "Copied" : "Copy"}
        </button>
      </div>
      <ul className={styles.kzHow}>
        {how.map(text => (
          <li key={text}>{text}</li>
        ))}
      </ul>
    </div>
  );
};

const Legs = ({ items }: { items: BreakdownItem[] }): JSX.Element => (
  <div className={styles.kzLegs}>
    {items.map(item => (
      <div key={item.label} className={styles.kzLeg}>
        <span className={styles.kzLegLabel}>{item.label}</span>
        <span className={styles.kzLegUsd}>{usd(item.usd)}</span>
        {item.detail && <span className={styles.kzLegDetail}>{item.detail}</span>}
      </div>
    ))}
  </div>
);

interface CardProps {
  row: KzPlanOrder;
  order: BoardOrder | undefined;
  /** Alexander's parcels being packed (boxes at the bottom of the page). */
  drafts: DraftBox[];
  quotes: Record<string, BoxQuote | null>;
  onPick: (row: KzPlanOrder, boxId: string) => void;
  busy: boolean;
  run: Run;
}

/** Which of Alexander's parcels being packed the order goes in: one of them, a new one, or none. */
const ParcelPick = ({
  row,
  drafts,
  onPick,
  busy,
}: Pick<CardProps, "row" | "drafts" | "onPick" | "busy">): JSX.Element => {
  const current = drafts.find(box => box.orders.includes(row.number));

  return (
    <div className={`${styles.boxPick} ${current ? styles.kzInBox : ""}`}>
      <Package size={16} />
      <select
        className={`${styles.select} ${styles.boxSelect}`}
        aria-label={`Box for order #${row.number}`}
        value={current?.id ?? ""}
        disabled={busy}
        onChange={event => onPick(row, event.target.value)}
      >
        <option value="">Not in a box</option>
        {drafts.map(box => (
          <option key={box.id} value={box.id}>
            {box.name} ({box.orders.length})
          </option>
        ))}
        <option value="new">+ New box</option>
      </select>
    </div>
  );
};

const PlanCard = ({ row, order, drafts, quotes, onPick, busy, run }: CardProps): JSX.Element => {
  const box = drafts.find(item => item.orders.includes(row.number));
  const estimate = box ? quotes[box.id] : null;
  const inBox = box && matchesDraftQuote(box, estimate) ? estimate.details[row.number] : undefined;
  const unit = order?.units.find(part => part.route === row.route && part.shipment === null);
  const [basis, setBasis] = useState("projected");
  const currentQuote = box ? inBox?.destinationQuote : unit?.projectedQuote;
  const destination = currentQuote?.selected ?? row.dest;
  const comparison = row.fixed ? null : !box && basis === "ready" ? unit?.readyQuote : currentQuote;
  const selectedPrice = comparison?.[destination];
  const [open, setOpen] = useState(false);
  const other: Dest = destination === "prep" ? "direct" : "prep";
  const margin = selectedPrice ? selectedPrice.margin : box ? inBox?.marginInBox : order?.margin;
  const postage = box ? inBox?.postInBox : row.costUsd;
  const profit = box ? inBox?.netInBox : order?.net;
  const lines = order
    ? unit
      ? order.lines.filter(line => unit.skus.includes(line.sku))
      : order.lines
    : [];
  const pieces = lines.reduce((sum, line) => sum + line.qty, 0);
  const skipped = order && !(unit && order.units.length > 1) ? (order.skipped ?? []) : [];
  const last = (order?.lines.filter(line => line.shipment === null).length ?? 0) <= 1;
  const stage = kzStage(row);
  const partners = row.together?.filter(number => number !== row.number) ?? [];
  const names = lines
    .slice(0, 2)
    .map(line => `${shortName(line)}${line.qty > 1 ? ` ×${line.qty}` : ""}`)
    .join(" · ");

  return (
    <div
      className={[
        styles.kzCard,
        stage === "problem" ? styles.kzCardProblem : "",
        stage === "in_hand" ? styles.kzCardReady : "",
      ].join(" ")}
      draggable={!busy && !row.fixed}
      onDragStart={event => startOrderDrag(event, row.number, "KZ_plan")}
    >
      <div className={styles.kzCardTop}>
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
        {(order || box) && (
          <span
            className={`${styles.pill} ${TONE_CLASS[marginTone(margin)]}`}
            title={box ? `Margin in ${box.name}` : "Margin in the overall Kazakhstan plan"}
          >
            {box || selectedPrice
              ? margin != null ? `${(margin * 100).toFixed(1)}%` : "Margin pending"
              : order && marginLabel(order)}
          </span>
        )}
      </div>

      {order && lines.length + skipped.length > 0 && (
        <div className={styles.kzThumbs}>
          {[...lines, ...skipped].slice(0, THUMBS).map(line => (
            <SkipThumb
              key={line.sku}
              className={styles.kzThumb}
              order={order}
              line={line}
              busy={busy}
              run={run}
              last={last}
            />
          ))}
          {lines.length + skipped.length > THUMBS && (
            <span className={styles.more}>+{lines.length + skipped.length - THUMBS}</span>
          )}
        </div>
      )}

      <button
        type="button"
        className={styles.kzNames}
        aria-expanded={open}
        onClick={() => setOpen(value => !value)}
        title={open ? "Hide the items" : "Every item with its buying status"}
      >
        {open ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
        <span className={styles.kzNamesText}>{names || "Items"}</span>
        {lines.length > 2 && <span className={styles.kzNamesMore}>+{lines.length - 2} more</span>}
      </button>

      <div className={styles.kzTags}>
        <span className={styles.kzSource}>
          {row.route === "KZ_mp" ? <ShoppingBag size={13} /> : <Truck size={13} />}
          {KZ_SOURCE[row.route] ?? row.route}
        </span>
        <span className={`${styles.kzStage} ${STAGE_CLASS[stage]}`}>
          {kzStageName(stage, row.route)}
        </span>
        {stage !== "in_hand" && row.arrival && (
          <span
            className={row.arrival.delayed ? styles.kzArrivalLate : styles.kzArrival}
            title="From the Wildberries/Ozon delivery lists read on your computer"
          >
            {arrivalText(row.arrival)}
          </span>
        )}
        {partners.length > 0 && (
          <span className={styles.badge} title="Merged: one parcel for one buyer">
            🔗 {partners.map(number => `#${number}`).join(", ")}
          </span>
        )}
        {row.own && (
          <span
            className={`${styles.kzOwn} ${row.own.deltaUsd < -0.005 ? styles.kzDearer : ""}`}
            title={`You moved it here from the ${row.own.label}. Every open box would cost ${
              row.own.deltaUsd >= 0
                ? `${usd(row.own.deltaUsd)} more`
                : `${usd(-row.own.deltaUsd)} less`
            } with it back there`}
          >
            ↩ {row.own.label}{" "}
            {row.own.deltaUsd > 0.005
              ? `+${usd(row.own.deltaUsd)}`
              : row.own.deltaUsd < -0.005
                ? `−${usd(-row.own.deltaUsd)}`
                : "same"}
          </span>
        )}
        <span className={styles.spacer} />
        <span className={styles.meta}>
          {kg(row.grams)} · {pieces} pc{pieces === 1 ? "" : "s"}
        </span>
      </div>

      <div className={styles.kzFacts}>
        <span>order <b>{usd0(order?.revenue ?? inBox?.revenue)}</b></span>
        {!comparison && (
          <>
            <span>delivery <b>{usd(postage)}</b></span>
            <span>{margin != null && profit != null ? <>est. profit <b>{usd(profit)}</b></> : "Profit pending"}</span>
          </>
        )}
      </div>
      {box && (
        <div className={styles.kzInBoxFacts}>
          {inBox ? `Estimate for ${box.name}` : `Calculating ${box.name}…`}
        </div>
      )}

      {open && order && (
        <div className={styles.items}>
          {lines.map(line => (
            <ItemRow key={line.sku} order={order} line={line} busy={busy} run={run} last={last} />
          ))}
          {skipped.map(line => (
            <SkippedRow key={line.sku} order={order} line={line} busy={busy} run={run} />
          ))}
        </div>
      )}

      {!row.fixed && (
        <div className={styles.destinationPanel}>
          <span className={styles.dispatchBadge} aria-label="Selected delivery mode">
            Selected · {destinationLabels[destination]}{" "}
            <small>{(currentQuote?.automatic ?? !row.chosen) ? "Auto" : "Manual"}</small>
          </span>
          {!box && unit?.projectedQuote && unit.readyQuote && (
            <label>
              Estimate{" "}
              <select className={styles.select} value={basis} onChange={event => setBasis(event.target.value)}>
                <option value="projected">With all planned orders</option>
                <option value="ready">With ready orders only</option>
              </select>
            </label>
          )}
          {comparison && (
            <DestinationComparison quote={{ ...comparison, selected: destination }} showDecision={false} />
          )}
        </div>
      )}

      <ParcelPick row={row} drafts={drafts} onPick={onPick} busy={busy} />

      <div className={styles.kzCardFoot}>
        <Link
          to={orderZonosDraftPath(row.number)}
          target="_blank"
          rel="noreferrer"
          className={styles.open}
        >
          Zonos
        </Link>
        {row.fixed ? (
          <span className={styles.badge}>Kazakhstan packet: always straight</span>
        ) : (
          <>
            {!comparison && !box && row.otherUsd !== null && (
              <span
                className={styles.kzOther}
                title="What all Kazakhstan orders cost more if this one went the other way, and its margin then"
              >
                {SIDES[row.dest].other}: {row.otherUsd > 0.005 ? `+${usd(row.otherUsd)}` : "same"}
                {row.otherMargin !== null ? ` → ${percent(row.otherMargin)}` : ""}
              </span>
            )}
            <span className={styles.spacer} />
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
                <Pin size={12} /> yours ×
              </button>
            ) : (
              <span
                className={styles.kzAuto}
                title="Here because it is the cheaper way; it can switch sides when orders come and go"
              >
                auto
              </span>
            )}
            <Button
              variant="secondary"
              size="small"
              disabled={busy || Boolean(box && !inBox)}
              onClick={() =>
                void run(
                  () => setDest([row.number], other),
                  `#${row.number} → ${SIDES[destination].moved}`,
                )
              }
            >
              {SIDES[destination].move}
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
  hidden: number;
  drafts: DraftBox[];
  quotes: Record<string, BoxQuote | null>;
  onPick: (row: KzPlanOrder, boxId: string) => void;
  orderOf: (number: number) => BoardOrder | undefined;
  busy: boolean;
  run: Run;
  onDrop: (event: DragEvent) => void;
}

const Column = ({
  side,
  summary,
  rows,
  hidden,
  drafts,
  quotes,
  onPick,
  orderOf,
  busy,
  run,
  onDrop,
}: ColumnProps): JSX.Element => {
  const unpriced = summary.orders - summary.priced;

  return (
    <DropZone className={styles.kzColumn} onDrop={onDrop}>
      <div className={styles.kzColumnHead}>
        <span className={side === "prep" ? styles.kzSideIconPrep : styles.kzSideIconDirect}>
          {side === "prep" ? <Package size={20} /> : <Send size={20} />}
        </span>
        <div className={styles.kzColumnTitle}>
          <div className={styles.laneTitle}>
            {SIDES[side].title}
            <span className={styles.count}>{summary.orders}</span>
          </div>
          <span className={styles.meta}>{SIDES[side].how}</span>
        </div>
        {summary.orders > 0 && (
          <div className={styles.kzSideTotals}>
            <div title="Postage of these orders, every fee counted">
              <b>{usd(summary.costUsd)}</b>
              <span>post · {usd(summary.costUsd / summary.orders)} each</span>
            </div>
            <div title={unpriced > 0 ? `${unpriced} order(s) without purchase costs left out` : ""}>
              <b className={TONE_CLASS[marginTone(summary.margin)]}>{percent(summary.margin)}</b>
              <span>
                net {usd0(summary.netUsd)}
                {unpriced > 0 ? ` (${summary.priced} of ${summary.orders})` : ""}
              </span>
            </div>
            <div>
              <b>{kg(summary.grams)}</b>
              <span>parcels</span>
            </div>
          </div>
        )}
      </div>
      {summary.items.length > 0 && <Legs items={summary.items} />}
      <div className={styles.kzCards}>
        {rows.map(row => (
          <PlanCard
            key={row.number}
            row={row}
            order={orderOf(row.number)}
            drafts={drafts}
            quotes={quotes}
            onPick={onPick}
            busy={busy}
            run={run}
          />
        ))}
      </div>
      {rows.length === 0 && (
        <div className={styles.kzEmpty}>
          {hidden > 0 ? `${hidden} order(s) hidden by the filter` : SIDES[side].empty}
        </div>
      )}
    </DropZone>
  );
};

interface KazakhstanPlanProps {
  plan: KzPlan;
  orderOf: (number: number) => BoardOrder | undefined;
  busy: boolean;
  run: Run;
  onTariffs?: () => void;
  /** The Kazakhstan lanes below are shown too (the same orders as lanes). */
  lanesShown?: boolean;
  onToggleLanes?: () => void;
  /** Alexander's parcels being packed: the Kazakhstan boxes at the bottom of the page, with their prices. */
  drafts?: DraftBox[];
  quotes?: Record<string, BoxQuote | null>;
  onPick?: (row: KzPlanOrder, boxId: string) => void;
  onNewBox?: (numbers: number[]) => void;
  onAddTo?: (boxId: string, numbers: number[]) => void;
  onRemove?: (number: number) => void;
  /** The Ozon/WB delivery lists: when each was read. */
  deliveries?: Board["deliveries"];
}

/** What Alexander sends where: the box to the owner's US prep and the orders straight to their buyers. */
export const KazakhstanPlan = ({
  plan,
  orderOf,
  busy,
  run,
  onTariffs,
  lanesShown = false,
  onToggleLanes,
  drafts = [],
  quotes = {},
  onPick = () => undefined,
  onNewBox = () => undefined,
  onAddTo = () => undefined,
  onRemove = () => undefined,
  deliveries,
}: KazakhstanPlanProps): JSX.Element => {
  const parcels = (
    <KzParcel
      plan={plan}
      busy={busy}
      run={run}
      drafts={drafts}
      deliveries={deliveries}
      quotes={quotes}
      onNewBox={onNewBox}
      onAddTo={onAddTo}
      onRemove={onRemove}
    />
  );
  const [open, setOpenState] = useState(readOpen);
  const [stage, setStage] = useState<KzStage | null>(null);
  const setOpen = (next: boolean): void => {
    saveOpen(next);
    setOpenState(next);
  };
  const total = plan.orders.length;
  const ready = plan.orders.filter(row => row.status === "ready").length;
  const net = plan.prep.netUsd + plan.direct.netUsd;
  const priced = plan.prep.priced + plan.direct.priced;
  const revenue = plan.orders.reduce((sum, row) => {
    const order = orderOf(row.number);

    return order?.margin !== null && order?.margin !== undefined ? sum + (order.revenue ?? 0) : sum;
  }, 0);
  const margin = revenue ? net / revenue : null;
  const stages = KZ_STAGES.map(key => ({
    key,
    count: plan.orders.filter(row => kzStage(row) === key).length,
  })).filter(item => item.count > 0);
  const unpricedLegs = plan.first.filter(item => item.usd === 0 && /not priced/i.test(item.detail));
  const layout =
    plan.direct.orders === 0
      ? styles.kzColumnsPrep
      : plan.prep.orders === 0
        ? styles.kzColumnsDirect
        : styles.kzColumnsEven;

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
          `#${row.number} → ${side === "prep" ? "parcel to the US prep" : "straight to the buyer"}`,
        );
      }
    };

  return (
    <section className={styles.kzPlan}>
      <div className={styles.kzHead}>
        <button
          type="button"
          className={styles.kzToggle}
          aria-expanded={open}
          aria-label={open ? "Fold the Kazakhstan plan" : "Open the Kazakhstan plan"}
          onClick={() => setOpen(!open)}
        >
          {open ? <ChevronDown size={20} /> : <ChevronRight size={20} />}
        </button>
        <div className={styles.kzTitle}>
          <span>Kazakhstan · what Alexander sends where</span>
          <span className={styles.meta}>
            Totals above the columns use the overall plan for all open Kazakhstan orders. Packed cards show the estimate for their selected box.
          </span>
        </div>
        <div className={styles.kzKpis}>
          <Kpi
            label={`Postage · ${total} orders`}
            value={usd(plan.totalUsd)}
            sub={`${usd(total ? plan.totalUsd / total : 0)} per order`}
          />
          <Kpi
            label="Net profit"
            value={usd0(net)}
            sub={`${percent(margin)} margin${priced < total ? ` · ${priced} of ${total} priced` : ""}`}
            tone={TONE_CLASS[marginTone(margin)]}
          />
          <Kpi label="Ready to go" value={`${ready} of ${total}`} sub="in hand / at Alexander's" />
        </div>
        {onToggleLanes && (
          <button
            type="button"
            className={styles.linkButton}
            title="The same Kazakhstan orders as lanes further down, with route and item tools"
            onClick={onToggleLanes}
          >
            {lanesShown ? "Hide the Kazakhstan lanes below" : "Show the Kazakhstan lanes below"}
          </button>
        )}
      </div>

      {open && total === 0 && parcels}
      {open && total > 0 && (
        <>
          <Flow plan={plan} />
          {unpricedLegs.length > 0 && (
            <div className={styles.kzWarn}>
              <AlertTriangle size={16} />
              <span>
                Not counted yet: {unpricedLegs.map(item => item.label).join(", ")}. Margins are a
                little high until you set these prices.
              </span>
              {onTariffs && (
                <button type="button" className={styles.kzWarnLink} onClick={onTariffs}>
                  Set them in Tariffs → Kazakhstan
                </button>
              )}
            </div>
          )}
          {parcels}
          {plan.how.length > 0 && <Instructions how={plan.how} />}
          {stages.length > 1 && (
            <div
              className={styles.filterChips}
              role="group"
              aria-label="Show orders by buying stage"
            >
              <button
                type="button"
                className={`${styles.filterChip} ${stage === null ? styles.filterChipOn : ""}`}
                onClick={() => setStage(null)}
              >
                All {total}
              </button>
              {stages.map(item => (
                <button
                  key={item.key}
                  type="button"
                  className={`${styles.filterChip} ${stage === item.key ? styles.filterChipOn : ""}`}
                  onClick={() => setStage(stage === item.key ? null : item.key)}
                >
                  <span className={`${styles.kzDot} ${STAGE_CLASS[item.key]}`} />
                  {KZ_STAGE_FILTERS[item.key]} {item.count}
                </button>
              ))}
            </div>
          )}
          <div className={`${styles.kzColumns} ${layout}`}>
            {(["prep", "direct"] as Dest[]).map(side => {
              const all = plan.orders.filter(row => row.dest === side);
              const shown = byStage(stage ? all.filter(row => kzStage(row) === stage) : all);

              return (
                <Column
                  key={side}
                  side={side}
                  summary={plan[side]}
                  rows={shown}
                  hidden={all.length - shown.length}
                  drafts={drafts}
                  quotes={quotes}
                  onPick={onPick}
                  orderOf={orderOf}
                  busy={busy}
                  run={run}
                  onDrop={drop(side)}
                />
              );
            })}
          </div>
        </>
      )}
    </section>
  );
};
