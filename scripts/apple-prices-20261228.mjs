// One-time Urologics price update. Node 20+, no packages required.
// ASC_ISSUER_ID, ASC_KEY_ID, ASC_KEY_PATH must identify an App Store Connect team key.
// Preview: node scripts/apple-prices-20261228.mjs
// Submit:  node scripts/apple-prices-20261228.mjs --apply <preview-code>
import { createHash, createPrivateKey, sign } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const date = "2026-12-28";
const app = "6777512648";
const origin = "https://api.appstoreconnect.apple.com";
const catalog = "https://urologics.co.uk/api/plans/apple";
const directory = fileURLToPath(new URL("../.deployment/apple-" + date + "/", import.meta.url));
const targets = [
  ["Urologics Elite SBA"],
  ["Urologics Executive Mentorship", 1],
  ["Urologics Core Viva"],
  ["Urologics Elite Viva"],
  ["Urologics Executive Mentorship", 2],
  ["Urologics Supreme FRCS Program"],
];

function check(ok, message) {
  if (!ok) throw new Error(message);
}
const normalize = s => String(s).toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

export function selectProducts(plans) {
  const selected = new Map();
  for (const [name, section] of targets) {
    const label = name + (section ? " / Section " + section : "");
    const matches = plans.filter(plan => {
      const category = normalize(plan.category);
      return normalize(plan.name) === normalize(name) && (!section ||
        (new RegExp("\\bsection " + section + "\\b").test(category) && !category.includes("section " + (3 - section))));
    });
    check(matches.length, "Missing Apple plan: " + label + ". Check names and sections in /api/plans/apple.");
    for (const plan of matches) {
      check(plan.versions?.length, "No Apple durations for " + label);
      selected.set(plan, label);
    }
  }
  // Apple schedules belong to products. Several CMS versions may refer to one product.
  const products = new Map();
  for (const plan of plans) {
    for (const v of plan.versions) {
      const product = v.productId?.trim();
      if (selected.has(plan)) check(product, "Missing product ID for " + selected.get(plan));
      if (!products.has(product)) products.set(product, []);
      products.get(product).push({ plan, version: v });
    }
  }
  const rows = [];
  for (const [product, refs] of products) {
    if (!refs.some(r => selected.has(r.plan))) continue;
    const owners = refs.map(({plan, version}) =>
      [plan.name, plan.category, version.durationLabel, plan.id, version.id].join(" / "));
    check(refs.every(r => selected.has(r.plan)),
      "Also linked outside the six requested plans: " + product + "\n" + owners.join("\n"));
    if (refs.length > 1) {
      console.warn("Shared Apple ID, priced once: " + product + "\n" + owners.join("\n") +
        "\nReview purchase access: the CMS can reject ambiguous Apple products.");
    }
    rows.push({
      product, owners: owners.sort(),
      label: [...new Set(refs.map(r => selected.get(r.plan)))].sort().join(" + "),
      duration: [...new Set(refs.map(r => r.version.durationLabel))].sort().join(" + "),
    });
  }
  return rows.sort((a,b) => a.product.localeCompare(b.product));
}

function appleClient() {
  const { ASC_ISSUER_ID: iss, ASC_KEY_ID: kid, ASC_KEY_PATH: path } = process.env;
  check(iss && kid && path, "Set ASC_ISSUER_ID, ASC_KEY_ID and ASC_KEY_PATH for an App Store Connect team key.");
  const key = createPrivateKey(readFileSync(path));
  const encode = v => Buffer.from(JSON.stringify(v)).toString("base64url");
  return async (route, body) => {
    const url = new URL(route, origin);
    check(url.origin === origin, "Unexpected Apple pagination host");
    const iat = Math.floor(Date.now()/1000);
    const input = encode({ alg:"ES256", kid, typ:"JWT" }) + "." + encode({ iss, iat, exp:iat+600, aud:"appstoreconnect-v1" });
    const token = input + "." + sign("sha256", Buffer.from(input), { key, dsaEncoding:"ieee-p1363" }).toString("base64url");
    const response = await fetch(url, {
      method: body ? "POST" : "GET", redirect:"error", signal:AbortSignal.timeout(45000),
      headers: { Authorization:"Bearer " + token, "Content-Type":"application/json" },
      body: body && JSON.stringify(body),
    });
    const json = await response.json();
    check(response.ok, url.pathname + " " + response.status + " " +
      (json.errors || []).map(e => e.code + " " + e.detail).join(", "));
    return json;
  };
}

