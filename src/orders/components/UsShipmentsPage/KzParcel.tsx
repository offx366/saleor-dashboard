import { Button } from "@saleor/macaw-ui-next";
import { CornerUpLeft, Package, PackagePlus, Send, Trophy } from "lucide-react";
import { useState } from "react";

import {
  changeShipment,
  type KzBox,
  type KzPlan,
  type KzWay,
  newParcel,
  sendBox,
  setDest,
  type ShipmentStatus,
  updateOrder,
} from "./api";
import { type Run } from "./types";
import styles from "./UsShipmentsPage.module.css";
import {
  kg,
  KZ_PLACES,
  type KzPlace,
  marginTone,
  orderList,
  PARCEL_STATUS,
  parcelRoute,
  placeOf,
  splitText,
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
            Against sending every order straight it saves{" "}
            <b className={styles.kzSave}>{usd(saving)}</b> ({usd(saving / total)} per order).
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

interface ParcelCardProps {
  box: KzBox;
  /** Open orders going to the US prep that are in no parcel yet. */
  toPrep: number[];
  busy: boolean;
  run: Run;
}

/** One of Alexander's parcels: what it holds and costs, what it saves, and what to do with it now. */
const ParcelCard = ({ box, toPrep, busy, run }: ParcelCardProps): JSX.Element => {
  const [sending, setSending] = useState(false);
  const [where, setWhere] = useState<ShipmentStatus>(box.fromMinsk > 0 ? "sent" : "at_hub");
  const [tracking, setTracking] = useState("");
  const planned = box.status === "planned";
  const waiting = new Set(box.waiting);
  const inHand = box.orders - box.waiting.length;
  const toAdd = planned ? box.addable.filter(number => toPrep.includes(number)) : box.addable;
  const name = `Box #${box.id}`;
  const send = async (): Promise<void> => {
    const stay = box.waiting.length
      ? `; ${orderList(box.waiting)} stay planned in a new parcel`
      : "";

    if (
      await run(() => sendBox(box.id, where, tracking), `${name}: ${inHand} order(s) left${stay}`)
    ) {
      setSending(false);
    }
  };

  return (
    <div className={`${styles.kzBox} ${planned ? styles.kzBoxPlanned : ""}`}>
      <div className={styles.kzBoxHead}>
        <Package size={16} />
        <b>{name}</b>
        <span className={`${styles.kzBoxStatus} ${planned ? styles.kzBoxStatusPlanned : ""}`}>
          {PARCEL_STATUS[box.status] ?? box.status}
        </span>
        {box.note && box.note !== "Alexander's parcel" && (
          <span className={styles.kzJoinNote}>{box.note}</span>
        )}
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
          <span className={styles.kzSave}>saves {usd(box.straightSavingUsd)} against straight</span>
        )}
        {box.straightSavingUsd < -0.005 && (
          <span className={styles.kzDearer}>
            {usd(-box.straightSavingUsd)} dearer than sending them straight
          </span>
        )}
      </div>
      <div className={styles.kzBoxOrders}>
        {box.numbers.map(number => (
          <span
            key={number}
            className={waiting.has(number) ? styles.kzBoxOrderWaiting : styles.kzBoxOrder}
            title={
              waiting.has(number)
                ? "Its goods are still on the way"
                : box.direct.includes(number)
                  ? "In hand; Alexander sends it straight to its buyer"
                  : "In hand"
            }
          >
            #{number}
            {box.direct.includes(number) ? " ↗" : ""}
          </span>
        ))}
      </div>
      {!planned && box.joinSavingUsd >= 3 && (
        <span className={styles.meta}>
          {box.status === "sent"
            ? "Put the open orders in it before it leaves"
            : "If it has not left for the US yet, ask Alexander to hold it"}
          : one parcel with the open orders saves{" "}
          <b className={styles.kzSave}>{usd(box.joinSavingUsd)}</b>.
        </span>
      )}
      <div className={styles.kzJoinFoot}>
        {toAdd.length > 0 && (
          <Button
            variant="secondary"
            size="small"
            disabled={busy}
            title={`Puts ${orderList(toAdd)} into ${name}; it is priced again`}
            onClick={() =>
              void run(
                () => changeShipment(box.id, { add: toAdd }),
                `${name}: ${orderList(toAdd)} put in`,
              )
            }
          >
            <PackagePlus size={15} />
            {planned
              ? `Put the ${toAdd.length} still to distribute in it`
              : `Put the ${toAdd.length} at Alexander's in it`}
          </Button>
        )}
        {planned && (
          <Button
            variant={box.waiting.length === 0 ? "primary" : "secondary"}
            size="small"
            disabled={busy || inHand === 0}
            onClick={() => setSending(value => !value)}
          >
            <Send size={14} />
            {box.waiting.length === 0 ? "Send this parcel…" : `Send the ${inHand} in hand…`}
          </Button>
        )}
        {planned && inHand === 0 && (
          <span className={styles.meta}>It leaves once the goods are in hand.</span>
        )}
      </div>
      {sending && (
        <div className={styles.plannedSend}>
          <select
            className={styles.select}
            aria-label={`Where ${name} is now`}
            value={where}
            disabled={busy}
            onChange={event => setWhere(event.target.value as ShipmentStatus)}
          >
            <option value="sent">Packed in Minsk: the CDEK box leaves</option>
            <option value="at_hub">At Alexander&apos;s: he sends it on</option>
          </select>
          <input
            className={styles.select}
            aria-label="Tracking"
            placeholder="tracking (optional)"
            value={tracking}
            disabled={busy}
            onChange={event => setTracking(event.target.value)}
          />
          <Button size="small" disabled={busy} onClick={() => void send()}>
            Mark {inHand} order(s) as left
            {box.waiting.length > 0 ? ` (${box.waiting.length} stay planned)` : ""}
          </Button>
        </div>
      )}
    </div>
  );
};

