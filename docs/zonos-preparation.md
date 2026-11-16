# Zonos preparation forms

The Dashboard route `/dashboard/orders/us-shipments/:orderNumber/zonos` saves a
preparation form in our database. It is not a Zonos checkout, and has no payment
or declaration submission action. Links require the normal staff sign-in and
MANAGE_ORDERS permission. Prices may remain blank; filled commercial prices and
line descriptions come from the Saleor order.

The isolated `price-stocker-zonos-drafts.service` listens on loopback port 8799.
Nginx forwards only `/order-ops/api/zonos-draft` and
`/order-ops/api/zonos-draft-save` to it. The rest of Order Ops is unchanged.
The backend lives in `/home/saleor/tools/price-stocker/webpanel/zonos_drafts_api.py`.
Run its SCHEMA once before deploying the API. Data and every saved revision are
kept in `ops.zonos_draft` and `ops.zonos_draft_history`. No browser/session secrets
are stored in drafts or included in their URLs. API responses use no-store.

Saving checks the source fingerprint and draft revision. A changed order or
stale browser tab fails with a conflict rather than overwriting newer data.
The source order, fulfillment, Zonos checkout and customer notifications are
never modified by this feature.

Rollback: use the existing dashboardctl rollback; remove only the two draft
API nginx routes and stop price-stocker-zonos-drafts.service if necessary.
Keep the draft tables and history so work can be recovered.
