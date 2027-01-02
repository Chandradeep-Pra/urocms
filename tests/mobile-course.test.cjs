const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");
const React = require("react");
const {renderToStaticMarkup} = require("react-dom/server");

function load(file,mocks={}) {
  const js = ts.transpileModule(fs.readFileSync(file,"utf8"), {
    compilerOptions:{module: ts.ModuleKind.CommonJS, target:ts.ScriptTarget.ES2022, jsx:ts.JsxEmit.ReactJSX},
  }).outputText;
  const exports = {};
  new Function("exports","require",js)(exports,name=>mocks[name]??require(name));
  return exports;
}

test("OTP is bound to UID and email, rate limited, expires and can only be redeemed once",async t=>{
  process.env.GUEST_OTP_SECRET = "unit-test-only";
  const records = new Map();
  const snap = ref=>({ref,data:()=>records.get(ref.id)});
  const tx = { get:snap, getAll:(...refs)=>refs.map(snap),
    set:(ref,value)=>records.set(ref.id,value),update:(ref,value)=>Object.assign(records.get(ref.id),value)};
  let code;
  let now=Date.now();
  t.mock.method(Date,"now",()=>now);
  const service=load("lib/server/guestVerification.ts",{
    "@/lib/firebaseAdmin":{getAdminDb:()=>({collection:()=>({doc:id=>({id})}),runTransaction:f=>f(tx)})},
    "./emailService":{sendGuestCode:(_,value)=>{code=value}},
  });
  const email="guest@example.org";
  const request=()=>service.requestGuestCode("guest",email);
  const verify=()=>service.verifyGuestCode("guest",email,code);
  assert.equal(await request(),true);
  assert.match(code,/^\d{6}$/);
  assert.equal(await request(),false);
  assert.equal(await service.requestGuestCode("different",email),false);
  assert.equal(await service.verifyGuestCode("different",email,code),false);
  assert.equal(await service.verifyGuestCode("guest","wrong@example.org",code),false);
  assert.equal(await verify(),true);
  assert.equal(await verify(),false);
  assert.equal(await service.consumeGuestProof("guest","wrong@example.org"),false);
  assert.equal(await service.consumeGuestProof("guest",email),true);
  assert.equal(await service.consumeGuestProof("guest",email),false);
  now+=61000;
  await request();
  now+=600001;
  assert.equal(await verify(),false);
  await request();
  for(let i=0;i<5;i++) assert.equal(await service.verifyGuestCode("guest",email,"000000"),false);
  assert.equal(await verify(),false);
});

test("guest form sends once, auto-submits only six digits and skips any success delay", async()=>{
  let index=0, completed=0;
  const state=[], refs=[], requests=[];
  const hooks={
    useState(initial){
      const i=index++;
      if(!(i in state)) state[i]=initial;
      return [state[i],v=>{state[i]=v}];
    },
    useEffect(){},useRef(initial){const i=index++;return refs[i]??={current:initial}},
  };
  const Form=load("scripts/mobile-course/GuestEmailModal.tsx.txt",{
    react:hooks, "react-native":{Platform:{OS:"ios"},TextInput:"input",Pressable:"button",Text:"text",View:"div",
      ScrollView:"scroll",Modal:"modal",KeyboardAvoidingView:"keyboard",ActivityIndicator:"spinner"},
    "@expo/vector-icons":{Ionicons:"icon"},"firebase/auth":{},"@/lib/firebase":{},
    "@/auth/AuthProvider":{useAuth:()=>({continueAsGuest:async(...args)=>{requests.push(args);return {reusedExistingGuest:true}}})},
    "@/theme/ThemeProvider":{useTheme:()=>({colors:{}})},
  }).default;
  function input(){
    index=0;
    const tree=Form({visible:true,onSuccess:()=>completed++});
    function find(node){
      if(node?.type==="input")return node.props;
      for(const child of React.Children.toArray(node?.props?.children)){
        const result=find(child);
        if(result)return result;
      }
    }
    return find(tree);
  }
  input().onChangeText("guest@example.org");
  input().onSubmitEditing();
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(input().textContentType,"oneTimeCode");
  input().onChangeText("12345");
  assert.equal(requests.length,1);
  const field=input();
  field.onChangeText("123456");
  field.onChangeText("123456");
  await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(requests,[["guest@example.org",undefined],["guest@example.org","123456"]]);
  assert.equal(completed,1);
});

