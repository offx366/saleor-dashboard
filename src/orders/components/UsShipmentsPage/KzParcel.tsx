import { Button, Input } from "@saleor/macaw-ui-next";
import { Boxes, CornerUpLeft, Package, PackagePlus, Trophy } from "lucide-react";
import { useState } from "react";

import {
  changeShipment,
  createShipment,
  type KzBox,
  type KzPlan,
  type KzWay,
  setDest,
  updateOrder,
} from "./api";
import { type Run } from "./types";
import styles from "./UsShipmentsPage.module.css";
import {
  kg,
  KZ_PLACES,
  type KzPlace,
  marginTone,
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

/** A Kazakhstan box packed in Minsk or at Alexander's: what one parcel with the open orders saves, and the button
 * that puts the ones there into it. */
const JoinBox = ({ box, busy, run }: { box: KzBox; busy: boolean; run: Run }): JSX.Element => {
  const inMinsk = box.status === "sent";
  const there = inMinsk ? "in hand" : "at Alexander's";
  const list = box.addable.map(number => `#${number}`).join(", ");

  return (
    <div className={styles.kzJoin}>
      <div className={styles.kzJoinHead}>
        <Boxes size={16} />
        <b>Box #{box.id}</b>
        {box.note && <span className={styles.kzJoinNote}>{box.note}</span>}
        <span className={styles.meta}>
          {box.orders} order{box.orders === 1 ? "" : "s"}
          {box.grams ? ` · ${kg(box.grams)}` : ""} ·{" "}
          {inMinsk ? "packed in Minsk" : "at Alexander's"}
        </span>
      </div>
      {box.joinSavingUsd >= 3 && (
        <span>
          {inMinsk
            ? "Put these orders in it before it leaves"
            : "If its parcel to the US has not left yet, ask Alexander to hold it"}
          : one parcel instead of two saves{" "}
          <b className={styles.kzSave}>{usd(box.joinSavingUsd)}</b>.
        </span>
      )}
      <div className={styles.kzJoinFoot}>
        <Button
          variant="secondary"
          size="small"
          disabled={busy || box.addable.length === 0}
          title={list ? `Puts ${list} into Box #${box.id}; the box is priced again` : undefined}
          onClick={() =>
            void run(
              () => changeShipment(box.id, { add: box.addable }),
              `Box #${box.id}: ${list} put in`,
            )
          }
        >
          <PackagePlus size={15} />
          {box.addable.length > 0
            ? `Put ${box.addable.length > 4 ? `the ${box.addable.length} ${there}` : list} into Box #${box.id}`
            : `Put into Box #${box.id}`}
        </Button>
        {box.addable.length === 0 && (
          <span className={styles.meta}>
            Nothing {there} yet: orders go in once{" "}
            {inMinsk ? "they are in hand" : "Alexander has them"}.
          </span>
        )}
      </div>
    </div>
  );
};

/** Alexander sends a parcel of what he has collected when no box is there to join. */
const NewParcel = ({
  numbers,
  busy,
  run,
}: {
  numbers: number[];
  busy: boolean;
  run: Run;
}): JSX.Element => {
  const [open, setOpen] = useState(false);
  const [tracking, setTracking] = useState("");
  const list = numbers.map(number => `#${number}`).join(", ");
  const record = async (): Promise<void> => {
    const done = await run(
      () =>
        createShipment({
          route: "KZ_mp",
          orderNumbers: numbers,
          tracking,
          note: "Alexander's parcel",
          status: "at_hub",
        }),
      `Alexander's parcel recorded: ${list}`,
    );

    if (done) {
      setOpen(false);
      setTracking("");
    }
  };

  return (
    <div className={styles.kzJoin}>
      <div className={styles.kzJoinFoot}>
        <Button
          variant="secondary"
          size="small"
          disabled={busy}
          onClick={() => setOpen(value => !value)}
        >
          <Package size={15} />
          {`Record a new parcel of the ${numbers.length} at Alexander's…`}
        </Button>
        <span className={styles.meta}>{list}</span>
      </div>
      {open && (
        <div className={styles.sendForm}>
          <Input
            name="kz-parcel-tracking"
            label="Kazpost tracking (optional)"
            value={tracking}
            maxLength={100}
            onChange={event => setTracking(event.target.value)}
          />
          <Button disabled={busy} onClick={() => void record()}>
            Record the parcel ({numbers.length} order{numbers.length === 1 ? "" : "s"})
          </Button>
        </div>
      )}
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

/** Alexander's consolidated parcel to the owner's US prep: where its orders are, the boxes it can join, how to
 * record it, and what every other way of sending them would cost. */
export const KzParcel = ({ plan, busy, run }: PartProps): JSX.Element => {
  const inParcel = plan.orders.filter(row => row.dest === "prep");
  const places = KZ_PLACES.map(place => ({
    place,
    count: inParcel.filter(row => placeOf(row) === place).length,
  })).filter(item => item.count > 0);
  const kazpost = plan.prep.items.find(item => /^Kazpost/.test(item.label));
  const boxes = plan.boxes ?? [];
  const atAlexander = plan.orders
    .filter(row => row.route === "KZ_mp" && row.status === "ready")
    .map(row => row.number);
  const allThere = inParcel.length > 0 && inParcel.every(row => placeOf(row) === "alexander");

  return (
    <>
      <div className={styles.kzParcel}>
        <div className={styles.kzParcelMain}>
          <div className={styles.kzParcelHead}>
            <span className={styles.kzSideIconPrep}>
              <Package size={20} />
            </span>
            <div className={styles.kzColumnTitle}>
              <div className={styles.laneTitle}>
                Consolidated parcel to my US prep
                <span className={styles.count}>{plan.prep.orders}</span>
              </div>
              <span className={styles.meta}>
                {kazpost
                  ? `${kazpost.label} · ${kazpost.detail} · ${usd(plan.prep.costUsd)} with the prep and the USPS labels`
                  : "Nothing in it: every order goes straight"}
              </span>
            </div>
          </div>
          {places.length > 0 && (
            <div className={styles.kzPlaces}>
              {places.map(item => (
                <span key={item.place} className={`${styles.kzStage} ${PLACE_CLASS[item.place]}`}>
                  {item.count} {PLACE_NAMES[item.place]}
                </span>
              ))}
              <span className={styles.meta}>
                {allThere
                  ? "everything is at Alexander's: the parcel can leave"
                  : "it leaves once the goods are at Alexander's"}
              </span>
            </div>
          )}
          {boxes.map(box => (
            <JoinBox key={box.id} box={box} busy={busy} run={run} />
          ))}
          {atAlexander.length > 0 && <NewParcel numbers={atAlexander} busy={busy} run={run} />}
          {boxes.length === 0 && atAlexander.length === 0 && (
            <span className={styles.meta}>
              Record the parcel here once Alexander has the goods: nothing at his place yet.
            </span>
          )}
        </div>
        <Ways plan={plan} busy={busy} run={run} />
      </div>
      <Moved plan={plan} busy={busy} run={run} />
    </>
  );
};
