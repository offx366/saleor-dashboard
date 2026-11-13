import { customerSupportUrl, customerUrl } from "@dashboard/customers/urls";
import { productUrl } from "@dashboard/products/urls";
import { Button } from "@saleor/macaw-ui-next";
import { ExternalLink } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";

import { orderUrl } from "../../urls";
import {
  type AcceptGives,
  answerOffer,
  ApiError,
  type Economics,
  fetchQuote,
  type OfferAction,
  type OfferRow,
} from "./api";
import styles from "./Offers.module.css";
import {
  counterProblem,
  discount,
  formatAt,
  formatMoney,
  formatPct,
  formatWait,
  marginTone,
  outcomeText,
  SHOP_NAMES,
  STATUS_LABELS,
  suggestCounter,
  timeline,
} from "./utils";

interface Props {
  row: OfferRow;
  floor: number;
  target: number;
  acceptGives: AcceptGives;
  initialStep: OfferAction | null;
  nowMs: number;
  onClose: () => void;
  onAnswered: (row: OfferRow, message: string) => void;
  onStale: () => void;
}

const DONE: Record<OfferAction, string> = {
  accept: "Accepted",
  counter: "Counter offer sent",
  decline: "Declined",
};

const Money = ({
  econ,
  currency,
  floor,
  target,
}: {
  econ: Economics | null;
  currency: string;
  floor: number;
  target: number;
}) =>
  econ ? (
    <span className={styles[`tone_${marginTone(econ.margin, floor, target)}`]}>
      {formatMoney(econ.net, currency)} · {formatPct(econ.margin)}
    </span>
  ) : (
    <span className={styles.sub}>no cost known</span>
  );