async function list(api, route) {
  const rows = [];
  while (route) {
    const page = await api(route);
    rows.push(...page.data);
    route = page.links?.next;
  }
  return rows;
}

// Apple prices use decimal strings. Compare in millionths, without rounding the target to a tier first.
function units(price) {
  const [whole, fraction = ""] = String(price).split(".");
  check(/^\d+(\.\d{1,6})?$/.test(String(price)), "Unexpected Apple price: " + price);
  return BigInt(whole + fraction.padEnd(6, "0"));
}
export function nearest(points, current) {
  const target = units(current) * 14n;
  let best, gap;
  for (const point of points) {
    const value = units(point.attributes.customerPrice);
    const diff = value * 10n - target;
    const distance = diff < 0n ? -diff : diff;
    if (!best || distance < gap || (distance === gap && value < units(best.attributes.customerPrice))) {
      best = point;
      gap = distance;
    }
  }
  check(best && units(best.attributes.customerPrice) > units(current), "No higher eligible price point");
  return best;
}

export async function inspect(api, id) {
  const path = "/v2/inAppPurchases/" + id;
  const availability = await api(path + "/inAppPurchaseAvailability");
  const territories = await list(api, "/v1/inAppPurchaseAvailabilities/" + availability.data.id + "/availableTerritories?limit=200");
  const active = new Set(territories.map(t => t.id));
  check(active.size === 174 && !active.has("IND"), "Expected 174 selected storefronts excluding India");
  const schedule = await api(path + "/iapPriceSchedule?include=baseTerritory");
  const base = schedule.data.relationships.baseTerritory.data.id;
  check(active.has(base), "Base territory is outside selected storefronts: " + base);
  const currency = schedule.included?.find(t => t.type === "territories" && t.id === base)?.attributes.currency;
  check(currency, "Missing base currency");
  const manual = await list(api, "/v1/inAppPurchasePriceSchedules/" + schedule.data.id +
    "/manualPrices?include=territory,inAppPurchasePricePoint&limit=200");
  const prices = manual.filter(p => !p.attributes.endDate || p.attributes.endDate >= date);
  check(prices.length === 1 && prices[0].relationships.territory.data.id === base &&
    !prices[0].attributes.endDate && (!prices[0].attributes.startDate || prices[0].attributes.startDate < date),
    "Manual overrides, scheduled changes or ambiguous base price. Review in App Store Connect.");
  const currentId = prices[0].relationships.inAppPurchasePricePoint.data.id;
  const points = await list(api, path + "/pricePoints?filter[territory]=" + base + "&limit=8000");
  const current = points.find(p => p.id === currentId)?.attributes.customerPrice;
  check(current && units(current) > 0n, "Missing or zero current base price");
  const next = nearest(points, current);
  return { id, base, currency, currentId, current, nextId:next.id, proposed:next.attributes.customerPrice };
}

export function payload({ id, base, currentId, nextId }) {
  check(currentId && nextId && currentId !== nextId, "Expected distinct current and proposed price points");
  const purchase = { data: { type:"inAppPurchases", id } };
  // Apple validates the whole base-territory timeline, including the time before the change.
  const intervals = [
    { point:currentId, startDate:null, endDate:date },
    { point:nextId, startDate:date, endDate:null },
  ];
  const prices = intervals.map((_, i) => ({ type:"inAppPurchasePrices", id:"${price" + (i+1) + "}" }));
  return {
    data: { type:"inAppPurchasePriceSchedules", relationships:{
      inAppPurchase:purchase, baseTerritory:{ data:{ type:"territories", id:base } }, manualPrices:{ data:prices },
    } },
    included:intervals.map(({point, startDate, endDate}, i) => ({
      ...prices[i], attributes:{ startDate, endDate }, relationships:{
        inAppPurchaseV2:purchase, inAppPurchasePricePoint:{ data:{ type:"inAppPurchasePricePoints", id:point } },
      },
    })),
  };
}

