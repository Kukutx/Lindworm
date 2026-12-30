/**
 * English where it is not the key as written: the singular of every count. The key is the plural; its form for one
 * is listed under the key with `|one`, and `t(key, params, count)` picks it by English's plural rules. Chinese has a
 * single form, so `zh.ts` needs none of these.
 */
export const en: Record<string, string> = {
  // A deployment may have a single site.
  '{n} sites|one': '{n} site',
  '{n} times|one': '{n} time',
  '{truck}, which it is working on: {n} pallets left|one': '{truck}, which it is working on: {n} pallet left',
  '{truck}, bringing {n} pallets|one': '{truck}, bringing {n} pallet',
  '{n} sites · {d} docked|one': '{n} site · {d} docked',
  'Network · {n} sites|one': 'Network · {n} site',
  'Zoom out to all {n} sites|one': 'Zoom out to the site',
  '{n} extensions could not be loaded and were skipped|one': 'An extension could not be loaded and was skipped',
  // A site's and the network's figures, and the unit beside a figure ("Outbound today 1 truck").
  'trucks|one': 'truck',
  'pallets|one': 'pallet',
  'pallets · {scope}|one': 'pallet · {scope}',
  '{n} pallets staged|one': '{n} pallet staged',
  '{n} forklifts working|one': '{n} forklift working',
  '/ {n} pallets|one': '/ {n} pallet',
  '{n} units|one': '{n} unit',
  // A truck and its load. A fraction agrees with its whole: "0/1 pallet loaded".
  '{n} metres to go|one': '{n} metre to go',
  '{a}/{b} pallet spaces|one': '{a}/{b} pallet space',
  '{a}/{b} pallets|one': '{a}/{b} pallet',
  '{a}/{b} pallets loaded|one': '{a}/{b} pallet loaded',
  '{a}/{b} pallets unloaded|one': '{a}/{b} pallet unloaded',
  'Loading {a}/{b} pallets|one': 'Loading {a}/{b} pallet',
  'Unloading {a}/{b} pallets|one': 'Unloading {a}/{b} pallet',
  '{n} pallets would stay behind|one': '{n} pallet would stay behind',
  // A building tried in the sun study.
  '{n} storeys|one': '{n} storey',
  // The activity feed and the alerts.
  '{n} alerts|one': '{n} alert',
  '{truck} left {dock} · {site} — {done} pallets loaded|one': '{truck} left {dock} · {site} — {done} pallet loaded',
  '{truck} left {dock} · {site} — {done} pallets unloaded|one': '{truck} left {dock} · {site} — {done} pallet unloaded',
  '{truck} cleared to leave early · {done}/{total} pallets moved|one': '{truck} cleared to leave early · {done}/{total} pallet moved',
  '{product} stock is low at {site} · {units} units|one': '{product} stock is low at {site} · {units} unit',
}