test("anonymous and unverified tokens cannot upgrade profiles", async()=>{
  let decoded;
  const {requireAppUser}=load("lib/server/appSession.ts",{
    "./directMembership":{}, "./paypalAccess":{}, "./applePurchaseLedger":{},
    "next/server":{NextResponse:{json:(body,init)=>({body,status:init.status})}},
    "@/lib/firebaseAdmin":{getAdminAuth:()=>({verifyIdToken:async()=>decoded})},
    "@/lib/server/userIdentity":{},
  });
  for(const provider of ["anonymous","password"]) {
    decoded={uid:"u",firebase:{sign_in_provider:provider},email:provider==="password"?"a@example.org":null,email_verified:false};
    const auth=await requireAppUser({headers:new Headers({authorization:"Bearer test"})},{requireVerifiedEmail:true});
    assert.equal(auth.response.status,403);
  }
});

test("verified Google sign-in keeps existing membership and new accounts stay guests",async()=>{
  let tier="paid", verified=true;
  const auth=load("app/api/auth/google/complete/route.ts",{
    "next/server":{NextResponse:{json:(body,init)=>({body,status:init?.status??200})}},
    "@/lib/firebaseAdmin":{getAdminAuth:()=>({verifyIdToken:async()=>({uid:"u",email:"a@example.org",email_verified:verified,
      firebase:{identities:{"google.com":["1"]}}})})},
    "@/lib/server/userIdentity":{normalizeEmail:e=>e,resolveCanonicalUserRecord:async()=>({uid:"u",userData:{tier}})},
  });
  const login=()=>auth.POST({headers:new Headers({authorization:"Bearer fixture"})});
  for(tier of ["paid","free","guest"]) assert.equal((await login()).body.tier,tier);
  verified=false;
  assert.equal((await login()).status,403);
});

test("course schedule never leaks meeting links and an active featured plan can be shown without granting access",async()=>{
  let enrolled=false;
  const doc = data=>({exists:true,get:key=>data[key],data:()=>data});
  const route=load("app/api/app/course-details/[id]/route.ts",{
    "next/server":{NextResponse:{json:body=>body}},
    "@/lib/server/appSession":{requireAppUser:async()=>({user:{uid:"u"}})},
    "@/lib/server/appContentAccess":{buildAppContentAccessContext:async()=>({courses:[{id:"course",showOnApp:true}],getCourseAccess:()=>({allowed:enrolled})})},
    "@/lib/server/appBanner":load("lib/server/appBanner.ts"),
    "@/lib/courseDetails":load("lib/courseDetails.ts"),"@/lib/liveClasses":load("lib/liveClasses.ts"),
    "@/lib/firebaseAdmin":{getAdminDb:()=>({
      collection:()=>({doc:()=>({get:async()=>doc({isActive:true,"accessScopes.courseIds":["other"]})})}),
      getAll:(...refs)=>refs.length===1 ? [{id:"p",...doc({isActive:true,"accessScopes.courseIds":["other"]})}] : [doc({showOnApp:true,courseDetails:{planId:"p"}}),doc({classes:[{name:"Live",zone:"Europe/London",endsAt:"2999-01-01",zoomUrl:"private"}]})],
    })},
  });
  for (enrolled of [false,true]) {
    const data=await route.GET({}, {params:{id:"course"}});
    assert.equal(data.enrolled,enrolled);
    assert.equal(data.classes[0].name,"Live");
    assert.equal(JSON.stringify(data).includes("private"),false);
    assert.equal(data.plan?.id,enrolled ? undefined : "p");
  }
});

