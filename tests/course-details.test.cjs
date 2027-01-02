const test = require("node:test");
const assert = require("node:assert/strict");
const ts = require("typescript");
const fs = require("node:fs");

function load(file, mocks = {}) {
  const js = ts.transpileModule(fs.readFileSync(file, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const exports = {};
  new Function("exports", "require", js)(exports, name => mocks[name] ?? require(name));
  return exports;
}

const details = load("lib/courseDetails.ts");
test("all 30 course icons survive saving and reopening", () => {
  assert.equal(new Set(details.pointIcons).size, 30);
  const included = details.pointIcons.map(icon => ({ text: icon, icon }));
  assert.deepEqual(details.readDetails({courseDetails: {included}}).included, included);
});
const options = {plans:[{id:"p"}], testimonials:[{id:"t"}], videos:[{id:"v"}], tests:[{id:"quizzes/q"}]};
const value = {banner:"study", description:"About", included:[{text:"Lessons",icon:"Video"}], planId:"p",
  testimonialIds:["t"], videoTests:[{videoId:"v",testKey:"quizzes/q"}]};

test("older courses retain their description and need no migration", () => {
  const original = details.readDetails({description:"Existing"});
  assert.deepEqual(original,{banner:"kidneys",description:"Existing",included:[],planId:"",plans:[],testimonialIds:[],videoTests:[]});
  assert.deepEqual(details.validateDetails(original,options),original);
});

test("each banner has a local image and survives saving", () => {
  for (const {id} of details.courseBanners) {
    assert.ok(fs.existsSync("public/course-banners/"+id+".webp"));
    const courseDetails = details.validateDetails({...value,banner:id},options);
    assert.equal(details.readDetails({courseDetails}).banner,id);
  }
  assert.equal(details.validateDetails({...value,banner:"unknown"},options),null);
});

test("points keep their order, skip blank lines and default to bullets", () => {
  assert.deepEqual(details.parsePoints([{text:"  First "},{text:" "},{text:"Second",icon:"Live"},{text:"Last",icon:"Unknown"}]),
    [{text:"First",icon:"Bullet"},{text:"Second",icon:"Live"},{text:"Last",icon:"Bullet"}]);
});

test("only valid references and one chapter test per course video are accepted", () => {
  assert.deepEqual(details.validateDetails(value,options),{...value,plans:[{id:"p",note:""}]});
  for (const patch of [{planId:"bad"},{testimonialIds:["bad"]},{testimonialIds:["t","t"]},
    {videoTests:[...value.videoTests,...value.videoTests]},
    {videoTests:[{videoId:"other",testKey:"quizzes/q"}]},
    {videoTests:[{videoId:"v",testKey:"mocks/q"}]}]) {
    assert.equal(details.validateDetails({...value,...patch},options),null);
  }
});

test("admin update checks revision and leaves grants, schedules and sections untouched",async () => {
  let written;
  const doc = {data:()=>({membershipRevision:2}),updateTime:"before",ref:{update:(data,guard)=>{written={data,guard}}}};
  const route = load("app/api/courses/[id]/details/route.ts",{
    "next/server":{NextResponse:{json:(body,{status})=>({body,status})}},
    "firebase-admin/firestore":{FieldValue:{serverTimestamp:()=>1}},
    "@/lib/server/adminAccess":{requireAdminSession:async req=>req.auth?{}:{response:{status:403}}},
    "@/lib/firebaseAdmin":{getAdminDb:()=>({collection:()=>({doc:()=>({get:async()=>doc})})})},
    "@/lib/server/courseDetails":{courseOptions:async()=>options},
    "@/lib/courseDetails":details,
  });
  const save=(revision,auth=true)=>route.PUT({method:"PUT",auth,json:async()=>({revision,details:value})},{params:{id:"a"}});
  assert.equal((await save(2,false)).status,403);
  assert.equal((await save(1)).status,409);
  assert.equal(written,undefined);
  assert.equal((await save(2)).status,200);
  assert.deepEqual(written.guard,{lastUpdateTime:"before"});
  assert.deepEqual(Object.keys(written.data).sort(),["courseDetails","description","membershipRevision","updatedAt"]);
  assert.deepEqual(details.readDetails(written.data),{...value,plans:[{id:"p",note:""}]});
});

test("featured plans preserve order and notes, reject invalid links and filter unavailable offers",()=>{
  const plans=[{id:"q",note:" Video Lectures "},{id:"p",note:"Tests"}];
  const opts={...options,plans:[{id:"p"},{id:"q"}]};
  const saved=details.validateDetails({...value,plans},opts);
  assert.equal(saved.planId,"q");
  assert.equal(saved.plans[0].note,"Video Lectures");
  assert.deepEqual(details.readDetails({courseDetails:saved}).plans,saved.plans);
  assert.deepEqual(details.readDetails({courseDetails:{planId:"p"}}).plans,[{id:"p",note:""}]);
  assert.equal(details.validateDetails({...value,plans:[]},opts).planId,"");
  for(const bad of [[plans[0],plans[0]],[{id:"x",note:""}],[{id:"p",note:"x".repeat(121)}],null]){
    assert.equal(details.validateDetails({...value,plans:bad},opts),null);
  }
  const doc=(id,active=true,courses=["c"])=>({id,get:k=>({isActive:active,"accessScopes.courseIds":courses,name:id})[k]});
  assert.deepEqual(details.eligiblePlans(saved.plans,[doc("p"),doc("q")]).map(p=>p.note),["Video Lectures","Tests"]);
  assert.deepEqual(details.eligiblePlans(saved.plans,[doc("p",false),doc("q",true,["other"])]).map(p=>p.id),["q"]);
});

test("custom banners use the existing app image path and only allow our Cloudinary folder",async t=>{
  const key="NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME";
  const original=process.env[key];
  t.after(()=>{if(original==null) delete process.env[key]; else process.env[key]=original});
  process.env[key]="demo";
  const url="https://res.cloudinary.com/demo/image/upload/v123/course-banners/sample.jpg";
  const {appBanner}=load("lib/server/appBanner.ts");
  const {GET}=load("app/course-banners/[file]/route.ts",{"@/lib/courseDetails":details});
  const request=url=>GET(null,{params:Promise.resolve({file:appBanner(url)+".webp"})});
  assert.equal(details.readDetails({courseDetails:{banner:url}}).banner,url);
  assert.equal(appBanner("study"),"study");
  assert.equal((await request(url)).headers.get("location"),url.replace("/v123","/w_1500,c_limit,f_webp,q_auto/v123"));
  for(const bad of [url.replace("demo","other"),url.replace("course-banners","questions"),url.replace(".jpg",".svg")])
    assert.equal((await request(bad)).status,404);
});