/** Alexander's parcels to the owner's US prep: as many as the owner likes, each saved on the server while it is
 * formed; with what every way of sending the orders still to distribute would cost. */
export const KzParcel = ({ plan, busy, run }: PartProps): JSX.Element => {
  const boxes = plan.boxes ?? [];
  const toPrep = plan.orders.filter(row => row.dest === "prep").map(row => row.number);
  const places = KZ_PLACES.map(place => ({
    place,
    count: plan.orders.filter(row => row.dest === "prep" && placeOf(row) === place).length,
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
              <span className={styles.count}>{boxes.length}</span>
            </div>
            <span className={styles.meta}>
              Split the orders over as many parcels as you like: pick a parcel on a card below or
              start one here. Parcels are saved (Sent boxes → Planned) and leave once their goods
              are in hand.
            </span>
          </div>
          <span className={styles.spacer} />
          <Button
            disabled={busy || toPrep.length === 0}
            title={toPrep.length ? `A planned parcel of ${orderList(toPrep)}` : undefined}
            onClick={() =>
              void run(
                () => newParcel(parcelRoute(plan.orders, toPrep), toPrep),
                `New planned parcel: ${toPrep.length} order(s), see it here and in Sent boxes`,
              )
            }
          >
            <PackagePlus size={16} />
            {toPrep.length
              ? `New parcel of the ${toPrep.length} to my prep`
              : "Nothing left to distribute"}
          </Button>
        </div>
        {places.length > 0 && (
          <div className={styles.kzPlaces}>
            <span className={styles.meta}>Still to distribute, to my prep:</span>
            {places.map(item => (
              <span key={item.place} className={`${styles.kzStage} ${PLACE_CLASS[item.place]}`}>
                {item.count} {PLACE_NAMES[item.place]}
              </span>
            ))}
          </div>
        )}
        {boxes.length > 0 ? (
          <div className={styles.kzBoxes}>
            {boxes.map(box => (
              <ParcelCard key={box.id} box={box} toPrep={toPrep} busy={busy} run={run} />
            ))}
          </div>
        ) : (
          <span className={styles.meta}>
            No parcel yet. One parcel for everything, or several: one now with what is at
            Alexander&apos;s, the rest later.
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
