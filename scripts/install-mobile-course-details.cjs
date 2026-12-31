// From the Android or iOS worktree, run this once without flags, then with --apply.
const fs = require("node:fs");
const path = require("node:path");
const root = process.cwd();
const android = fs.existsSync("components/marketplace/MemberAccessScreen.tsx");
const read = file => fs.readFileSync(path.join(root,file),"utf8").replace(/\r\n/g,"\n");
const changes = new Map();
const marker = "// Urologics course details + verified guest v1";
function edit(file, transform) {
  const before = read(file);
  if (before.includes(marker)) return;
  let text = before;
  const replace = (from,to) => {
    if (!text.includes(from)) throw Error("Review changed source in "+file+" near "+from.slice(0,60));
    text = text.replace(from, () => to);
  };
  transform(replace);
  changes.set(file,marker+"\n"+text);
}
for (const file of ["CourseOverview","VideoChapterTest"]) {
  const target = "components/"+file+".tsx";
  let source = fs.readFileSync(path.join(__dirname,"mobile-course",file+".tsx.txt"),"utf8");
  if (file==="CourseOverview" && !android) {
    source = 'import { FeaturedPrice } from "@/components/marketplace/AppleMarketplace";\n'+source.replace("{/* storefront */}", "<FeaturedPrice id={plan.id}/>");
  }
  const previous=fs.existsSync(target)?read(target):null;
  if(previous===source.replace(/\r\n/g,"\n"))continue;
  if(previous!==null){
    // Only upgrade the exact previously installed template, preserving any local edits.
    const legacy=android?"00f88d359041cb0e1ee9155c063eaadf401800d4807eff4ecfff9084a0d868cc":"375be836c733a16ce50403c45d310c139db7ff6a887af1a2e02f55c70749424b";
    if(file!=="CourseOverview" || require("node:crypto").createHash("sha256").update(previous).digest("hex")!==legacy)
      throw Error("Existing changes in "+target);
  }
  changes.set(target,source);
}
edit("auth/AuthProvider.tsx", replace => {
  replace("continueAsGuest: (email: string)", "continueAsGuest: (email: string, code?: string)");
  replace("const continueAsGuest = async (nextEmail: string)", "const continueAsGuest = async (nextEmail: string, code?: string)");
  replace("JSON.stringify({ email: normalizedEmail })", 'JSON.stringify({ email: normalizedEmail, action: code ? "verify" : "send", code })');
  replace("const responseObject =", `if (!code) {
        if (!(responseData as {sent?: boolean})?.sent) throw new Error("Please update the server before guest sign-in.");
        return { reusedExistingGuest: false, canonicalUserId: null };
      }
      const responseObject =`);
  replace("await linkWithCredential(auth.currentUser, credential);",`const {user: linked} = await linkWithCredential(auth.currentUser, credential);
    if (!linked.emailVerified) {
      const token = await linked.getIdToken(true);
      const response = await fetch(buildApiUrl("/api/guest"), {
        method: "POST", headers: {Authorization: "Bearer "+token, "Content-Type":"application/json"},
        body: JSON.stringify({action:"linked",email:linked.email}),
      });
      if (!response.ok) {
        await refreshProfile();
        throw new Error("Verify your linked email to finish your profile.");
      }
      await linked.reload();
      await linked.getIdToken(true);
    }`);
  replace("signInWithGoogleIdToken: (idToken: string) => Promise<void>", "signInWithGoogleIdToken: (idToken: string) => Promise<boolean>");
  replace("signInWithGoogleIdToken: async () => {}", "signInWithGoogleIdToken: async () => false");
  replace(`const currentUser = auth.currentUser;

    if (currentUser?.isAnonymous) {
      await linkWithCredential(currentUser, googleCredential);
    } else {
      await signInWithCredential(auth, googleCredential);
    }

    await completeGoogleAuth();
    await refreshProfile();`,`// Sign in with the provider directly. The server resolves matching guest records
    // by verified email, without linking a different user's anonymous session.
    const { user: googleUser } = await signInWithCredential(auth, googleCredential);
    await googleUser.reload();
    await googleUser.getIdToken(true);
    if (auth.currentUser?.uid !== googleUser.uid) throw new Error("Account changed. Please retry.");
    const result = await completeGoogleAuth();
    await refreshProfile();
    return result.tier === "guest";`);
});
edit("app/auth/login.tsx", replace => {
  replace("Sign In with Google","Continue with Google");
  replace('await signInWithGoogleIdToken(idToken);\n      router.replace("/(tabs)");', `const incomplete = await signInWithGoogleIdToken(idToken);
      router.replace(incomplete ? {pathname:"/profile",params:{complete:"1"}} : "/(tabs)");`);
});
edit("app/bootstrap/index.tsx",replace=>{
  replace("const { user, loading } = useAuth();","const { user, loading, email } = useAuth();\n  const ready = !!user && (!user.isAnonymous || !!email);");
  replace("if (!user) {","if (!ready) {");
  replace('router.replace(user ? "/(tabs)" : "/auth/login");','router.replace(ready ? "/(tabs)" : "/auth/login");');
  replace("[loading, user]", "[loading, user, ready]");
});
edit("app/profile.tsx", replace => {
  replace('const [name, setName] = useState("");','const [name, setName] = useState(user?.displayName ?? "");');
  replace("Save and unlock access","Save profile");
  replace(`              <Text
                className="mt-1 text-sm"
                style={{ color: colors.textSecondary }}
              >
                Add your details to unlock your free starter access.
              </Text>`,"");
  replace(`      Alert.alert(
        "Free access unlocked",
        "Your profile is now complete and your free starter access is ready."
      );`,"");
  replace("onClose={() => setShowModal(false)}",`onClose={() => {
          setShowModal(false);
          if(complete === "1") router.replace("/(tabs)");
        }}`);
  replace("const [showModal, setShowModal] = useState(false);",`const {complete} = useLocalSearchParams<{complete?:string}>();
  const [showModal, setShowModal] = useState(complete === "1");`);
  replace('import ScreenHeader', 'import { useLocalSearchParams } from "expo-router";\nimport ScreenHeader');
});
const modal = "components/auth/GuestEmailModal.tsx";
if (!read(modal).includes(marker)) {
  const hash = require("node:crypto").createHash("sha256").update(read(modal)).digest("hex");
  if (hash !== "a81e612eb78e17d1a21871187c177b1c1b3507c8f3ac3be85657528c3ac9ae97") throw Error("Review changes to "+modal);
  changes.set(modal,marker+"\n"+fs.readFileSync(path.join(__dirname,"mobile-course/GuestEmailModal.tsx.txt"),"utf8"));
}
edit("app/(tabs)/courses.tsx",replace=>{
  replace("import { LiveClasses }", 'import CourseOverview from "@/components/CourseOverview";\nimport { LiveClasses }');
  replace("const [openCourseIds,", 'const [detail,setDetail] = useState<{id:string;section?:string}|null>(null);\n  const [openCourseIds,');
  replace("setOpenCourseIds([result.courseId]);","setDetail({id:result.courseId,section:result.sectionId});\n    setOpenCourseIds([result.courseId]);");
  replace("toggleCourse={toggleCourse}", "toggleCourse={id => setDetail({id})}");
  replace("const toggleCourse = (id: string) => {\n    setOpenCourseIds((prev) =>\n      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]\n    );\n  };", "");
  replace("}, [videoSections, videos]);",`}, [videoSections, videos]);

  const active = courses.find(c=>c.id === detail?.id);
  if (active) return <CourseOverview key={active.id} course={active} enrolled={canAccessCourse(access,active)}
    initialSection={detail?.section} resolve={resolveItemsForSection} onBack={()=>{setDetail(null);setOpenCourseIds([]);setQuery("");}}
    open={(section,id,kind)=>{
      const item = resolveItemsForSection(section).find(x=>x.id===id && x.kind===kind);
      if (!item) return;
      if (!item.locked && item.kind==="video") router.push({pathname:"/videos/[id]",params:{id,courseId:active.id}});
      else navigateToItem(item);
    }}/>;`);
});
edit("app/videos/[id].tsx", replace=>{
  replace('import { useLocalSearchParams }', 'import VideoChapterTest from "@/components/VideoChapterTest";\nimport { useLocalSearchParams }');
  replace("const { id } = useLocalSearchParams<{ id: string }>();","const { id, courseId } = useLocalSearchParams<{ id: string; courseId?:string }>();");
  replace('{currentVideoBookmarked ? "Saved in My Space" : "Save to My Space"}\n                  </Text>\n                </Pressable>\n              </View>',`{currentVideoBookmarked ? "Saved in My Space" : "Save to My Space"}
                  </Text>
                </Pressable>
              </View>
              <VideoChapterTest videoId={data.video.id} courseId={courseId}/>`);
});
const marketplace = android ? "components/marketplace/MemberAccessScreen.tsx" : "components/marketplace/AppleMarketplace.tsx";
edit(marketplace,replace=>{
  if (android) {
    replace('const [query, setQuery] = useState("");',`const {coursePlan,coursePlanId} = useLocalSearchParams<{coursePlan?:string;coursePlanId?:string}>();
  const [query, setQuery] = useState(coursePlan ?? "");`);
    replace(".filter((plan) =>", ".filter((plan) => coursePlanId && coursePlan === query ? plan.id === coursePlanId :");
  } else {
    replace("export default function AppleMarketplace()",`export function FeaturedPrice({id}:{id:string}) {
  const {colors} = useTheme();
  const catalog = useQuery({
    queryKey:["marketplace","apple","catalog-v1"],
    queryFn:({signal})=>getAppleMarketplacePlans(signal),
    staleTime:60000,
  });
  const {plans,storeKitProducts} = useStorefrontPlans((catalog.data??[]).filter(p=>p.id===id),catalog.dataUpdatedAt);
  const version = plans[0]?.versions[0];
  if (!version) return null;
  return <Text style={{color:colors.textPrimary,fontWeight:"700",fontSize:17}}>
    {storefrontPrice(storeKitProducts[version.productId])} · {version.durationLabel}
  </Text>;
}

export default function AppleMarketplace()`);
    replace('const [selectedPlan, setSelectedPlan] = useState<string | null>(null);',`const {coursePlanId} = useLocalSearchParams<{coursePlanId?:string}>();
  const [selectedPlan, setSelectedPlan] = useState<string | null>(coursePlanId && /^[a-zA-Z0-9_-]+$/.test(coursePlanId) ? coursePlanId : null);`);
  }
  replace("import ", 'import { useLocalSearchParams } from "expo-router";\nimport ');
});
// Upgrade both fresh installations and worktrees with the previous installer marker.
const providerFile = "auth/AuthProvider.tsx";
const provider = changes.get(providerFile) ?? read(providerFile);
const upgraded = provider.replaceAll('buildApiUrl("/api/guest")','buildApiUrl("/api/v2/guest")');
if (upgraded.split('buildApiUrl("/api/v2/guest")').length !== 3) {
  throw Error("Review guest send/verify and credential linking in "+providerFile);
}
if (upgraded !== provider) changes.set(providerFile,upgraded);
if (process.argv.includes("--apply")) {
  for(const [file,source] of changes) fs.writeFileSync(file,source);
  console.log("Updated",changes.size,"files",root);
} else {
  const ts = require(path.join(__dirname,"../node_modules/typescript"));
  const config = ts.getParsedCommandLineOfConfigFile(path.join(root,"tsconfig.json"),{noEmit:true},ts.sys);
  const host = ts.createCompilerHost(config.options);
  const get = host.readFile.bind(host), exists = host.fileExists.bind(host);
  const key = f => path.relative(root,f).split(path.sep).join("/");
  host.readFile = f => changes.get(key(f)) ?? get(f);
  host.fileExists = f => changes.has(key(f)) || exists(f);
  const program = ts.createProgram([...new Set([...config.fileNames,...[...changes.keys()].map(f=>path.join(root,f))])],config.options,host);
  const touched = program.getSourceFiles().filter(f=>changes.has(key(f.fileName)));
  const diagnostics = touched.flatMap(f=>[...program.getSyntacticDiagnostics(f),...program.getSemanticDiagnostics(f)]);
  for (const d of diagnostics) console.log(key(d.file.fileName),d.file.getLineAndCharacterOfPosition(d.start).line+1,ts.flattenDiagnosticMessageText(d.messageText," "));
  console.log(root,touched.length,"of",changes.size,"files checked",diagnostics.length,"diagnostics");
  if (diagnostics.length || touched.length!==changes.size) process.exitCode=1;
}
