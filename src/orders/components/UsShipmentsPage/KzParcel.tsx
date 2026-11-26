import { Button } from "@saleor/macaw-ui-next";
import { CalendarClock, CornerUpLeft, Package, PackagePlus, Trophy, Truck, X } from "lucide-react";

import {
  type BoxQuote,
  changeShipment,
  type DeliveryFeed,
  type KzBox,
  type KzPlan,
  type KzPlanOrder,
  type KzWay,
  setDest,
  updateOrder,
} from "./api";
import { type DraftBox, matchesDraftQuote } from "./boxes";
import { type Run } from "./types";
import styles from "./UsShipmentsPage.module.css";
import {
  arrivalSteps,
  arrivalText,
  arrivalWhen,
  boxReadiness,
  dayText,
  feedText,
  kazpostLeg,
  kg,
  KZ_PLACES,
  type KzPlace,
  marginTone,
  orderList,
  PARCEL_STATUS,
  placeOf,
  savingText,
  splitText,
  straightSaving,
  usd,
  usd0,
  versus,
} from "./utils";

const TONE_CLASS = {
  success1: styles.pillGood,
  warning1: styles.pillThin,
  critical1: styles.pillBad,
  default2: styles.pillNone,
};

const WAY_NAMES: Record<KzWay["key"], string> = {
  now: "Now",
  prep: "Everything in the parcel to my US prep",
  straight: "Everything straight to the buyers",
  cheapest: "The cheapest mix",
};

const PLACE_NAMES: Record<KzPlace, string> = {
  alexander: "at Alexander's",
  minsk: "in hand in Minsk",
  at_pickup: "at the pickup point",
  ordered: "ordered",
  not_ordered: "not bought yet",
  problem: "problem",
};

const PLACE_CLASS: Record<KzPlace, string> = {
  alexander: styles.kzStageInHand,
  minsk: styles.kzStageInHand,
  at_pickup: styles.kzStagePickup,
  ordered: styles.kzStageOrdered,
  not_ordered: styles.kzStageToBuy,
  problem: styles.kzStageProblem,
};

const percent = (margin: number | null | undefined): string =>
  margin === null || margin === undefined ? "—" : `${Math.round(margin * 100)}%`;

/** "14 Nov" when the order's goods have an expected day. */
const dayOf = (row: KzPlanOrder | undefined): string | null => {
  const when = row ? arrivalWhen(row) : null;

  return when?.kind === "day" ? dayText(when.day) : null;
};

const sameSplit = (a: KzWay, b: KzWay): boolean => a.direct.join(",") === b.direct.join(",");

const versusClass = (delta: number): string =>
  delta < -0.005 ? styles.kzSave : delta > 0.005 ? styles.kzDearer : "";

interface PartProps {
  plan: KzPlan;
  busy: boolean;
  run: Run;
}

