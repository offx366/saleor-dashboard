import { useEffect, useState } from "react";

import { fetchCounts } from "./api";
import styles from "./SupportInbox.module.css";

const EVERY_MS = 5 * 60_000;

/** The sidebar's red number: tickets that need a reply (new + waiting for us). */
export const SupportInboxBadge = (): JSX.Element | null => {
  const [count, setCount] = useState<number | null>(null);

  useEffect(function loadTheCountEveryFiveMinutes() {
    let alive = true;
    const load = (): void => {
      fetchCounts()
        .then(({ counts }) => alive && setCount((counts.new ?? 0) + (counts.waiting_us ?? 0)))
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
    <span className={styles.badge} title={`${count} need a reply`} data-test-id="support-inbox-badge">
      {count > 99 ? "99+" : count}
    </span>
  );
};