export const OfferPanel = ({
  row,
  floor,
  target,
  acceptGives,
  initialStep,
  nowMs,
  onClose,
  onAnswered,
  onStale,
}: Props): JSX.Element => {
  const [step, setStep] = useState<OfferAction | null>(initialStep);
  const [counterText, setCounterText] = useState(() => suggestCounter(row)?.toFixed(2) ?? "");
  const [quote, setQuote] = useState<Economics | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const panel = useRef<HTMLElement>(null);
  const currency = row.currency;
  const counterPrice = counterText.trim() ? Number(counterText) : null;
  const problem = step === "counter" ? counterProblem(row, counterPrice) : null;

  useEffect(
    function startFreshForAnotherOffer() {
      setStep(initialStep);
      setCounterText(suggestCounter(row)?.toFixed(2) ?? "");
      setError(null);
      setDone(null);
      panel.current?.focus();
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [row.key, initialStep],
  );

  useEffect(
    function closeOnEscape() {
      const onKey = (event: KeyboardEvent): void => {
        if (event.key === "Escape" && !busy) {
          onClose();
        }
      };

      window.addEventListener("keydown", onKey);

      return () => window.removeEventListener("keydown", onKey);
    },
    [busy, onClose],
  );

  useEffect(
    function quoteTheCounterPrice() {
      setQuote(null);

      if (
        step !== "counter" ||
        counterPrice === null ||
        !Number.isFinite(counterPrice) ||
        counterPrice <= 0 ||
        !row.cost
      ) {
        return;
      }

      let alive = true;
      const timer = window.setTimeout(() => {
        fetchQuote(row.key, counterPrice)
          .then(econ => alive && setQuote(econ))
          .catch(() => alive && setQuote(null));
      }, 300);

      return () => {
        alive = false;
        window.clearTimeout(timer);
      };
    },
    [step, counterPrice, row.key, row.cost],
  );

  const events = useMemo(() => timeline(row), [row]);
  const wait = row.waitingSince
    ? Math.max(0, Math.floor((nowMs - Date.parse(row.waitingSince)) / 1000))
    : null;
  const off = discount(row);
  const lowAtOffer = row.atOffer && row.atOffer.margin < floor - 1e-9;
  const lowestAboveOurs =
    row.lowestPrice !== null && row.listPrice !== null && row.lowestPrice > row.listPrice;
  const chips: Array<{ label: string; value: number }> = [];

  if (row.lowestPrice !== null && row.counterMax !== null && row.lowestPrice <= row.counterMax) {
    chips.push({ label: `Lowest for ${formatPct(floor)}`, value: row.lowestPrice });
  }

  if (
    row.targetPrice !== null &&
    row.counterMax !== null &&
    row.targetPrice <= row.counterMax &&
    Math.abs(target - floor) > 1e-9
  ) {
    chips.push({ label: `${formatPct(target)} margin`, value: row.targetPrice });
  }

  if (row.buyerPrice !== null && row.listPrice !== null) {
    chips.push({
      label: "Halfway",
      value: Math.round(((row.buyerPrice + row.listPrice) / 2) * 100) / 100,
    });
  }

  if (row.counterMax !== null) {
    chips.push({ label: "Just under our price", value: row.counterMax });
  }

  const send = async (): Promise<void> => {
    if (!step || busy || (step === "counter" && problem)) {
      return;
    }

    setBusy(true);
    setError(null);

    try {
      const result = await answerOffer({
        key: row.key,
        action: step,
        price: step === "counter" ? (counterPrice ?? undefined) : undefined,
        revision: row.revision,
        floor,
      });
      const message = `${DONE[step]}${result.reopened ? " (reopened first)" : ""}. The customer's email and the Telegram message are on their way.`;

      setDone(message);
      setStep(null);
      onAnswered(result.offer, message);
    } catch (reason) {
      const status = reason instanceof ApiError ? reason.status : 0;

      setError(reason instanceof Error ? reason.message : String(reason));

      if (status === 409 || status === 504) {
        onStale();
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <aside
      className={styles.panel}
      aria-label="Offer"
      ref={panel}
      tabIndex={-1}
      data-test-id="offer-panel"
    >
      <div className={styles.panelHead}>
        {row.product.image ? (
          <img className={`${styles.thumb} ${styles.thumbLarge}`} src={row.product.image} alt="" />
        ) : (
          <span className={`${styles.thumb} ${styles.thumbLarge}`} />
        )}
        <div style={{ minWidth: 0 }}>
          <span className={`${styles.shop} ${styles[`shop_${row.shop}`]}`}>
            {SHOP_NAMES[row.shop]}
          </span>
          <h2 className={styles.panelTitle}>{row.product.name}</h2>
          <div className={styles.row}>
            {row.product.url && (
              <a className={styles.link} href={row.product.url} target="_blank" rel="noreferrer">
                On the site <ExternalLink size={12} />
              </a>
            )}
            {row.product.id && (
              <Link className={styles.link} to={productUrl(row.product.id)}>
                Product
              </Link>
            )}
            <span className={styles.sub}>
              {row.product.sku ? `SKU ${row.product.sku} · ` : ""}
              {row.product.grams >= 1000
                ? `${(row.product.grams / 1000).toFixed(1)} kg`
                : `${row.product.grams} g`}
              {row.product.gramsKnown ? "" : " (no weight, assumed)"}
            </span>
          </div>
        </div>
        <button
          type="button"
          className={styles.close}
          onClick={onClose}
          aria-label="Close"
          disabled={busy}
        >
          ×
        </button>
      </div>

      <div className={styles.panelBody}>
        <div className={styles.row}>
          <span className={`${styles.chip} ${styles[`st_${row.status}`]}`}>
            {STATUS_LABELS[row.status]}
          </span>
          {row.status === "declined" && row.declinedBy && (
            <span className={styles.sub}>by {row.declinedBy === "us" ? "us" : "the customer"}</span>
          )}
          {wait !== null && (row.status === "needs_reply" || row.status === "expired") && (
            <span className={styles.sub}>waiting {formatWait(wait)}</span>
          )}
          {row.legacy && <span className={styles.tag}>old system</span>}
          <span className={styles.spacer} />
          <span className={styles.sub}>since {formatAt(row.createdAt)}</span>
        </div>

        <div className={styles.row}>
          <div style={{ minWidth: 0 }}>
            <b>{row.customer.name || row.customer.email}</b>
            {row.customer.name && <div className={styles.sub}>{row.customer.email}</div>}
            <div className={styles.sub}>
              {row.customer.paidOrders
                ? `${row.customer.paidOrders} paid order${row.customer.paidOrders === 1 ? "" : "s"}`
                : "No paid orders yet"}
            </div>
          </div>
          <span className={styles.spacer} />
          {row.customer.id && (
            <Link className={styles.link} to={customerUrl(row.customer.id)}>
              Customer
            </Link>
          )}
          {row.customer.email && (
            <Link className={styles.link} to={customerSupportUrl(row.customer.email)}>
              Support inbox
            </Link>
          )}
        </div>

        <div className={styles.prices}>
          <div className={styles.price}>
            <span className={styles.sub}>They saw</span>
            <b>{formatMoney(row.listPrice, currency)}</b>
            {row.price !== null &&
              row.listPrice !== null &&
              Math.abs(row.price - row.listPrice) > 0.005 && (
                <span className={styles.sub}>now {formatMoney(row.price, currency)}</span>
              )}
          </div>
          <div className={styles.price}>
            <span className={styles.sub}>
              {row.botStatus === "buyer_countered" ? "Their counter" : "They offer"}
            </span>
            <b>{formatMoney(row.buyerPrice, currency)}</b>
            {off !== null && <span className={styles.sub}>−{formatPct(off)}</span>}
          </div>
          <div className={styles.price}>
            <span className={styles.sub}>
              {row.acceptedPrice ? "Agreed" : row.ourCounter ? "Our counter" : "Cost"}
            </span>
            <b>{formatMoney(row.acceptedPrice ?? row.ourCounter ?? row.cost, currency)}</b>
            {!row.acceptedPrice && !row.ourCounter && row.costSource && (
              <span className={styles.sub}>
                {row.costSource === "saleor" ? "Saleor cost" : `${row.costSource} trust`}
              </span>
            )}
          </div>
        </div>

        {done && <div className={styles.okBox}>{done}</div>}
        {error && <div className={styles.error}>{error}</div>}

        {row.canAct && (
          <section className={styles.box} aria-label="Answer">
            <h3 className={styles.boxTitle}>
              {row.reopen ? `Expired ${formatAt(row.expiresAt)} with no answer` : "Answer"}
            </h3>
            {lowAtOffer && (
              <div className={styles.lowBox}>
                At {formatMoney(row.buyerPrice, currency)} the margin is{" "}
                {formatPct(row.atOffer?.margin)}, under your {formatPct(floor)}.{" "}
                {row.lowestPrice !== null &&
                  (lowestAboveOurs
                    ? `Even our price gives ${formatPct(row.atPrice?.margin)}: ${formatPct(floor)} starts at ${formatMoney(row.lowestPrice, currency)}.`
                    : `${formatPct(floor)} starts at ${formatMoney(row.lowestPrice, currency)}.`)}
              </div>
            )}
            {row.atOffer && !lowAtOffer && (
              <div className={styles.okBox}>
                {formatMoney(row.buyerPrice, currency)} keeps {formatPct(row.atOffer.margin)} (
                {formatMoney(row.atOffer.net, currency)} net). Fine to accept.
              </div>
            )}
            {!row.atOffer && (
              <div className={styles.warnBox}>No cost known for this item, so no margin.</div>
            )}
            {row.buyerPrice !== null && row.price !== null && row.buyerPrice >= row.price && (
              <div className={styles.warnBox}>
                Our price is now {formatMoney(row.price, currency)}, not above their offer. They can
                buy it at that price.
              </div>
            )}

            <div className={styles.row}>
              <Button
                variant={step === "accept" ? "primary" : "secondary"}
                disabled={busy}
                onClick={() => setStep("accept")}
              >
                Accept {formatMoney(row.buyerPrice, currency)}
              </Button>
              <Button
                variant={step === "counter" ? "primary" : "secondary"}
                disabled={busy || row.countersLeft === 0}
                onClick={() => setStep("counter")}
              >
                Counter…
              </Button>
              <Button
                variant={step === "decline" ? "primary" : "secondary"}
                disabled={busy}
                onClick={() => setStep("decline")}
              >
                Decline
              </Button>
            </div>

            {step === "counter" && (
              <>
                <div className={styles.counter}>
                  <label className={styles.sub} htmlFor="offer-counter-price">
                    Our price
                  </label>
                  <input
                    id="offer-counter-price"
                    className={`${styles.input} ${styles.counterInput}`}
                    type="number"
                    min="0.01"
                    step="0.01"
                    inputMode="decimal"
                    value={counterText}
                    onChange={event => setCounterText(event.target.value)}
                  />
                  {quote ? (
                    <Money econ={quote} currency={currency} floor={floor} target={target} />
                  ) : row.cost && counterPrice ? (
                    <span className={styles.sub}>…</span>
                  ) : null}
                </div>
                <div className={styles.chips}>
                  {chips.map(chip => (
                    <button
                      key={chip.label}
                      type="button"
                      className={styles.chipButton}
                      onClick={() => setCounterText(chip.value.toFixed(2))}
                    >
                      {chip.label} {formatMoney(chip.value, currency)}
                    </button>
                  ))}
                </div>
                {problem && counterText.trim() && <div className={styles.warnBox}>{problem}</div>}
              </>
            )}

            {step && (
              <>
                <ul className={styles.outcome}>
                  {outcomeText(row, step, counterPrice, acceptGives).map(line => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
                <div className={styles.row}>
                  <Button
                    variant={step === "decline" ? "error" : "primary"}
                    disabled={busy || Boolean(problem)}
                    onClick={() => void send()}
                    data-test-id="offer-send"
                  >
                    {busy
                      ? "Sending…"
                      : step === "accept"
                        ? "Accept and email the customer"
                        : step === "counter"
                          ? `Send counter ${counterPrice ? formatMoney(counterPrice, currency) : ""}`
                          : "Decline and email the customer"}
                  </Button>
                  <Button variant="tertiary" disabled={busy} onClick={() => setStep(null)}>
                    Cancel
                  </Button>
                </div>
              </>
            )}
          </section>
        )}

        {!row.canAct && row.legacy && (
          <div className={styles.warnBox}>
            Made in the old offer system (June–August). Kept for history; the bot cannot answer it
            any more.
          </div>
        )}
        {row.status === "accepted" && (
          <div className={styles.warnBox}>
            Agreed at {formatMoney(row.acceptedPrice, currency)}
            {row.acceptedUntil ? `, valid until ${formatAt(row.acceptedUntil)}` : ""}. No paid order
            of this item from this customer yet.
            {row.voucherError ? ` Coupon problem: ${row.voucherError}` : ""}
          </div>
        )}

        {row.order && (
          <div className={row.order.state === "paid" ? styles.okBox : styles.warnBox}>
            {row.order.state === "paid"
              ? "Bought"
              : row.order.state === "cancelled"
                ? "Ordered, then cancelled"
                : "Ordered, not paid"}
            :{" "}
            <Link className={styles.link} to={orderUrl(row.order.id)}>
              #{row.order.number}
            </Link>
            {row.order.unitPrice !== null && ` at ${formatMoney(row.order.unitPrice, currency)}`}
            {row.order.voucher ? ` with ${row.order.voucher}` : ""}
            {row.status !== "bought" && row.order.state === "paid"
              ? " (at our price, not through the offer)"
              : ""}
          </div>
        )}

        <section className={styles.box} aria-label="Money">
          <h3 className={styles.boxTitle}>Money per unit, shipped to the US</h3>
          {row.atOffer ? (
            <>
              <div className={styles.kv}>
                <span>Their price</span>
                <span>{formatMoney(row.atOffer.price, currency)}</span>
                <span>Payment fees 8.52%</span>
                <span>−{formatMoney(row.atOffer.fee, currency)}</span>
                <span>
                  Cost
                  {row.costSource
                    ? ` (${row.costSource === "saleor" ? "Saleor" : `${row.costSource} trust`})`
                    : ""}
                </span>
                <span>−{formatMoney(row.atOffer.cost, currency)}</span>
                <span>
                  Parcel not covered by shipping
                  <span className={styles.sub}>
                    {" "}
                    (parcel {formatMoney(row.atOffer.parcel, currency)}, they pay{" "}
                    {row.atOffer.shippingPaid
                      ? formatMoney(row.atOffer.shippingPaid, currency)
                      : "free shipping"}
                    )
                  </span>
                </span>
                <span>−{formatMoney(row.atOffer.parcelUncovered, currency)}</span>
                <span className={styles.kvTotal}>Net</span>
                <span className={styles.kvTotal}>
                  <Money econ={row.atOffer} currency={currency} floor={floor} target={target} />
                </span>
              </div>
              <div className={styles.sub}>
                At our price {formatMoney(row.price, currency)}:{" "}
                <Money econ={row.atPrice} currency={currency} floor={floor} target={target} />.
                Lowest price for {formatPct(floor)}: {formatMoney(row.lowestPrice, currency)}; for{" "}
                {formatPct(target)}: {formatMoney(row.targetPrice, currency)}.
              </div>
            </>
          ) : (
            <span className={styles.sub}>
              No cost known for this item, so margin cannot be shown.
            </span>
          )}
        </section>

        <section className={styles.box} aria-label="History">
          <h3 className={styles.boxTitle}>History</h3>
          <div className={styles.timeline}>
            {events.map((event, index) => (
              <div key={`${event.at}-${index}`} className={styles.timelineRow}>
                <span className={styles.sub}>{formatAt(event.at)}</span>
                <span>
                  <span className={styles[`who_${event.who}`]}>{event.label}</span>
                  {event.amount !== null ? ` ${formatMoney(event.amount, currency)}` : ""}
                  {event.via && <span className={styles.sub}> · {event.via}</span>}
                </span>
              </div>
            ))}
          </div>
        </section>
      </div>
    </aside>
  );
};