/** The whole Kazakhstan plan sent each way, with the button that makes it so. */
const Ways = ({ plan, busy, run }: PartProps): JSX.Element | null => {
  const ways = plan.ways ?? [];
  const now = ways.find(way => way.key === "now");
  const straight = ways.find(way => way.key === "straight");
  const cheapest = ways.find(way => way.key === "cheapest");

  if (!now) {
    return null;
  }

  const total = plan.orders.length;
  const movable = plan.orders.filter(row => !row.fixed).map(row => row.number);
  const chosen = plan.orders.filter(row => row.chosen !== null).map(row => row.number);
  // The cheapest mix gets a row of its own only when it is not one of the other ways.
  const shown = ways.filter(
    way =>
      way.key !== "cheapest" ||
      !ways.some(other => other.key !== "cheapest" && sameSplit(other, way)),
  );
  const best = Math.min(...shown.map(way => way.totalUsd));
  const bestKey = shown.find(way => way.totalUsd <= best + 0.005)?.key;
  const saving = straight && now.prep > 0 ? straight.totalUsd - now.totalUsd : 0;
  const picks = cheapest ? -cheapest.deltaUsd : 0;
  // A way with the cheapest split is reached by forgetting the picks: it keeps following the cheaper way.
  const use = (way: KzWay): (() => Promise<boolean>) => {
    if (cheapest && sameSplit(way, cheapest) && chosen.length > 0) {
      return (): Promise<boolean> =>
        run(() => setDest(chosen, null), "Kazakhstan: the cheaper way for every order");
    }

    return way.key === "straight"
      ? (): Promise<boolean> =>
          run(() => setDest(movable, "direct"), "Kazakhstan: every order straight")
      : (): Promise<boolean> =>
          run(
            () => setDest(movable, "prep"),
            "Kazakhstan: every order in the parcel to the US prep",
          );
  };

  return (
    <div className={styles.kzWaysBox}>
      <div className={styles.kzWaysLead}>
        <b>Is the parcel worth it?</b>
        {saving > 0.005 && (
          <span>
            Yes: the parcel is <b className={styles.kzSave}>{usd(saving)}</b> cheaper than sending
            every order straight ({usd(saving / total)} less per order).
          </span>
        )}
        {picks > 0.5 && (
          <span>
            Your picks cost <b className={styles.kzDearer}>{usd(picks)}</b> more than the cheapest
            mix.
          </span>
        )}
      </div>
      <div className={styles.kzWaysScroll}>
        <table className={styles.kzWays}>
          <thead>
            <tr>
              <th>How Alexander sends all {total}</th>
              <th>Postage</th>
              <th>Net · margin</th>
              <th>Against now</th>
              <th aria-label="Action" />
            </tr>
          </thead>
          <tbody>
            {shown.map(way => {
              const isNow = way.key === "now";
              const likeNow = !isNow && sameSplit(way, now);

              return (
                <tr key={way.key} className={isNow ? styles.kzWayNow : ""}>
                  <td>
                    <span className={styles.kzWayName}>
                      {WAY_NAMES[way.key]}
                      {way.key === bestKey && (
                        <span className={styles.kzBest}>
                          <Trophy size={12} /> cheapest
                        </span>
                      )}
                    </span>
                    <span className={styles.meta}>{splitText(way, total)}</span>
                  </td>
                  <td>
                    <b>{usd(way.totalUsd)}</b>
                    <span className={styles.meta}>
                      {usd(total ? way.totalUsd / total : 0)} per order
                    </span>
                  </td>
                  <td>
                    {usd0(way.netUsd)} ·{" "}
                    <b className={TONE_CLASS[marginTone(way.margin)]}>{percent(way.margin)}</b>
                  </td>
                  <td className={isNow ? "" : versusClass(way.deltaUsd)}>
                    {isNow ? "—" : versus(way.deltaUsd)}
                  </td>
                  <td>
                    {!isNow &&
                      (likeNow ? (
                        <span className={styles.meta}>as now</span>
                      ) : (
                        <Button
                          variant="secondary"
                          size="small"
                          disabled={busy || movable.length === 0}
                          onClick={() => void use(way)()}
                        >
                          Use this
                        </Button>
                      ))}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};

/** Orders put on a Kazakhstan route by hand: what each saves here against the route it would take on its own. */
const Moved = ({ plan, busy, run }: PartProps): JSX.Element | null => {
  const rows = plan.orders.flatMap(row => (row.own ? [{ number: row.number, own: row.own }] : []));

  if (rows.length === 0) {
    return null;
  }

  const total = plan.movedUsd ?? null;

  return (
    <div className={styles.kzMoved}>
      <div className={styles.kzMovedHead}>
        <CornerUpLeft size={16} />
        <b>Moved here from other routes · {rows.length}</b>
        {total !== null && (
          <span className={versusClass(-total)}>
            {total > 0.005
              ? `Kazakhstan saves ${usd(total)} on them`
              : total < -0.005
                ? `Kazakhstan costs ${usd(-total)} more than their own routes`
                : "the same as on their own routes"}
          </span>
        )}
      </div>
      <div className={styles.kzMovedList}>
        {rows.map(({ number, own }) => (
          <span
            key={number}
            className={styles.kzMovedChip}
            title={`On its own it would go in the ${own.label}: every open box would cost ${
              own.deltaUsd >= 0 ? `${usd(own.deltaUsd)} more` : `${usd(-own.deltaUsd)} less`
            } with it there`}
          >
            <b>#{number}</b>
            <span>from {own.label}</span>
            <span className={versusClass(-own.deltaUsd)}>
              {own.deltaUsd > 0.005
                ? `saves ${usd(own.deltaUsd)} here`
                : own.deltaUsd < -0.005
                  ? `${usd(-own.deltaUsd)} dearer here`
                  : "same"}
            </span>
            <button
              type="button"
              className={styles.linkButton}
              disabled={busy}
              title={`Back on its own route (${own.label})`}
              onClick={() =>
                void run(
                  () => updateOrder({ orderNumber: number, route: null }),
                  `#${number} → ${own.label}`,
                )
              }
            >
              ↩ back
            </button>
          </span>
        ))}
      </div>
    </div>
  );
};

interface ArrivalsProps {
  /** Orders to my prep in no box yet. */
  rows: KzPlanOrder[];
  deliveries: Partial<Record<string, DeliveryFeed>> | undefined;
  busy: boolean;
  onNewBox: (numbers: number[]) => void;
}

/** When the goods of the orders not in a box yet are all at Alexander's, by the Ozon/WB delivery lists: in hand
 * now, at the pickup point, then by each expected day. A box of a step can leave that day; "New box" packs every
 * order ready by then, so the first box goes with what is there and the later goods wait for the next one. */
const Arrivals = ({ rows, deliveries, busy, onNewBox }: ArrivalsProps): JSX.Element | null => {
  const { steps, unknown } = arrivalSteps(rows);
  const feed = feedText(deliveries);
  const byNumber = new Map(rows.map(row => [row.number, row]));

  if (rows.length === 0 || (steps.length <= 1 && unknown.length === 0)) {
    return null;
  }

  const chip = (number: number, why?: string): JSX.Element => (
    <span
      key={number}
      className={styles.kzArrivalOrder}
      title={why ?? arrivalText(byNumber.get(number)?.arrival) ?? undefined}
    >
      #{number}
    </span>
  );

  return (
    <div className={styles.kzArrivals}>
      <div className={styles.kzMovedHead}>
        <CalendarClock size={16} />
        <b>When the goods are at Alexander&apos;s</b>
        <span className={feed?.stale ? styles.kzDearer : styles.meta}>
          {feed
            ? feed.text
            : "the WB/Ozon delivery lists are not connected yet: dates are the ones set on the cards"}
        </span>
      </div>
      <div className={styles.kzArrivalSteps}>
        {steps.map((step, i) => (
          <div key={step.key} className={styles.kzArrivalStep}>
            <div className={styles.kzArrivalStepHead}>
              <b>{step.label}</b>
              <span className={styles.meta}>
                {i === 0
                  ? `${step.total.length} order${step.total.length === 1 ? "" : "s"}`
                  : `+${step.numbers.length} → ${step.total.length} orders`}
              </span>
            </div>
            <div className={styles.kzArrivalOrders}>{step.numbers.map(number => chip(number))}</div>
            <Button
              variant="secondary"
              size="small"
              disabled={busy}
              title={`A new box with every order ready ${
                step.key === "now"
                  ? "now"
                  : step.key === "pickup"
                    ? "once Alexander collects them"
                    : step.label.toLowerCase()
              }: ${step.total.map(number => `#${number}`).join(", ")}`}
              onClick={() => onNewBox(step.total)}
            >
              <PackagePlus size={15} />
              New box of the {step.total.length}
            </Button>
          </div>
        ))}
        {unknown.length > 0 && (
          <div className={`${styles.kzArrivalStep} ${styles.kzArrivalUnknown}`}>
            <div className={styles.kzArrivalStepHead}>
              <b>No date yet</b>
              <span className={styles.meta}>
                {unknown.length} order{unknown.length === 1 ? "" : "s"}
              </span>
            </div>
            <div className={styles.kzArrivalOrders}>
              {unknown.map(entry => chip(entry.number, entry.why))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

/** "Complete by 14 Nov · #891 holds it back to 18 Nov (the rest by 14 Nov)". */
const Readiness = ({
  numbers,
  rows,
}: {
  numbers: number[];
  rows: Map<number, KzPlanOrder>;
}): JSX.Element | null => {
  const ready = boxReadiness(numbers, rows);

  if (numbers.length === 0) {
    return null;
  }

  const head = ready.allInHand
    ? "Every order's goods are in hand"
    : ready.by
      ? `Complete by ${dayText(ready.by)}`
      : ready.unknown.length === 0
        ? "The rest is at the pickup point: Alexander to collect"
        : "Not complete yet";

  return (
    <span className={ready.late ? styles.kzDearer : styles.meta}>
      {head}
      {ready.unknown.length > 0
        ? ` · no date for ${ready.unknown.map(number => `#${number}`).join(", ")}`
        : ""}
      {ready.late
        ? ` · #${ready.late.number} holds it back to ${dayText(ready.late.day)}${
            ready.late.rest ? ` (the rest by ${dayText(ready.late.rest)})` : ""
          }: take it out with × to send the box sooner`
        : ""}
    </span>
  );
};

interface DraftParcelProps {
  box: DraftBox;
  /** The plan's orders by number: when each one's goods arrive. */
  rows: Map<number, KzPlanOrder>;
  quote: BoxQuote | null | undefined;
  /** Open orders going to the US prep that are in no box yet. */
  loose: number[];
  busy: boolean;
  onAddTo: (boxId: string, numbers: number[]) => void;
  onRemove: (number: number) => void;
}

/** One of Alexander's parcels being packed (a Kazakhstan box at the bottom of the page): its orders with a × to
 * take one out, its price, what it saves against sending them straight, and who still waits for goods. */
const DraftParcel = ({
  box,
  rows,
  quote,
  loose,
  busy,
  onAddTo,
  onRemove,
}: DraftParcelProps): JSX.Element => {
  const fresh = matchesDraftQuote(box, quote);
  const waiting = new Set(fresh ? (quote?.waiting ?? []) : []);
  const direct = new Set(fresh ? (quote?.breakdown?.direct ?? []) : []);
  const against = fresh ? straightSaving(quote) : null;
  const packet = fresh ? kazpostLeg(quote?.breakdown) : null;

  return (
    <div className={`${styles.kzBox} ${styles.kzBoxPlanned}`}>
      <div className={styles.kzBoxHead}>
        <Package size={16} />
        <b>{box.name}</b>
        <span className={`${styles.kzBoxStatus} ${styles.kzBoxStatusPlanned}`}>being packed</span>
        <span className={styles.spacer} />
        <span className={styles.meta}>
          {box.orders.length} order{box.orders.length === 1 ? "" : "s"}
          {fresh && quote && !packet ? ` · ${kg(quote.boxGrams)}` : ""}
        </span>
      </div>
      {box.orders.length === 0 ? (
        <span className={styles.meta}>
          Empty: pick this box on a card, or put the ones left in it.
        </span>
      ) : fresh && quote ? (
        <div className={styles.kzFacts}>
          <span>
            post <b>{usd(quote.totalUsd)}</b>
          </span>
          {quote.margin !== null && (
            <span>
              {Object.values(quote.details ?? {}).some(order => order.netInBox == null) ? "partial profit" : "est. profit"}{" "}
              <b>{usd(quote.netUsd)}</b> ·{" "}
              <b className={TONE_CLASS[marginTone(quote.margin)]}>{(quote.margin * 100).toFixed(1)}%</b>
            </span>
          )}
        </div>
      ) : (
        <span className={styles.meta}>Pricing…</span>
      )}
      {box.orders.length > 0 && fresh && against && (
        <div className={against.saving > 0.005 ? styles.againstGood : styles.againstBad}>
          <b>
            {against.saving > 0.005 ? "✓ " : "✗ "}
            {savingText(against)}
          </b>
          <span>
            this box {usd(quote?.totalUsd ?? 0)} · each order sent straight to its buyer{" "}
            {usd(against.straight)}
          </span>
        </div>
      )}
      {box.orders.length > 0 && fresh && packet && (
        <span
          className={
            packet.mode === "small packet" && packet.heaviestKg > packet.limitKg * 0.9
              ? styles.kzDearer
              : styles.meta
          }
          title="Kazpost takes small packets up to 2 kg and parcels up to 20 kg; over the limit it is dearer"
        >
          Kazpost {packet.count > 1 ? `${packet.count} ${packet.mode}s` : packet.mode}:{" "}
          {packet.heaviestKg.toFixed(2)} kg of {packet.limitKg} kg
        </span>
      )}
      {box.orders.length > 0 && fresh && <Readiness numbers={box.orders} rows={rows} />}
      {box.orders.length > 0 && (
        <div className={styles.kzBoxOrders}>
          {box.orders.map(number => (
            <span
              key={number}
              className={waiting.has(number) ? styles.kzBoxOrderWaiting : styles.kzBoxOrder}
              title={
                waiting.has(number)
                  ? `Its goods are still on the way${
                      rows.get(number)?.arrival
                        ? ` (${arrivalText(rows.get(number)?.arrival)})`
                        : ""
                    }: it leaves with the box once they are in hand`
                  : direct.has(number)
                    ? "Alexander sends it straight to its buyer"
                    : "In hand"
              }
            >
              #{number}
              {direct.has(number) ? " ↗" : ""}
              {waiting.has(number) && dayOf(rows.get(number))
                ? ` · ${dayOf(rows.get(number))}`
                : ""}
              <button
                type="button"
                className={styles.kzBoxOrderOut}
                aria-label={`Take #${number} out of ${box.name}`}
                title={`Take #${number} out of ${box.name}`}
                disabled={busy}
                onClick={() => onRemove(number)}
              >
                <X size={12} />
              </button>
            </span>
          ))}
        </div>
      )}
      <div className={styles.kzJoinFoot}>
        {loose.length > 0 && (
          <Button
            variant="secondary"
            size="small"
            disabled={busy}
            title={`Puts ${orderList(loose)} into ${box.name}`}
            onClick={() => onAddTo(box.id, loose)}
          >
            <PackagePlus size={15} />
            Put the {loose.length} not in a box in it
          </Button>
        )}
        <span className={styles.meta}>
          {waiting.size > 0
            ? `Saved automatically · ${waiting.size} still waiting for goods: set them In hand when Alexander collects them, then send it from Boxes being packed below`
            : "Saved automatically · send it from Boxes being packed below"}
        </span>
      </div>
    </div>
  );
};

/** A Kazakhstan box that left Minsk or is at Alexander's: what one parcel with the open orders saves, and the
 * button that puts the ones there into it. */
const SentParcel = ({ box, busy, run }: { box: KzBox; busy: boolean; run: Run }): JSX.Element => {
  const name = `Box #${box.id}`;

  return (
    <div className={styles.kzBox}>
      <div className={styles.kzBoxHead}>
        <Truck size={16} />
        <b>{name}</b>
        <span className={styles.kzBoxStatus}>{PARCEL_STATUS[box.status] ?? box.status}</span>
        {box.note && <span className={styles.kzJoinNote}>{box.note}</span>}
        <span className={styles.spacer} />
        <span className={styles.meta}>
          {box.orders} order{box.orders === 1 ? "" : "s"}
          {box.grams ? ` · ${kg(box.grams)}` : ""}
        </span>
      </div>
      <div className={styles.kzFacts}>
        <span>
          post <b>{usd(box.costUsd)}</b>
        </span>
        {box.netUsd !== null && (
          <span>
            net <b>{usd0(box.netUsd)}</b> ·{" "}
            <b className={TONE_CLASS[marginTone(box.margin)]}>{percent(box.margin)}</b>
          </span>
        )}
        {box.straightSavingUsd > 0.005 && (
          <span className={styles.kzSave}>{usd(box.straightSavingUsd)} cheaper than straight</span>
        )}
      </div>
      {box.joinSavingUsd >= 3 && (
        <span className={styles.meta}>
          {box.status === "sent"
            ? "Put the open orders in it before it leaves"
            : "If it has not left for the US yet, ask Alexander to hold it"}
          : one parcel with the open orders saves{" "}
          <b className={styles.kzSave}>{usd(box.joinSavingUsd)}</b>.
        </span>
      )}
      {box.addable.length > 0 && (
        <div className={styles.kzJoinFoot}>
          <Button
            variant="secondary"
            size="small"
            disabled={busy}
            title={`Puts ${orderList(box.addable)} into ${name}; it is priced again`}
            onClick={() =>
              void run(
                () => changeShipment(box.id, { add: box.addable }),
                `${name}: ${orderList(box.addable)} put in`,
              )
            }
          >
            <PackagePlus size={15} />
            Put the {box.addable.length} {box.status === "sent" ? "in hand" : "at Alexander's"} in
            it
          </Button>
        </div>
      )}
    </div>
  );
};

interface KzParcelProps extends PartProps {
  drafts: DraftBox[];
  /** The Ozon/WB delivery lists: when each was read. */
  deliveries?: Partial<Record<string, DeliveryFeed>>;
  quotes: Record<string, BoxQuote | null>;
  onNewBox: (numbers: number[]) => void;
  onAddTo: (boxId: string, numbers: number[]) => void;
  onRemove: (number: number) => void;
}

/** Alexander's parcels: the Kazakhstan boxes being packed (as many as the owner likes, saved for every device)
 * and the ones already on their way; with what every way of sending the orders would cost. */
export const KzParcel = ({
  plan,
  busy,
  run,
  drafts,
  deliveries,
  quotes,
  onNewBox,
  onAddTo,
  onRemove,
}: KzParcelProps): JSX.Element => {
  const boxed = new Set(drafts.flatMap(box => box.orders));
  const rows = new Map(plan.orders.map(row => [row.number, row]));
  const loose = plan.orders.filter(row => row.dest === "prep" && !boxed.has(row.number));
  const looseNumbers = loose.map(row => row.number);
  const sent = plan.boxes ?? [];
  const places = KZ_PLACES.map(place => ({
    place,
    count: loose.filter(row => placeOf(row) === place).length,
  })).filter(item => item.count > 0);

  return (
    <>
      <div className={styles.kzParcels}>
        <div className={styles.kzParcelHead}>
          <span className={styles.kzSideIconPrep}>
            <Package size={20} />
          </span>
          <div className={styles.kzColumnTitle}>
            <div className={styles.laneTitle}>
              Alexander&apos;s parcels to my US prep
              <span className={styles.count}>{drafts.length}</span>
            </div>
            <span className={styles.meta}>
              One box or several: pick the box on each card. The boxes are packed at the bottom of
              the page, saved for every device, and sent from there once their goods are in hand.
            </span>
          </div>
          <span className={styles.spacer} />
          <Button
            disabled={busy || looseNumbers.length === 0}
            title={looseNumbers.length ? `A new box with ${orderList(looseNumbers)}` : undefined}
            onClick={() => onNewBox(looseNumbers)}
          >
            <PackagePlus size={16} />
            {looseNumbers.length
              ? `New box of the ${looseNumbers.length} to my prep`
              : "Every order to my prep is in a box"}
          </Button>
        </div>
        {places.length > 0 && (
          <div className={styles.kzPlaces}>
            <span className={styles.meta}>Not in a box yet, to my prep:</span>
            {places.map(item => (
              <span key={item.place} className={`${styles.kzStage} ${PLACE_CLASS[item.place]}`}>
                {item.count} {PLACE_NAMES[item.place]}
              </span>
            ))}
          </div>
        )}
        <Arrivals rows={loose} deliveries={deliveries} busy={busy} onNewBox={onNewBox} />
        {drafts.length > 0 || sent.length > 0 ? (
          <div className={styles.kzBoxes}>
            {drafts.map(box => (
              <DraftParcel
                key={box.id}
                box={box}
                rows={rows}
                quote={quotes[box.id]}
                loose={looseNumbers}
                busy={busy}
                onAddTo={onAddTo}
                onRemove={onRemove}
              />
            ))}
            {sent.map(box => (
              <SentParcel key={box.id} box={box} busy={busy} run={run} />
            ))}
          </div>
        ) : (
          <span className={styles.meta}>
            No box yet. One for everything, or several: one now with what is at Alexander&apos;s,
            the rest later.
          </span>
        )}
      </div>
      {plan.orders.length > 0 && (
        <div className={styles.kzParcel}>
          <Ways plan={plan} busy={busy} run={run} />
          <Moved plan={plan} busy={busy} run={run} />
        </div>
      )}
    </>
  );
};
