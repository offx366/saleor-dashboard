import { Skeleton } from "@saleor/macaw-ui-next";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";

import { customerUrl } from "../../urls";
import { fetchJunkAccounts, type JunkAccount } from "./api";
import styles from "./SupportInbox.module.css";

const REASONS: Record<string, string> = {
  "keyboard mash": "Random letters",
  "digits only": "Only digits",
  "test address": "Test address",
  "owner test": "Your test account",
};

/** Saleor registrations that look like junk or tests: flagged here only, nothing is deleted. */
export const JunkAccounts = (): JSX.Element => {
  const [accounts, setAccounts] = useState<JunkAccount[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(function loadTheJunkAccounts() {
    fetchJunkAccounts()
      .then(setAccounts)
      .catch(reason => setError(reason instanceof Error ? reason.message : String(reason)));
  }, []);

  if (error) {
    return <div className={styles.error}>Could not load the accounts: {error}</div>;
  }

  if (!accounts) {
    return <Skeleton />;
  }

  const junk = accounts.filter(account => !account.test);
  const tests = accounts.filter(account => account.test);

  return (
    <>
      <div className={styles.hint}>
        {junk.length} junk and {tests.length} test registrations, all without orders. They stay in Customers;
        nothing is deleted. Their emails and chats go straight to Spam. Accounts with a real name and no orders are
        not flagged: those are real visitors.
      </div>
      <div className={styles.tableWrap}>
        <table className={styles.table} style={{ minWidth: 640 }}>
          <thead>
            <tr>
              <th>Account</th>
              <th>Why</th>
              <th>Orders</th>
              <th>Registered</th>
            </tr>
          </thead>
          <tbody>
            {[...junk, ...tests].map(account => (
              <tr key={account.id}>
                <td>
                  <Link to={customerUrl(account.id)} className={styles.mono}>
                    {account.email}
                  </Link>
                </td>
                <td>
                  <span className={`${styles.chip} ${account.test ? styles.st_waiting_customer : styles.st_spam}`}>
                    {REASONS[account.reason] ?? account.reason}
                  </span>
                </td>
                <td>{account.orders}</td>
                <td className={styles.sub}>{account.joinedAt ? account.joinedAt.slice(0, 10) : "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
};
