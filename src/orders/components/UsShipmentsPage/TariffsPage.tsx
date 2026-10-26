import { Button, Skeleton } from "@saleor/macaw-ui-next";
import { Plus, RotateCcw, X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";

import {
  fetchTariffs,
  saveTariffs,
  type TariffField,
  type Tariffs,
  type TariffValue,
} from "./api";
import { type Draft, parseDraft, toDraft } from "./tariffDraft";
import styles from "./UsShipmentsPage.module.css";

const same = (a: TariffValue, b: TariffValue): boolean => JSON.stringify(a) === JSON.stringify(b);

const show = (value: TariffValue | null, unit: string): string => {
  if (value === null) {
    return "—";
  }

  return Array.isArray(value)
    ? value.map(([limit, price]) => `${limit}→${price}`).join(", ")
    : `${value} ${unit}`;
};

interface FieldProps {
  field: TariffField;
  draft: Draft | undefined;
  onChange: (draft: Draft) => void;
}

const FieldEditor = ({ field, draft, onChange }: FieldProps): JSX.Element => {
  const current = draft ?? toDraft(field.value);
  const parsed = parseDraft(current);
  const dirty = draft !== undefined && (parsed.value === undefined || !same(parsed.value, field.value));
  const differsFromDefault = parsed.value !== undefined ? !same(parsed.value, field.default) : field.changed;

  return (
    <div className={`${styles.tariffField} ${dirty ? styles.tariffDirty : ""}`}>
      <div className={styles.tariffLabel}>
        <b>{field.label}</b>
        {field.help && <div className={styles.hint}>{field.help}</div>}
        {differsFromDefault && (
          <div className={styles.hint}>
            default {show(field.default, field.unit)}
            {field.updatedBy && !dirty ? ` · changed by ${field.updatedBy}` : ""}{" "}
            <button type="button" className={styles.linkButton} onClick={() => onChange(toDraft(field.default))}>
              <RotateCcw size={12} /> default
            </button>
          </div>
        )}
      </div>
      {Array.isArray(current) ? (
        <div className={styles.tariffTable}>
          <div className={styles.tariffRow}>
            <span className={styles.hint}>{field.columns?.[0] ?? "up to"}</span>
            <span className={styles.hint}>{field.columns?.[1] ?? field.unit}</span>
            <span />
          </div>
          {current.map(([limit, price], index) => (
            <div key={index} className={styles.tariffRow}>
              <input
                className={styles.select}
                inputMode="decimal"
                aria-label={`${field.label}: ${field.columns?.[0] ?? "up to"}, row ${index + 1}`}
                value={limit}
                onChange={event =>
                  onChange(current.map((row, i) => (i === index ? [event.target.value, row[1]] : row)))
                }
              />
              <input
                className={styles.select}
                inputMode="decimal"
                aria-label={`${field.label}: price, row ${index + 1}`}
                value={price}
                onChange={event =>
                  onChange(current.map((row, i) => (i === index ? [row[0], event.target.value] : row)))
                }
              />
              <button
                type="button"
                className={styles.iconButton}
                aria-label={`Remove row ${index + 1}`}
                onClick={() => onChange(current.filter((_, i) => i !== index))}
              >
                <X size={14} />
              </button>
            </div>
          ))}
          <button
            type="button"
            className={styles.linkButton}
            onClick={() => onChange([...current, ["", ""]])}
          >
            <Plus size={14} /> row
          </button>
        </div>
      ) : (
        <span className={styles.weighRow}>
          <input
            className={`${styles.select} ${styles.tariffInput}`}
            inputMode="decimal"
            aria-label={field.label}
            value={current}
            onChange={event => onChange(event.target.value)}
          />
          <span className={styles.meta}>{field.unit}</span>
        </span>
      )}
      {parsed.error && <div className={styles.warn}>{parsed.error}</div>}
    </div>
  );
};

/** Every tariff of the US routes: how each price is formed, with the owner's own numbers. */
export const TariffsPage = ({ onSaved }: { onSaved: () => void }): JSX.Element => {
  const [tariffs, setTariffs] = useState<Tariffs | null>(null);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const load = useCallback(async () => {
    try {
      setTariffs(await fetchTariffs());
    } catch (error) {
      setMessage({ ok: false, text: error instanceof Error ? error.message : String(error) });
    }
  }, []);

  useEffect(
    function loadTariffs() {
      void load();
    },
    [load],
  );

  const fields = tariffs ? tariffs.groups.flatMap(group => group.fields) : [];
  const changes = fields.flatMap(field => {
    const draft = drafts[field.key];

    if (draft === undefined) {
      return [];
    }

    const parsed = parseDraft(draft);

    return parsed.value === undefined || same(parsed.value, field.value) ? [] : [{ field, value: parsed.value }];
  });
  const invalid = fields.some(field => drafts[field.key] !== undefined && parseDraft(drafts[field.key]).error);

  const save = async (): Promise<void> => {
    setBusy(true);
    setMessage(null);

    try {
      const result = await saveTariffs(
        Object.fromEntries(
          changes.map(({ field, value }) => [field.key, same(value, field.default) ? null : value]),
        ),
      );

      setTariffs(result.tariffs);
      setDrafts({});
      setMessage({
        ok: true,
        text: `Saved ${result.changed ?? changes.length} change(s). Open orders' postage and margins follow in a minute.`,
      });
      onSaved();
    } catch (error) {
      setMessage({ ok: false, text: error instanceof Error ? error.message : String(error) });
    } finally {
      setBusy(false);
    }
  };

  if (!tariffs) {
    return message ? <div className={styles.error}>{message.text}</div> : <Skeleton />;
  }

  return (
    <div className={styles.tariffs}>
      <div className={styles.help}>
        <div>
          Every number the US routes are priced with. Change one and save: the boxes, the auto-distribution and
          every open order&apos;s postage and margin use it from then on. Sent boxes keep the cost they were sent
          with.
        </div>
        {tariffs.bynPerUsd && (
          <div className={styles.hint}>
            BYN per USD: {tariffs.bynPerUsd} (National Bank rate, read every day; not editable here).
          </div>
        )}
      </div>

      {message && <div className={message.ok ? styles.ok : styles.error}>{message.text}</div>}

      {(changes.length > 0 || invalid) && (
        <div className={styles.tariffSaveBar}>
          <b>{changes.length} unsaved change(s)</b>
          {invalid && <span className={styles.warn}>Fix the fields marked in red first.</span>}
          <span className={styles.spacer} />
          <Button variant="secondary" disabled={busy} onClick={() => setDrafts({})}>
            Discard
          </Button>
          <Button disabled={busy || invalid || changes.length === 0} onClick={() => void save()}>
            Save changes
          </Button>
        </div>
      )}

      {tariffs.groups.map(group => (
        <section key={group.id} className={styles.tariffGroup}>
          <h3 className={styles.tariffGroupTitle}>{group.title}</h3>
          <div className={styles.tariffFormula}>{group.formula}</div>
          <div className={styles.tariffFields}>
            {group.fields.map(field => (
              <FieldEditor
                key={field.key}
                field={field}
                draft={drafts[field.key]}
                onChange={draft => setDrafts(current => ({ ...current, [field.key]: draft }))}
              />
            ))}
          </div>
        </section>
      ))}

      {tariffs.history.length > 0 && (
        <section className={styles.tariffGroup}>
          <h3 className={styles.tariffGroupTitle}>Recent changes</h3>
          <table className={styles.breakdownTable}>
            <tbody>
              {tariffs.history.map((change, index) => (
                <tr key={`${change.key}-${change.at}-${index}`}>
                  <td>
                    {change.label}
                    <div className={styles.breakdownDetail}>
                      {new Date(change.at).toLocaleString("en-GB")} · {change.by ?? "—"}
                    </div>
                  </td>
                  <td className={styles.breakdownUsd}>
                    {show(change.old, "")} → <b>{show(change.new, "")}</b>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </div>
  );
};
