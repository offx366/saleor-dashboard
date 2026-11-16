import { WindowTitle } from "@dashboard/components/WindowTitle";
import { orderUsShipmentsUrl } from "@dashboard/orders/urls";
import { Button } from "@saleor/macaw-ui-next";
import { useCallback, useEffect, useRef, useState } from "react";
import { FormattedMessage, useIntl } from "react-intl";
import { Link, Prompt } from "react-router-dom";

import { type Draft, type DraftForm, loadDraft, type Party, saveDraft } from "./api";
import styles from "./ZonosDraft.module.css";

const partyLabels: Record<keyof Party, { id: string; defaultMessage: string }> = {
  firstName: { id: "zd.firstName", defaultMessage: "Имя" },
  lastName: { id: "zd.lastName", defaultMessage: "Фамилия" },
  companyName: { id: "zd.company", defaultMessage: "Компания" },
  email: { id: "zd.email", defaultMessage: "Email" },
  phone: { id: "zd.phone", defaultMessage: "Телефон" },
  line1: { id: "zd.line1", defaultMessage: "Улица, дом" },
  line2: { id: "zd.line2", defaultMessage: "Квартира / дополнение" },
  locality: { id: "zd.city", defaultMessage: "Город" },
  administrativeAreaCode: { id: "zd.region", defaultMessage: "Регион / штат" },
  postalCode: { id: "zd.postal", defaultMessage: "Индекс" },
  countryCode: { id: "zd.country", defaultMessage: "Код страны (KZ, US…)" },
};

const partyKeys: Array<keyof Party> = [
  "firstName",
  "lastName",
  "companyName",
  "countryCode",
  "postalCode",
  "administrativeAreaCode",
  "locality",
  "line1",
  "line2",
  "phone",
  "email",
];

export const ZonosAddressFields = ({
  value,
  onChange,
}: {
  value: Party;
  onChange: (value: Party) => void;
}): JSX.Element => (
  <div className={styles.grid}>
    {partyKeys.map(key => (
      <label className={styles.field} key={key}>
        <FormattedMessage {...partyLabels[key]} />
        <input
          className={styles.input}
          value={value[key]}
          maxLength={key === "countryCode" ? 2 : 200}
          onChange={event =>
            onChange({
              ...value,
              [key]: key === "countryCode" ? event.target.value.toUpperCase() : event.target.value,
            })
          }
        />
      </label>
    ))}
  </div>
);

