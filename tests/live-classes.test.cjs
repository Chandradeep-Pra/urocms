const test = require("node:test");
const assert = require("node:assert/strict");
const ts = require("typescript");
const fs = require("node:fs");

function load(file, mocks = {}) {
  const js = ts.transpileModule(fs.readFileSync(file, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const exports = {};
  new Function("exports", "require", js)(exports, name => mocks[name] ?? require(name));
  return exports;
}

const live = load("lib/liveClasses.ts");
const expiry = load("lib/courseExpiry.ts");

test("private courses require enrolment and keep video grants scoped to the assigned folder",async()=>{
  const course = {showOnApp:false,enrolledOnly:true,accessTier:"members",
    memberUserIds:["full","limited","expired","empty"],
    memberUsers:[{id:"expired",endsAt:"2020-01-01T00:00:00Z"}],
    memberAccessGrants:[
      {userId:"limited",sectionGrants:[{sectionId:"one",accessMode:"full"}]},
      {userId:"empty",sectionGrants:[]}
    ],
    sections:["one","two"].map(id=>({id,contentType:"videos",linkedContentIds:["folder-"+id]}))};
  const collection={where:(field,op,value)=>{
    const query={orderBy:()=>query,get:()=>({docs:field==="showOnApp" && course.showOnApp===value ?
      [{id:"private",data:()=>course}] : []})};
    return query;
  }};
  const {buildAppContentAccessContext}=load("lib/server/appContentAccess.ts",{
    "@/lib/courseExpiry":expiry,"@/lib/firebaseAdmin":{getAdminDb:()=>({collection:()=>collection})},
    "@/lib/appAccess":{FREE_AI_VIVA_MINUTES:0},
    "@/lib/server/appPlanAccess":{resolveAppPlanAccess:user=>({
      entitlements:{courses:user.uid==="plan"?["private"]:[],videos:[],videoSections:[],
        quizzes:[],chapters:[],chapterGroups:[],mocks:[]},vivaMinutes:0
    })}
  });
  const check=async(uid,tier="paid")=>{
    const ctx=await buildAppContentAccessContext({uid,tier,activeCourseIds:[]});
    return [ctx.courses.length,...["one","two"].map(id=>ctx.getVideoAccess({
      id:"video-"+id,sectionId:"folder-"+id,effectiveAccessTier:"paid"
    }).allowed)];
  };
  assert.deepEqual(await check("limited"),[1,true,false]);
  for(const uid of ["full","plan"]) assert.deepEqual(await check(uid),[1,true,true]);
  for(const uid of ["other","expired","empty"]) assert.deepEqual(await check(uid),[0,false,false]);
  assert.deepEqual(await check("full","guest"),[0,false,false]);
  course.enrolledOnly=false;
  assert.deepEqual(await check("full"),[0,true,true]);
  assert.deepEqual(await check("limited"),[0,true,false]);
  assert.deepEqual(await check("plan"),[0,true,true]);
  for(const uid of ["other","expired","empty"]) assert.deepEqual(await check(uid),[0,false,false]);
  // Mobile and the authenticated Testing Zone proxy both consume this response.
  const videoDocs = {
    videoSections: [{id:"folder-one",data:()=>({title:"Live SBA sessions",accessTier:"paid"})}],
    videoItems: [{id:"video-one",data:()=>({title:"Lesson 1",sectionId:"folder-one",
      provider:"drive",storagePath:"videos/lesson.mp4",effectiveAccessTier:"paid"})}],
  };
  for (const uid of ["limited","plan","expired","other"]) {
    const route=load("app/api/app/videos/library/route.ts",{
      "@/lib/server/appContentAccess":{buildAppContentAccessContext},
      "@/lib/server/appSession":{requireAppUser:()=>({user:{uid,tier:"paid",activeCourseIds:[]}})},
      "@/lib/server/videoCatalogDto":load("lib/server/videoCatalogDto.ts"),
      "@/lib/server/apiMetrics":{privateJsonResponse:data=>data},
      "@/lib/firebaseAdmin":{getAdminDb:()=>({collection:name=>({get:()=>({docs:videoDocs[name]})})})}
    });
    const library=await route.GET({url:"https://example.org/api/app/videos/library"});
    const expected=["limited","plan"].includes(uid) ? "full" : "locked";
    assert.equal(library.sections[0].title,"Live SBA sessions");
    assert.equal(library.sections[0].access.mode,expected);
    assert.equal(library.sections[0].videos[0].access.mode,expected);
  }
  course.sections.push(
    {id:"tests",contentType:"chapter-quizzes",linkedContentIds:["bank"]},
    {id:"mini",contentType:"mocks",linkedContentIds:["m1","m2"]},
    {id:"grand",contentType:"grand-mocks",linkedContentIds:["g"]}
  );
  course.memberAccessGrants[0].sectionGrants.push({sectionId:"mini",accessMode:"partial",contentIds:["m1"]});
  for(const uid of ["full","plan","limited","expired","other"]){
    const ctx=await buildAppContentAccessContext({uid,tier:"paid",activeCourseIds:[]});
    assert.equal(ctx.courses.length,0);
    const full=uid==="full"||uid==="plan";
    assert.equal(ctx.getQuizAccess({id:"quiz",bankIds:["bank"],type:"chapter"}).allowed,full);
    assert.equal(ctx.getMockAccess({id:"m1"}).allowed,full||uid==="limited");
    assert.equal(ctx.getMockAccess({id:"m2"}).allowed,full);
    assert.equal(ctx.getMockAccess({id:"g",type:"grand-mock"}).allowed,full);
  }
});

test("UK expiry includes the selected day across both clock changes, with optional renewal", () => {
  const now = new Date("2026-01-01T00:00Z");
  assert.equal(expiry.expiryBoundary("2026-03-29", now), "2026-03-29T23:00:00.000Z");
  assert.equal(expiry.expiryBoundary("2026-10-25", now), "2026-10-26T00:00:00.000Z");
  for (const bad of ["2025-12-31","2026-02-30","tomorrow"])
    assert.throws(()=>expiry.expiryBoundary(bad, now),expiry.MembershipError);
  const assigned = { id:"u", ...expiry.directPeriod(undefined,"2026-05-01",false,now) };
  const end = Date.parse(assigned.endsAt);
  assert.equal(expiry.expiredMembers([assigned],end-1).size,0);
  assert(expiry.expiredMembers([assigned],end).has("u"));
  const kept = expiry.directPeriod(assigned,undefined,true,new Date(end));
  assert.equal(kept.endsAt,assigned.endsAt);
  const renewal = expiry.directPeriod(assigned,null,true,new Date(end));
  assert.equal(renewal.endsAt,null);
  assert.equal(renewal.completedPeriod.endsAt,assigned.endsAt);
  assert.equal(expiry.directPeriod(undefined,undefined,true,now).endsAt,null);
});

test("an expired assignment loses direct access, section credit and live membership while paid access survives",async()=>{
  const course = {id:"c",showOnApp:true,accessTier:"members",memberUserIds:["u"],
    memberUsers:[{id:"u",endsAt:"2020-01-02T00:00:00Z"}],
    sections:[{id:"s",contentType:"ai-vivas",linkedContentIds:["v"]}],
    memberAccessGrants:[{userId:"u",sectionGrants:[{sectionId:"s",vivaMinutes:60}]}]};
  const doc = {id:"c",exists:true,data:()=>course,get:k=>course[k]};
  const query = {where:()=>query,orderBy:()=>query,get:()=>({docs:[doc]}),doc:()=>doc};
  const db = {collection:()=>query,getAll:()=>[doc]};
  const modules = {"@/lib/firebaseAdmin":{getAdminDb:()=>db},"@/lib/courseExpiry":expiry};
  const {currentAssignments} = load("lib/server/directMembership.ts",modules);
  const activeCourseIds = await currentAssignments("u",["c"]);
  assert.deepEqual(activeCourseIds,[]);
  const {buildAppContentAccessContext} = load("lib/server/appContentAccess.ts",{
    ...modules,"@/lib/appAccess":{FREE_AI_VIVA_MINUTES:0},
    "@/lib/server/appPlanAccess":{resolveAppPlanAccess:user=>({
      entitlements:{courses:user.plan?["c"]:[]},vivaMinutes:10
    })}
  });
  for (const plan of [false,true]) {
    const ctx=await buildAppContentAccessContext({uid:"u",tier:"paid",activeCourseIds,plan});
    assert.equal(ctx.fullCourseIds.has("c"),plan);
    assert.deepEqual(ctx.courses[0].memberAccessGrants,[]);
    assert.deepEqual(ctx.courses[0].memberUserIds,[]);
    assert.equal(ctx.vivaCredit.totalMinutes,10);
  }
});

test("unfinished videos become certificate eligible on manual expiry even after renewal",async()=>{
  const start="2019-01-01T00:00:00Z", end="2020-01-01T00:00:00Z";
  const member={id:"u",startsAt:start,endsAt:null};
  const course={memberUsers:[member],sections:[{contentType:"videos",linkedContentIds:["v"]}]};
  const doc={id:"c",exists:true,get:key=>course[key],data:()=>course};
  const collection = name => {
    const q={where:()=>q,select:()=>q,get:()=>({empty:name!=="courses",docs:name==="courses"?[doc]:[]}),
      doc:()=>({get:()=>doc})};
    return q;
  };
  const {courseCertificateStatuses}=load("lib/server/certificateEligibility.ts",{
    "@/lib/firebaseAdmin":{getAdminDb:()=>({collection})},
    "@/lib/paypal-payments":load("lib/paypal-payments.ts"),
    "./applePurchaseLedger":{appleAccessPeriods:()=>[]},"./paypalService":{paypalSandboxAllowed:()=>false},
    "./candidateProgress":{getVideoProgressCollection:()=>collection("progress")},
    "./certificatePolicy":load("lib/server/certificatePolicy.ts")
  });
  const status=async()=> (await courseCertificateStatuses("u"))[0];
  assert.equal((await status()).eligible,false);
  member.endsAt=end;
  assert.equal((await status()).remaining,1);
  assert.equal((await status()).eligible,true);
  Object.assign(member,expiry.directPeriod(member,null,true));
  assert.equal((await status()).eligible,true);
});
const base = { id:"a", name:"Viva", date:"2026-07-01", zone:"Europe/London", from:"10:00", to:"11:00" };
const mocks = { "next/server": { NextResponse: Response }, "@/lib/liveClasses": live };

test("member table hides directory, shows plan dates even for direct members and searches on input", () => {
  const {renderToStaticMarkup} = require("react-dom/server");
  const {CourseMemberPicker} = load("components/dashboard/courses/CourseMemberPicker.tsx", {
    "@/lib/courseExpiry":load("lib/courseExpiry.ts"),
    "lucide-react":{Search:"i",Plus:"i",UserMinus:"i"},
    "@/components/ui/button":{Button:"button"}, "@/components/ui/input":{Input:"input"},
    "@/components/ui/card":{Card:"div",CardContent:"div"},
    "@/components/dashboard/shared/ConfirmDialog":{ConfirmDialog:({trigger})=>trigger}
  });
  const period = {startsAt:"2025-02-14T12:00:00Z",endsAt:"2027-08-14T12:00:00Z"};
  const memberCatalog = [
    {id:"1",name:"James",email:"j@example.org",period},
    {id:"2",name:"Anne",email:"a@example.org"},
    {id:"3",name:"Nora",email:"n@example.org",period}
  ];
  const render = memberSearch => renderToStaticMarkup(CourseMemberPicker({
    course:{memberUserIds:["1"]}, memberCatalog, memberSearch
  }));
  const initial = render("");
  assert.match(initial,/James/);
  assert.match(initial,/Nora/);
  assert.equal(initial.split("Aug 2027").length,3);
  assert.doesNotMatch(initial,/Anne|Remove n@example.org/);
  assert.match(render("ANN"),/Add a@example.org/);
  assert.doesNotMatch(render("J@"),/Add j@example.org/);
});

test("active course dates exclude other plans, expired purchases and refunds",async()=>{
  const pay = load("lib/paypal-payments.ts");
  const order = {courseId:"course",planId:"p",verificationVersion:3,environment:"live",
    status:"COMPLETED",purchasedAt:new Date(Date.now()-86400000),durationMonths:6};
  const records = {pricingPlans:[{id:"p"}],appleTransactions:[],purchases:[
    {...order,userId:"paid"},{...order,userId:"refunded",status:"REFUNDED"},
    {...order,userId:"expired",purchasedAt:"2010-04-08"}
  ]};
  const db = {collection:name=>({where:()=>({get:()=>({docs:records[name].map(r=>({id:r.id,data:()=>r}))})})})};
  const {activePeriods} = load("lib/server/courseEnrollment.ts",{
    "@/lib/firebaseAdmin":{getAdminDb:()=>db},"@/lib/paypal-payments":pay,
    "./applePurchaseLedger":{},"./paypalService":{paypalSandboxAllowed:()=>false}
  });
  const result = await activePeriods("course",["p","other"].map(id=>({id,data:()=>({
    activePlanId:id,planActivatedAt:"2020-01-01",planExpiresAt:"2099-01-01"
  })})));
  assert.deepEqual([...result.keys()].sort(),["p","paid"]);
  assert.equal(result.get("paid").startsAt,order.purchasedAt.toISOString());
  assert.equal(result.get("p").endsAt,"2099-01-01T00:00:00.000Z");
});

test("course controls reorder sections and attached items without changing their IDs", () => {
  const {CourseSectionList} = load("components/dashboard/courses/CourseSectionList.tsx", {
    "lucide-react":{}, "@/components/ui/card":{Card:"section",CardContent:"div"},
    "@/components/dashboard/shared/ConfirmDialog":{ConfirmDialog:"dialog"},
    "@/components/dashboard/shared/EmptyState":{}, "./courseConfig":{getCourseIcon:()=>"i"},
    "./types":{contentTypeLabels:{}}
  });
  const sections = [
    {id:"one",title:"Videos",contentType:"videos",linkedContentIds:["b","a"]},
    {id:"two",title:"Test",contentType:"tests",linkedContentIds:[]}
  ];
  let saved;
  const root = CourseSectionList({sections,expandedSections:["one"],
    catalog:{videos:[{id:"a",title:"A"},{id:"b",title:"B"}]},onReorder:value=>{saved=value}});
  const selects = {};
  function visit(node) {
    if (Array.isArray(node)) return node.forEach(visit);
    if (!node?.props) return;
    if (typeof node.type === "function") return visit(node.type(node.props));
    if (node.type === "select") selects[node.props["aria-label"]] = node.props;
    visit(node.props.children);
  }
  visit(root);
  selects["Order for Videos"].onChange({target:{value:"1"}});
  assert.deepEqual(saved.map(s=>s.id),["two","one"]);
  selects["Order for A"].onChange({target:{value:"0"}});
  assert.deepEqual(saved[0].linkedContentIds,["a","b"]);
  assert.deepEqual(sections[0].linkedContentIds,["b","a"]);
});

test("local clocks, optional links and one ongoing or next class today", () => {
  const rows = live.validateSchedule([
    {...base,id:"b",from:"11:00",to:"12:00"}, base,
    {...base,id:"c",date:"2026-12-28",zone:"Asia/Kolkata"}
  ]);
  assert.equal(rows[0].startsAt,"2026-07-01T09:00:00.000Z");
  assert.equal(rows[0].zoomUrl,"");
  assert.equal(rows[2].startsAt,"2026-12-28T04:30:00.000Z");
  const at = hour => live.timetable(rows,new Date("2026-07-01T"+hour+":00:00Z"));
  assert.equal(at("08").today.id,"a");
  assert.equal(at("09").today.id,"a");
  assert.equal(at("10").today.id,"b");
  assert.equal(at("11").today,null);
  assert.equal(at("11").upcoming.length,1);
});

test("reject overlapping, invalid, ambiguous and unsafe entries", () => {
  for (const patch of [
    {date:"2026-02-30"}, {to:"09:30"}, {zoomUrl:"https://zoom.us.example.org/j/3"},
    {date:"2026-03-29",from:"01:30"}, {date:"2026-10-25",from:"01:30"},
  ]) assert.throws(()=>live.validateSchedule([{...base,...patch}]),live.ScheduleError);
  assert.throws(()=>live.validateSchedule([base,{...base,id:"b"}]),live.ScheduleError);
});

test("only enrolled users read schedules, with multiple courses in chronological order",async()=>{
  const user = {uid:"u",tier:"free",activeCourseIds:[]};
  const course = {showOnApp:true,memberUserIds:[],memberAccessGrants:[],sections:[]};
  const courses = [{...course,id:"free"},{...course,id:"plan"},{...course,id:"member",memberUserIds:["u"]},
    {...course,id:"hidden",showOnApp:false,memberUserIds:["u"]}];
  const reads = [];
  const db = {collection:()=>({doc:id=>id}),getAll:async(...ids)=>ids.map(id=>{
    reads.push(id);
    const classes = live.validateSchedule([{...base,date:id==="plan"?"2099-02-01":"2099-01-01",zoomUrl:"https://us02web.zoom.us/j/123"}]);
    return {id,data:()=>({classes})};
  })};
  const route = load("app/api/app/me/live-classes/route.ts",{
    ...mocks, "@/lib/firebaseAdmin":{getAdminDb:()=>db},
    "@/lib/server/appSession":{requireAppUser:()=>({user})},
    "@/lib/server/appContentAccess":{buildAppContentAccessContext:()=>({courses,entitlements:{courses:["plan"]}})}
  });
  const result = await route.GET();
  assert.equal(result.headers.get("cache-control"),"private, no-store");
  assert.deepEqual((await result.json()).classes.map(c=>c.courseId),["member","plan"]);
  user.tier="guest";
  assert.deepEqual((await (await route.GET()).json()).classes,[]);
  assert.deepEqual(reads,["plan","member"]);
});

test("admin writes require session and current schedule revision",async()=>{
  let saved, allowed=false;
  const db = {collection:()=>({doc:id=>id}),runTransaction:fn=>fn({
    getAll:()=>[{exists:true},{data:()=>saved}],set:(_,data)=>{saved=data}
  })};
  const route = load("app/api/courses/[id]/live-classes/route.ts",{
    ...mocks,"@/lib/firebaseAdmin":{getAdminDb:()=>db},
    "@/lib/server/adminAccess":{requireAdminSession:()=>allowed?{}:{response:new Response(null,{status:403})}}
  });
  const put = (revision,classes)=>route.PUT({method:"PUT",json:()=>({revision,classes})},{params:{id:"course"}});
  assert.equal((await put(0,[base])).status,403);
  allowed=true;
  assert.equal((await put(0,[base])).status,200);
  assert.equal((await put(0,[])).status,409);
  assert.equal(saved.classes.length,1);
  assert.equal((await put(1,[])).status,200);
  assert.equal(saved.classes.length,0);
});
