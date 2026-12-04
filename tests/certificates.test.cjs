const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");
const vm = require("node:vm");

function load(file, dependencies) {
  const exports = {};
  const js = ts.transpileModule(fs.readFileSync(file, "utf8"), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText;
  vm.runInNewContext(js, {
    exports,
    Buffer,
    console,
    Date,
    require: (name) => {
      if (!Object.hasOwn(dependencies, name))
        throw new Error("Unexpected import " + name);
      return dependencies[name];
    },
  });
  return exports;
}
function fixture() {
  const records = new Map(),
    files = new Map(),
    messages = [];
  const flags = { eligible: true, failMail: false };
  const email = "learner@example.test";
  const user = { uid: "candidate", email, name: "Candidate One" };
  const course = {
    courseId: "course",
    title: "Urology",
    startsAt: "2024-01-01",
    endsAt: "2024-06-01",
  };
  const docs = (path) =>
    [...records.keys()]
      .filter(
        (k) =>
          k.startsWith(path + "/") && !k.slice(path.length + 1).includes("/"),
      )
      .map((k) => snapshot(k));
  const snapshot = (key) => ({
    exists: records.has(key),
    id: key.split("/").at(-1),
    data: () => records.get(key),
    get: (f) => records.get(key)?.[f],
  });
  const collection = (path) => ({
    doc: (id) => ref(path + "/" + id),
    get: async () => ({ docs: docs(path) }),
    where: (f, op, v) => ({
      get: async () => {
        const filtered = docs(path).filter((d) => d.get(f) === v);
        return { docs: filtered, size: filtered.length };
      },
    }),
  });
  const ref = (key) => ({
    key,
    id: key.split("/").at(-1),
    get: async () => snapshot(key),
    collection: (n) => collection(key + "/" + n),
  });
  function transaction() {
    return {
      get: (r) => r.get(),
      create: (r, v) => {
        assert.ok(!records.has(r.key));
        records.set(r.key, v);
      },
      set: (r, v) => records.set(r.key, v),
      update: (r, v) => records.set(r.key, { ...records.get(r.key), ...v }),
      commit: async () => {},
    };
  }
  let queue = Promise.resolve();
  const db = {
    collection,
    batch: transaction,
    runTransaction: (fn) => {
      const result = queue.then(() => fn(transaction()));
      queue = result.catch(() => {});
      return result;
    },
  };
  const bucket = {
    file: (path) => ({
      save: async (bytes) => {
        if (files.has(path))
          throw Object.assign(new Error("Already exists"), { code: 412 });
        files.set(path, bytes);
      },
      download: async () => [files.get(path)],
      getSignedUrl: async () => ["signed/" + path],
    }),
  };
  const service = load("lib/server/certificates.ts", {
    "node:crypto": require("node:crypto"),
    "@/lib/firebaseAdmin": {
      getAdminDb: () => db,
      getResolvedAdminStorageBucket: async () => bucket,
    },
    "@/lib/site": { absoluteUrl: (p) => "https://example.test" + p },
    "./certificatePdf": {
      renderCertificate: async (award, url) =>
        Buffer.from(award.title + " " + url),
    },
    "./certificateEligibility": {
      courseCertificateStatuses: async () => [
        { ...course, eligible: flags.eligible },
      ],
    },
    "./emailService": {
      sendCertificateEmail: async (input) => {
        if (flags.failMail) throw Error("SMTP");
        messages.push(input);
      },
    },
    "./mockService": {
      getPublicMockResults: async () => ({
        mock: {
          title: "Grand Mock",
          startTime: "2024-07-01",
          endTime: "2024-07-02",
        },
        results: [{ email, rank: 1, name: user.name }],
      }),
    },
  });
  records.set("users/candidate", { email, name: user.name });
  return { service, user, flags, messages, records, files };
}
test("concurrent claims create one PDF, one verification record and one email", async () => {
  const f = fixture();
  const results = await Promise.all([
    f.service.claimCourse(f.user, "course"),
    f.service.claimCourse(f.user, "course"),
  ]);
  assert.equal(results[0].id, results[1].id);
  assert.equal(f.files.size, 1);
  assert.equal(f.messages.length, 1);
  const { token, attachment } = f.messages[0];
  assert.equal(attachment, [...f.files.values()][0]);
  assert.equal(
    (await f.service.publicCertificate(token)).candidateName,
    f.user.name,
  );
  assert.equal(await f.service.publicCertificate("unknown"), null);
  await assert.rejects(
    f.service.certificateDownload("other", results[0].id),
    (e) => e.status === 404,
  );
});
test("failed mail leaves the PDF available and retry delivers the original", async () => {
  const f = fixture();
  f.flags.failMail = true;
  const first = await f.service.claimCourse(f.user, "course");
  assert.equal(first.delivery, "failed");
  assert.equal((await f.service.certificatesFor(f.user.uid)).length, 1);
  f.flags.failMail = false;
  const retried = await f.service.deliverCertificate(
    f.user.uid,
    first.id,
    f.user.email,
  );
  assert.equal(retried.delivery, "sent");
  assert.equal(f.files.size, 1);
  await f.service.deliverCertificate(f.user.uid, first.id, f.user.email);
  assert.equal(f.messages.length, 1);
});
test("ineligible learners and attendees outside the final ranking receive no award", async () => {
  const f = fixture();
  f.flags.eligible = false;
  await assert.rejects(
    f.service.claimCourse(f.user, "course"),
    (e) => e.status === 409,
  );
  await assert.rejects(
    f.service.awardMock("exam", "other@example.test"),
    (e) => e.status === 409,
  );
  assert.equal(f.files.size, 0);
  const winner = await f.service.awardMock("exam", f.user.email);
  assert.equal(winner.rank, 1);
  assert.equal(winner.kind, "mock");
});

test("course eligibility requires a dated enrollment, the final video in order and every distinct video", async () => {
  const future = "2099-01-01T00:00:00.000Z";
  const past = "2024-06-01T00:00:00.000Z";
  const state = { end: future, completed: ["v1"], refund: false };
  function document(id, data) {
    return { id, exists: !!data, get: (f) => data?.[f], data: () => data };
  }
  const videos = [
    document("v2", { sectionId: "section", title: "Last", sortOrder: 2 }),
    document("v1", { sectionId: "section", title: "First", sortOrder: 1 }),
    document("draft", {
      sectionId: "section",
      provider: "drive",
      storagePath: "",
      sortOrder: 3,
    }),
  ];
  const db = {
    collection: (name) => {
      if (name === "users")
        return { doc: () => ({ get: async () => document("me", {}) }) };
      if (name === "courses")
        return {
          doc: (id) => ({
            get: async () =>
              document(id, {
                title: "Urology",
                sections: [
                  {
                    contentType: "videos",
                    linkedContentIds: ["section", "v1"],
                  },
                ],
              }),
          }),
        };
      if (name === "purchases" || name === "appleTransactions")
        return {
          where: () => ({
            get: async () => ({
              docs:
                name === "purchases"
                  ? [
                      document("p", {
                        status: state.refund ? "REFUNDED" : "COMPLETED",
                        courseId: "course",
                        purchasedAt: "2024-01-01",
                        accessEndsAt: state.end,
                      }),
                    ]
                  : [],
            }),
          }),
        };
      if (name === "videoItems")
        return {
          where: (field, op, id) => ({
            select: () => ({
              get: async () => {
                const docs = videos.filter((d) => d.get(field) === id);
                return { empty: !docs.length, docs };
              },
            }),
          }),
          doc: (id) => ({
            get: async () =>
              videos.find((d) => d.id === id) || document(id, null),
          }),
        };
      throw Error(name);
    },
  };
  const service = load("lib/server/certificateEligibility.ts", {
    "@/lib/firebaseAdmin": { getAdminDb: () => db },
    "@/lib/paypal-payments": {
      paymentDate: (v) => (v ? new Date(v) : null),
      paypalAccessPeriods: () => [],
    },
    "./applePurchaseLedger": { appleAccessPeriods: () => [] },
    "./paypalService": { paypalSandboxAllowed: () => false },
    "./candidateProgress": {
      getVideoProgressCollection: () => ({
        where: () => ({
          get: async () => ({
            docs: state.completed.map((id) => document(id, {})),
          }),
        }),
      }),
    },
  });
  let [status] = await service.courseCertificateStatuses("me");
  assert.equal(status.lastVideoId, "v2");
  assert.equal(status.remaining, 1);
  assert.equal(status.eligible, false);
  state.completed.push("v2");
  assert.equal(
    (await service.courseCertificateStatuses("me"))[0].eligible,
    false,
  );
  state.end = past;
  assert.equal(
    (await service.courseCertificateStatuses("me"))[0].eligible,
    true,
  );
  assert.equal(
    (await service.courseCertificateStatuses("me", "unrelated")).length,
    0,
  );
  state.refund = true;
  assert.equal((await service.courseCertificateStatuses("me")).length, 0);
});