function checkDate() {
  const today = new Intl.DateTimeFormat("sv-SE", {timeZone:"Asia/Kolkata"}).format(new Date());
  check(today <= date, "28 December 2026 has passed in India. Cannot backdate Apple prices.");
}

async function main(args) {
  check(!args.length || (args.length === 2 && args[0] === "--apply"), "Use no arguments for preview or --apply CODE");
  if (args.length) checkDate();
  const api = appleClient();
  const res = await fetch(catalog, { signal:AbortSignal.timeout(30000) });
  check(res.ok, "CMS catalog HTTP " + res.status);
  const rows = selectProducts((await res.json()).plans);
  const products = await list(api, "/v1/apps/" + app + "/inAppPurchasesV2?limit=200");
  const changes = [];
  for (const row of rows) {
    const matches = products.filter(p => p.attributes.productId === row.product);
    check(matches.length === 1 && matches[0].attributes.inAppPurchaseType === "NON_RENEWING_SUBSCRIPTION",
      "Missing or unexpected Apple product: " + row.product);
    const id = matches[0].id;
    check(/^\d+$/.test(id), "Invalid Apple product resource ID");
    const file = resolve(directory, id + ".json");
    if (existsSync(file)) {
      const status = JSON.parse(readFileSync(file, "utf8")).status;
      check(status === "accepted", "Check the uncertain submission for " + row.product + " before retrying. See " + file);
      console.log("Already submitted:", row.product);
      continue;
    }
    try {
      const change = { ...row, ...await inspect(api, id) };
      const rejected = resolve(directory, id + ".rejected-409.json");
      if (existsSync(rejected)) {
        const previous = JSON.parse(readFileSync(rejected, "utf8"));
        check(previous.date === date && ["product","id","base","currency","currentId","nextId"].every(k => previous[k] === change[k]),
          "Apple pricing changed after the rejection. Review before retrying.");
      }
      changes.push(change);
    }
    catch (e) { throw new Error(row.product + ": " + e.message); }
  }
  if (!changes.length) return console.log("No outstanding submissions.");
  console.log("Urologics", app, date, "Base +40%, automatic regional pricing, 174 storefronts excluding India");
  console.table(changes.map(({ label, duration, product, base, currency, current, proposed }) => ({
    label, duration, product, base, currency, current, target:(Number(current)*1.4).toFixed(3),
    proposed, change:((Number(proposed)/Number(current)-1)*100).toFixed(2)+"%",
  })));
  const code = createHash("sha256").update(JSON.stringify({ app, date, changes })).digest("hex").slice(0,16);
  if (!args.length) return console.log("Preview only. To submit these prices once, run:\nnode scripts/apple-prices-20261228.mjs --apply " + code);
  check(args[1] === code, "Preview changed or code incorrect. Run the preview again.");
  mkdirSync(directory, {recursive:true, mode:0o700});
  for (const row of changes) {
    checkDate();
    const file = resolve(directory, row.id + ".json");
    const record = status => JSON.stringify({status, date, ...row}, null, 2);
    writeFileSync(file, record("pending"), { flag:"wx", mode:0o600 });
    try {
      const result = await api("/v1/inAppPurchasePriceSchedules", payload(row));
      check(result.data?.type === "inAppPurchasePriceSchedules", "Unexpected response");
      writeFileSync(file, record("accepted"));
      console.log("Apple accepted:", row.product, row.proposed, row.currency);
    } catch (e) {
      throw new Error(row.product + ": " + e.message + ". Stopped. Verify Apple's schedule before retrying. Receipt: " + file);
    }
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).catch(e => { console.error(e.message); process.exitCode = 1; });
}
