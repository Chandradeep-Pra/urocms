const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");

function load(path, mocks = {}) {
  const source = fs.readFileSync(path, "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: {
      jsx: ts.JsxEmit.ReactJSX,
      esModuleInterop: true,
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  });
  const exports = {};
  new Function("require", "exports", outputText)(
    (name) => mocks[name] ?? require(name),
    exports,
  );
  return exports;
}
const model = load("lib/adminActivity.ts");
const admins = ["admin@example.test", "other@example.test"];
const event = {
  group: "Queries",
  key: "q1",
  title: "Question",
  preview: "Course fees",
  url: "/dashboard/system/feedbacks",
};
function setup(legacy=false) {
  const docs = new Map();
  function collection(path) {
    const predicates = [];
    let field, sign;
    return {
      doc(id) {
        const key = path + "/" + id;
        return {
          key,
          collection: (name) => collection(key + "/" + name),
          get: () => snapshot(key),
          set: (value) => docs.set(key, { ...docs.get(key), ...value }),
        };
      },
      select(){return this},
      get() {
        return {docs:[...docs.keys()].filter(k=>k.startsWith(path+"/")).map(snapshot).filter(d=>predicates.every(p=>p(d)))};
      },
      orderBy(name, order) {
        field = name;
        sign = order === "asc" ? 1 : -1;
        return this;
      },
      where(name, op, value) {
        predicates.push((d) =>
          op === "<" ? d.get(name) < value : d.get(name) >= value,
        );
        return this;
      },
      startAfter(value) {
        predicates.push((d) => sign * d.get(field).localeCompare(value) > 0);
        return this;
      },
      limit(n) {
        return {
          get: () => ({
            docs: [...docs.keys()]
              .filter((k) => k.startsWith(path + "/"))
              .map(snapshot)
              .filter((d) => d.get(field) && predicates.every((p) => p(d)))
              .sort((a, b) => sign * a.get(field).localeCompare(b.get(field)))
              .slice(0, n),
          }),
        };
      },
    };
  }
  function snapshot(key) {
    const row = docs.get(key);
    return {
      id:key.split("/").pop(),
      ref: { key },
      exists: !!row,
      data: () => row,
      get: (field) => field.split(".").reduce((o, k) => o?.[k], row),
    };
  }
  const tx = {
    get: (ref) => ref.get(),
    getAll: (...refs) => refs.map((ref) => ref.get()),
    create(ref, value) {
      if(legacy && ref.key.includes("/registrations/")) return;
      if(legacy && ref.key.includes("/events/")) value={time:value.time};
      assert.equal(docs.has(ref.key), false);
      docs.set(ref.key, value);
    },
    set(ref, value, options) {
      const prev = docs.get(ref.key) || {};
      if (value.counts) {
        const counts = { ...prev.counts };
        for (const [k, v] of Object.entries(value.counts))
          counts[k] = (counts[k] || 0) + v;
        value = { ...value, counts };
      }
      docs.set(ref.key, options?.merge ? { ...prev, ...value } : value);
    },
  };
  if(legacy) for(const name of ["alice","bob","unrelated"]) docs.set("users/"+name,{name,email:name+"@example.org",profileCompletedAt:new Date().toISOString()});
  const db = { collection, getAll:tx.getAll, runTransaction: (fn) => fn(tx) };
  return load("lib/server/adminActivity.ts", {
    "server-only": {},
    "firebase-admin/firestore": { FieldValue: { increment: (n) => n } },
    "@/lib/firebaseAdmin": { getAdminDb: () => db },
    "./adminAccess": { getAllowedAdminEmails: () => admins },
    "@/lib/adminActivity": model,
  });
}

test("duplicate deliveries preserve stars and independent admin read counts", async () => {
  const api = setup();
  await api.notifyAdmin(event);
  const [first, other] = admins;
  const {
    items: [item],
  } = await api.listActivity(first, { view: "Unread" });
  await api.changeActivity(first, [item.id], "star");
  await api.changeActivity(first, [item.id], "read");
  await api.notifyAdmin(event);
  assert.equal((await api.summary(first)).counts.Queries, 0);
  assert.equal((await api.summary(other)).counts.Queries, 1);
  assert.equal(
    (await api.listActivity(first, { view: "Starred" })).items.length,
    1,
  );
  await api.changeActivity(first, [item.id], "archive");
  assert.equal(
    (await api.listActivity(first, { view: "All" })).items.length,
    0,
  );
  await api.changeActivity(first, [item.id], "restore");
  await api.changeActivity(first, [item.id], "unread");
  assert.equal((await api.summary(first)).counts.Queries, 1);
});

test("category preference and grouped daily events preserve counts", async () => {
  const api = setup();
  await api.savePreferences(admins[0], {
    ...model.defaults,
    muted: ["Queries"],
  });
  await api.notifyAdmin(event);
  for (const key of ["s1", "s2", "s2"])
    await api.notifyAdmin({ ...event, key, group: "System", rollup: "video" });
  const page = await api.listActivity(admins[0], { view: "All" });
  assert.equal(page.items.length, 1);
  assert.equal(page.items[0].occurrences, 2);
  await api.markRead(admins[1], "System");
  assert.deepEqual((await api.summary(admins[1])).counts, {
    Queries: 1,
    System: 0,
  });
  await api.markRead(admins[1]);
  assert.equal(
    (await api.listActivity(admins[1], { view: "Unread" })).items.length,
    0,
  );
});
test("pagination handles equal timestamps, filtering, and multiple bulk batches", async () => {
  const api = setup();
  for (let i = 0; i < 105; i++)
    await api.notifyAdmin({
      ...event,
      key: String(i),
      preview: i === 13 ? "unique" : "normal",
    });
  const ids = new Set();
  let cursor;
  do {
    const page = await api.listActivity(admins[0], {
      view: "All",
      oldest: true,
      cursor,
    });
    page.items.forEach((i) => ids.add(i.id));
    cursor = page.cursor;
  } while (cursor);
  assert.equal(ids.size, 105);
  assert.equal(
    (await api.listActivity(admins[0], { view: "All", search: "UNIQUE" })).items
      .length,
    1,
  );
  await api.markRead(admins[0]);
  assert.equal((await api.summary(admins[0])).counts.Queries, 0);
});
test("API denies anonymous reads and writes before accessing Firestore", async () => {
  const denied = new Response(null, { status: 401 });
  const route = load("app/api/admin/notifications/route.ts", {
    "@/lib/server/adminAccess": {
      requireAdminSession: async () => ({ response: denied }),
    },
    "@/lib/server/adminActivity": {},
    "@/lib/adminActivity": model,
    "next/server": { NextResponse: Response },
  });
  assert.equal((await route.GET({})).status, 401);
  assert.equal((await route.PATCH({})).status, 401);
});