export const ZonosDraftPage = ({ orderNumber }: { orderNumber: string }): JSX.Element => {
  const intl = useIntl();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [form, setForm] = useState<DraftForm | null>(null);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const savingRef = useRef(false);
  const mounted = useRef(true);
  const generation = useRef(0);

  useEffect(
    function loadOrderDraft() {
      let active = true;

      mounted.current = true;
      generation.current += 1;
      savingRef.current = false;
      setSaving(false);
      setDraft(null);
      setForm(null);
      setDirty(false);
      setError("");
      void loadDraft(Number(orderNumber))
        .then(data => {
          if (active) {
            setDraft(data);
            setForm(data.form);
          }
        })
        .catch((cause: Error) => {
          if (active) {
            setError(cause.message);
          }
        });

      return () => {
        active = false;
        mounted.current = false;
        generation.current += 1;
      };
    },
    [orderNumber],
  );

  const change = (next: DraftForm): void => {
    setForm(next);
    setDirty(true);
    setError("");
  };

  const save = useCallback(async (): Promise<void> => {
    if (!draft || !form || savingRef.current || draft.sourceChanged) {
      return;
    }

    savingRef.current = true;

    const savingGeneration = generation.current;

    setSaving(true);
    setError("");

    try {
      const result = await saveDraft(draft, form);

      if (mounted.current && generation.current === savingGeneration) {
        setDraft({ ...draft, ...result, form });
        setDirty(false);
      }
    } catch (cause) {
      if (mounted.current && generation.current === savingGeneration) {
        setError(cause instanceof Error ? cause.message : String(cause));
      }
    } finally {
      if (mounted.current && generation.current === savingGeneration) {
        savingRef.current = false;
        setSaving(false);
      }
    }
  }, [draft, form]);

  useEffect(
    function autosaveDraft() {
      if (!dirty || saving || error) {
        return;
      }

      const timer = window.setTimeout(() => {
        void save();
      }, 900);

      return () => window.clearTimeout(timer);
    },
    [dirty, saving, error, save],
  );

  useEffect(
    function protectUnsavedDraft() {
      const beforeUnload = (event: BeforeUnloadEvent): void => {
        if (dirty || saving) {
          event.preventDefault();
          event.returnValue = "";
        }
      };

      window.addEventListener("beforeunload", beforeUnload);

      return () => window.removeEventListener("beforeunload", beforeUnload);
    },
    [dirty, saving],
  );

  const copyLink = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
    } catch {
      setError(
        intl.formatMessage({
          id: "0xRrgp",
          defaultMessage: "Скопируйте адрес из строки браузера.",
        }),
      );
    }
  };

  return (
    <main className={styles.page}>
      <WindowTitle title={`Zonos · #${orderNumber}`} />
      <Prompt
        when={dirty || saving}
        message={intl.formatMessage({
          id: "oRujcI",
          defaultMessage: "Изменения ещё не сохранены. Покинуть страницу?",
        })}
      />
      <Link to={orderUsShipmentsUrl()}>← US shipments</Link>
      <div className={styles.header}>
        <h1>
          <FormattedMessage
            id="fbacmj"
            defaultMessage="Подготовка Zonos · #{number}"
            values={{ number: orderNumber }}
          />
        </h1>
        <div className={styles.actions}>
          <a href="https://dashboard.zonosprepay.com/en/orders" target="_blank" rel="noreferrer">
            <FormattedMessage defaultMessage="Открыть Zonos" id="1oY5Rw" />
          </a>
          <Button
            variant="secondary"
            onClick={() => {
              void copyLink();
            }}
          >
            {copied ? (
              <FormattedMessage id="jJ7voZ" defaultMessage="Ссылка скопирована" />
            ) : (
              <FormattedMessage id="F1Zven" defaultMessage="Скопировать ссылку" />
            )}
          </Button>
          <Button
            disabled={!form || saving || draft?.sourceChanged}
            onClick={() => {
              void save();
            }}
          >
            <FormattedMessage id="SMzCPW" defaultMessage="Сохранить" />
          </Button>
        </div>
      </div>
      <p className={styles.note}>
        <FormattedMessage
          id="tHuMkL"
          defaultMessage="Форма сохраняется в вашей админке. Сохранение не отправляет декларацию в Zonos и не запускает оплату."
        />
      </p>
      <div className={styles.status} role="status">
        {saving ? (
          <FormattedMessage id="E1j2xY" defaultMessage="Сохранение…" />
        ) : dirty ? (
          <FormattedMessage id="ExUX6v" defaultMessage="Есть несохранённые изменения" />
        ) : draft?.updatedAt ? (
          <FormattedMessage
            id="DM4KBS"
            defaultMessage="Сохранено: {time}"
            values={{ time: new Date(draft.updatedAt).toLocaleString() }}
          />
        ) : (
          <FormattedMessage id="XSIPSD" defaultMessage="Ещё не сохранено" />
        )}
      </div>
      {error && (
        <p role="alert" className={styles.error}>
          {error}
        </p>
      )}
      {draft?.sourceChanged && (
        <p role="alert" className={styles.error}>
          <FormattedMessage
            id="N1aP3U"
            defaultMessage="Исходный заказ изменился после сохранения формы. Перед продолжением нужна сверка данных."
          />
        </p>
      )}
      {!draft && !error && (
        <p>
          <FormattedMessage id="NFLbuG" defaultMessage="Загрузка заказа…" />
        </p>
      )}
      {draft && form && (
        <fieldset className={styles.fieldset} disabled={saving || draft.sourceChanged}>
          <section className={styles.card}>
            <h2>
              <FormattedMessage id="+ISY2u" defaultMessage="Получатель" />
            </h2>
            <ZonosAddressFields
              value={form.recipient}
              onChange={recipient => change({ ...form, recipient })}
            />
          </section>
          <section className={styles.card}>
            <h2>
              <FormattedMessage id="IhTSXt" defaultMessage="Отправитель" />
            </h2>
            <ZonosAddressFields
              value={form.sender}
              onChange={sender => change({ ...form, sender })}
            />
          </section>
          <section className={styles.card}>
            <div className={styles.header}>
              <h2>
                <FormattedMessage id="f0SWKw" defaultMessage="Товары" />
              </h2>
              <Button
                variant="secondary"
                onClick={() =>
                  change({
                    ...form,
                    items: form.items.map(item => ({
                      ...item,
                      price:
                        draft.source.items.find(line => line.id === item.id)?.sourcePrice ?? null,
                    })),
                  })
                }
              >
                <FormattedMessage id="FWNJBs" defaultMessage="Заполнить цены из заказа" />
              </Button>
            </div>
            <p className={styles.note}>
              <FormattedMessage
                id="hW8TSW"
                defaultMessage="Названия и количество взяты из заказа. Цены можно оставить пустыми; заполненная цена должна соответствовать заказу."
              />
            </p>
            <div className={styles.items}>
              {draft.source.items.map(line => {
                const item = form.items.find(value => value.id === line.id);

                if (!item) {
                  return null;
                }

                const updateItem = (patch: Partial<typeof item>): void =>
                  change({
                    ...form,
                    items: form.items.map(value =>
                      value.id === line.id ? { ...value, ...patch } : value,
                    ),
                  });

                return (
                  <article className={styles.item} key={line.id}>
                    <h3>{line.description}</h3>
                    <p className={styles.note}>
                      SKU {line.sku} · × {line.quantity}
                    </p>
                    <div className={styles.grid}>
                      <label className={styles.field}>
                        <FormattedMessage
                          id="urcmb6"
                          defaultMessage="Стоимость упаковки, {currency}"
                          values={{ currency: draft.source.currency }}
                        />
                        <input
                          className={styles.input}
                          type="number"
                          min="0.01"
                          step="0.01"
                          value={item.price ?? ""}
                          onChange={event => updateItem({ price: event.target.value || null })}
                        />
                        <span className={styles.note}>
                          <FormattedMessage
                            id="3sCzPz"
                            defaultMessage="В заказе: {price} {currency}"
                            values={{
                              price: Number(line.sourcePrice),
                              currency: draft.source.currency,
                            }}
                          />
                        </span>
                      </label>
                      <label className={styles.field}>
                        <FormattedMessage
                          id="KV5GG9"
                          defaultMessage="Страна производства (RU, KZ…)"
                        />
                        <input
                          className={styles.input}
                          maxLength={2}
                          value={item.countryOfOrigin}
                          onChange={event =>
                            updateItem({ countryOfOrigin: event.target.value.toUpperCase() })
                          }
                        />
                      </label>
                    </div>
                  </article>
                );
              })}
            </div>
          </section>
          <section className={styles.card}>
            <label className={styles.field}>
              <FormattedMessage id="g+zA7R" defaultMessage="Трек-номер (если уже есть)" />
              <input
                className={styles.input}
                maxLength={64}
                value={form.tracking}
                onChange={event => change({ ...form, tracking: event.target.value })}
              />
            </label>
            <label className={styles.field}>
              <FormattedMessage id="Is/u+A" defaultMessage="Заметки к подготовке" />
              <textarea
                className={styles.input}
                maxLength={2000}
                rows={3}
                value={form.notes}
                onChange={event => change({ ...form, notes: event.target.value })}
              />
            </label>
          </section>
        </fieldset>
      )}
    </main>
  );
};
