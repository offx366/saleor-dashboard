import { type Dest, type DestinationQuote } from "./api";
import styles from "./UsShipmentsPage.module.css";
import { usd } from "./utils";

export const destinationLabels: Record<Dest, string> = { prep: "Via US prep", direct: "Direct to buyer" };

export const DestinationComparison = ({
  quote,
  recorded = false,
  showDecision = true,
}: {
  quote: DestinationQuote;
  recorded?: boolean;
  showDecision?: boolean;
}) => {
  const selected = quote[quote.selected];
  const other = quote[quote.selected === "prep" ? "direct" : "prep"];
  const difference =
    selected.boxTotal == null || other.boxTotal == null
      ? null
      : Math.round((other.boxTotal - selected.boxTotal) * 100) / 100;
  const mode = recorded
    ? "Recorded route"
    : quote.automatic === undefined
      ? "Selected"
      : quote.automatic
        ? "Auto"
        : "Manual";

  return (
    <div className={styles.routeEstimate}>
      {showDecision && <strong className={styles.routeDecision}>
        {mode} · {destinationLabels[quote.selected]}
      </strong>}
      {!recorded && quote.directTolerance !== undefined && (
        <small>
          UK Auto prefers direct when the order’s margin drops by at most{" "}
          {Math.round(quote.directTolerance * 100)} percentage points and the box stays within the same budget.
        </small>
      )}
      {difference !== null && (
        <small>
          {difference === 0
            ? "Same estimated box total either way"
            : `This route costs ${usd(Math.abs(difference))} ${difference > 0 ? "less" : "more"} for the whole box`}
        </small>
      )}
      {!recorded && quote.directEnabled === false && (
        <small>Direct shipping is disabled in Auto for this route.</small>
      )}
      <table
        className={styles.destinationTable}
        aria-label="Estimated delivery costs and order profit"
      >
        <thead>
          <tr>
            <th>Route</th>
            <th>Shipping</th>
            <th>Profit</th>
            <th>Margin</th>
          </tr>
        </thead>
        <tbody>
          {(["prep", "direct"] as Dest[]).map(dest => {
            const price = quote[dest];

            return (
              <tr key={dest} data-selected={quote.selected === dest}>
                <th scope="row">
                  {quote.selected === dest && <span aria-label="Selected route">✓ </span>}
                  {destinationLabels[dest]}
                </th>
                <td>{usd(price.postage)}</td>
                <td>{price.net == null ? "Pending" : usd(price.net)}</td>
                <td>{price.margin == null ? "—" : `${(price.margin * 100).toFixed(1)}%`}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
};