test("a failed inbox cannot undo a saved landing query", async (t) => {
  t.mock.method(console, "error", () => {});
  const broken = load("lib/server/adminActivity.ts", {
    "server-only": {},
    "firebase-admin/firestore": {},
    "@/lib/firebaseAdmin": {
      getAdminDb: () => {
        throw Error("offline");
      },
    },
    "./adminAccess": { getAllowedAdminEmails: () => admins },
    "@/lib/adminActivity": model,
  });
  let saved;
  const route = load("app/api/joinlist/route.ts", {
    "next/server": { NextResponse: Response },
    "@/lib/server/adminActivity": broken,
    "@/lib/firebaseAdmin": {
      getAdminDb: () => ({
        collection: () => ({
          add: async (row) => {
            saved = row;
            return { id: "abc" };
          },
        }),
      }),
    },
  });
  const response = await route.POST({
    json: async () => ({
      name: "Example",
      email: "user@example.test",
      phone: "0123456789",
      note: "Hello",
    }),
  });
  assert.equal(saved.note, "Hello");
  assert.equal(response.status, 200);
  assert.equal((await response.json()).success, true);
});

test("desktop bell links to activity in both sidebar states and caps badge count", () => {
  const React = require("react");
  const { renderToStaticMarkup } = require("react-dom/server");
  const { SidebarBell } = load(
    "components/dashboard/activity/SidebarBell.tsx",
    {
      "next/link": "a",
      "@/lib/adminActivity": model,
      "./Inbox": { useInbox: () => ({ total: 132 }) },
    },
  );
  for (const collapsed of [true, false]) {
    const markup = renderToStaticMarkup(
      React.createElement(SidebarBell, { collapsed }),
    );
    assert.match(markup, /href="\/dashboard\/activity"/);
    assert.match(markup, /99\+/);
    assert.equal(markup.includes(">Notifications<"), !collapsed);
  }
});

test("filter by date and read state, and restore archived records", async () => {
  const api = setup();
  await api.notifyAdmin(event);
  const {
    items: [item],
  } = await api.listActivity(admins[0], { view: "All" });
  assert.equal(
    (await api.listActivity(admins[0], { view: "All", to: item.time })).items
      .length,
    0,
  );
  assert.equal(
    (await api.listActivity(admins[0], { view: "All", from: item.time })).items
      .length,
    1,
  );
  await api.changeActivity(admins[0], [item.id], "archive");
  assert.equal(
    (await api.listActivity(admins[0], { view: "Archived" })).items.length,
    1,
  );
  assert.equal(
    (await api.listActivity(admins[0], { view: "Unread" })).items.length,
    0,
  );
  await api.changeActivity(admins[0], [item.id], "restore");
  assert.equal(
    (await api.listActivity(admins[0], { view: "All" })).items.length,
    1,
  );
});

for(const legacy of [true,false]) test("grouped registrations retain unique profiles, legacy="+legacy,async()=>{
  const api=setup(legacy);
  await api.savePreferences(admins[1],{...model.defaults,summaries:false});
  for(const uid of ["alice","bob","alice"]) {
    await api.notifyAdmin({group:"Users",key:"profile:"+uid,rollup:"registration",title:"New registration",
      preview:uid,registrationEmail:uid+"@example.org",url:"/dashboard/users/"+uid});
  }
  const {items}=await api.listActivity(admins[0],{view:"All"});
  assert.equal(items.length,1);
  const rows=await api.registrations(admins[0],items[0].id);
  assert.deepEqual(rows.map(r=>r.name).sort(),["alice","bob"]);
  for(const r of rows){
    assert.equal(r.email,r.name+"@example.org");
    assert.equal(r.url,"/dashboard/users/"+r.name);
    assert.ok(r.time);
  }
  assert.deepEqual(await api.registrations(admins[1],items[0].id),[]);
});

test("announcement mail uses a custom subject or the default",async t=>{
  const sent=[];
  for(const key of ["EMAIL_USER","EMAIL_PASS"]){
    const original=process.env[key];
    t.after(()=>{if(original==null) delete process.env[key]; else process.env[key]=original});
    process.env[key]="mock";
  }
  const email=load("lib/server/emailService.ts",{nodemailer:{createTransport:()=>({sendMail:m=>sent.push(m)})}});
  for(const subject of [undefined,"   "," Live class "])
    await email.sendAnnouncementEmail({subject,to:"test@example.org",title:"Course updates",description:"Schedule"});
  assert.deepEqual(sent.map(m=>m.subject),["Urologics Announcement","Urologics Announcement","Live class"]);
  assert.ok(sent.every(m=>m.text.includes("Course updates")));
});