function renderScreen(name,props,{dark=false,enrolled=false,assignment=true,locked=false}={}) {
  const node=({children})=>React.createElement("div",null,children);
  const videoTests=assignment?[{videoId:"v",testKey:"quizzes/test"}]:[];
  const mocks = {
    "./VideoChapterTest":{default:()=>null},
    "react-native":{Text:node,View:node,Pressable:node,ScrollView:node,ImageBackground:node,Platform:{OS:"ios"}},
    "@expo/vector-icons":{Ionicons:()=>null}, "expo-router":{router:{}},
    "@/components/navigation/ScreenHeader":{default:node},"@/components/LiveClasses":{LiveClasses:()=>"Today’s class"},
    "@react-navigation/native":{useFocusEffect:()=>{}},
    "@/auth/AuthProvider":{useAuth:()=>({user:{uid:"u"}})},
    "@/theme/ThemeProvider":{useTheme:()=>({colors:{textPrimary:dark?"white":"black"}})},
    "@/services/appApi":{buildApiUrl:x=>x},
    "@/services/appQueries":{
      useCoursesQuery:()=>({data:{courses:[{id:"c",access:{allowed:true},videoTests}]}}),
      useMocksQuery:()=>({}),useQuizzesQuery:()=>({data:{quizzes:[{id:"test",title:"Stone quiz",access:{mode:locked?"locked":"full"}}]}}),
    },
    "@tanstack/react-query":{useQuery:({queryKey})=>({data:queryKey[0]==="course-progress"?{items:[{videoId:"v",completed:true}]}:{
      enrolled,classes:[],plans:[{id:"one",name:"Elite",note:"Video Lectures"},{id:"two",name:"Core",note:"Tests only"}],testimonials:[{name:"Student",id:"1",quote:"Very good"}],included:[{icon:"Course",text:"Lectures"}],
    }})},
  };
  const Screen=load("scripts/mobile-course/"+name+".tsx.txt",mocks).default;
  return renderToStaticMarkup(React.createElement(Screen,props));
}

test("course screens separate learning and marketing in both themes",()=>{
  for (const dark of [true,false]) for (const enrolled of [true,false]) {
    const html=renderScreen("CourseOverview",{course:{id:"c",title:"SBA",description:"About SBA",sections:[{id:"s",title:"Lessons",contentType:"videos"}]},
      resolve:()=>[{kind:"video",id:"v",title:"Stones"}], enrolled},{dark,enrolled});
    for(const text of ["100%","Today’s class","Stones"]) assert.equal(html.includes(text),enrolled);
    for(const text of ["See all plans","Elite","Video Lectures","Tests only","Very good","About SBA","Lectures"]) assert.equal(html.includes(text),!enrolled);
  }
});

test("chapter test is scoped to its video and course, with locked state",()=>{
  const card=(courseId,videoId,options)=>renderScreen("VideoChapterTest",{courseId,videoId},options);
  assert.equal(card("other","v"),"");
  assert.equal(card("c","other"),"");
  assert.equal(card("c","v",{assignment:false}),"");
  assert.match(card("c","v"),/Stone quiz/);
  assert.match(card(undefined,"v",{locked:true}),/View plans/);
});

test("v2 requires an OTP before guest creation and proof before linking",async()=>{
  let created=0,linked=0,proof=false;
  const token={uid:"u",firebase:{sign_in_provider:"anonymous"}};
  const service=load("lib/server/guestApi.ts",{
    "next/server":{NextResponse:{json:(body,init)=>({body,status:init?.status??200})}},
    "@/lib/firebaseAdmin":{getAdminAuth:()=>({verifyIdToken:async()=>token,updateUser:async()=>{linked++}})},
    "@/lib/server/appOnboardingService":{ensureGuestAppUser:async()=>{created++;return {id:"u",tier:"guest"}}},
    "@/lib/server/userIdentity":{normalizeEmail:e=>e},
    "@/lib/server/guestVerification":{requestGuestCode:async()=>true,verifyGuestCode:async(_,__,code)=>code==="123456",
      consumeGuestProof:async()=>proof},
  });
  const route=load("app/api/v2/guest/route.ts",{"@/lib/server/guestApi":service});
  const email="test@example.org";
  const call=(fields)=>route.POST({headers:new Headers({authorization:"Bearer fixture"}),json:async()=>({email,...fields})});
  assert.equal((await call({})).status,403);
  assert.equal((await call({action:"send"})).body.sent,true);
  assert.equal((await call({action:"verify",code:"111111"})).status,403);
  assert.equal(created,0);
  assert.equal((await call({action:"verify",code:"123456"})).body.success,true);
  assert.equal(created,1);
  token.email=email;token.firebase.sign_in_provider="password";
  assert.equal((await call({action:"linked"})).status,403);
  assert.equal(linked,0);
  proof=true;
  assert.equal((await call({action:"linked"})).status,200);
  assert.equal(linked,1);
});
