import { type Dest, type DestinationQuote } from "./api";
import styles from "./UsShipmentsPage.module.css";
import { usd } from "./utils";

export const DestinationComparison = ({ quote }: { quote: DestinationQuote }) => (
  <table className={styles.destinationTable} aria-label="Estimated delivery costs and order profit">
    <thead>
      <tr><th>Route</th><th>Shipping</th><th>Profit</th><th>Margin</th></tr>
    </thead>
    <tbody>
      {(["prep", "direct"] as Dest[]).map(dest => {
        const price = quote[dest];

        return (
          <tr key={dest} data-selected={quote.selected === dest}>
            <th scope="row">
              {quote.selected === dest && <span aria-label="Selected route">✓ </span>}
              {dest === "prep" ? "Via US prep" : "Direct to buyer"}
            </th>
            <td>{usd(price.postage)}</td>
            <td>{price.net == null ? "Pending" : usd(price.net)}</td>
            <td>{price.margin == null ? "—" : `${(price.margin * 100).toFixed(1)}%`}</td>
          </tr>
        );
      })}
    </tbody>
  </table>
);
