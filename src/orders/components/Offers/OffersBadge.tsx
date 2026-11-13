import { useEffect, useState } from "react";

import { fetchCounts } from "./api";
import styles from "./Offers.module.css";

const EVERY_MS = 5 * 60_000;

/** The sidebar's red number: offers of both shops waiting for our answer. */
export const OffersBadge = (): JSX.Element | null => {
  const [count, setCount] = useState<number | null>(null);

  useEffect(function loadTheCountEveryFiveMinutes() {
    let alive = true;
    const load = (): void => {
      fetchCounts()
        .then(({ needsReply }) => alive && setCount(needsReply.all ?? 0))
        .catch(() => alive && setCount(null));
    };

    load();

    const timer = window.setInterval(load, EVERY_MS);

    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, []);

  if (!count) {
    return null;
  }

  return (
    <span
      className={styles.badge}
      title={`${count} offers need a reply`}
      data-test-id="offers-badge"
    >
      {count > 99 ? "99+" : count}
    </span>
  );
};
