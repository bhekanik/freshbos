import { sql } from "drizzle-orm";

// The narrow list and alert queries need paymentInProgress without loading every invoice's JSON.
export const PAYMENT_PENDING_SQL = `case when json_valid(raw_json) then coalesce(
  json_extract(raw_json, '$.autobill.status') = 'pending'
  or json_extract(raw_json, '$.card_charge.status') = 'pending'
  or json_extract(raw_json, '$.stripe_checkout.clearing') = 1
  or (json_extract(raw_json, '$.paypal_orders[#-1].capturing') = 1
      and json_extract(raw_json, '$.paypal_orders[#-1].settled') is not 1), 0)
  else 0 end`;
export const paymentPending = sql.raw(PAYMENT_PENDING_SQL).mapWith(Boolean);
