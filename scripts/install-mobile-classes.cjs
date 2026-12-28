const fs=require('fs'),path=require('path');
// Run inside the target worktree. Preview by default.
const { execFileSync } = require("node:child_process");
const [platform, flag, ...extra] = process.argv.slice(2);
if (!["android", "ios"].includes(platform) || (flag && flag !== "--apply") || extra.length) {
  console.error("Usage: node install-mobile-classes.cjs <android|ios> [--apply]");
  process.exit(1);
}
const expected = platform === "android" ? "migrate-expo-55" : "iOS-ui-fixes";
const git = (...args) => execFileSync("git", args, { encoding: "utf8" }).trim();
const branch = git("branch", "--show-current");
if (branch !== expected || git("rev-parse", "--show-prefix")) {
  console.error("Run from the project root on " + expected + ". No files changed.");
  process.exit(1);
}
console.log("Selected " + platform + " on " + branch);
const card = `import { useState } from "react";
import { Alert, Linking, Pressable, Text, View, useWindowDimensions } from "react-native";
import { useIsFocused } from "@react-navigation/native";
import { useQuery } from "@tanstack/react-query";
import { Ionicons } from "@expo/vector-icons";
import { useAuth } from "@/auth/AuthProvider";
import { apiFetch } from "@/services/appApi";
import { useTheme } from "@/theme/ThemeProvider";

type Session = {
  id: string;
  courseId: string;
  batchName: string;
  name: string;
  startsAt: string;
  endsAt: string;
  zoomUrl?: string;
};

function clock(date: Date) {
  return date.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
}

export function LiveClasses({ courseId, revision = 0 }: { courseId?: string; revision?: number }) {
  const { user, tier } = useAuth();
  const focused = useIsFocused();
  const { colors, scheme } = useTheme();
  const { width, fontScale } = useWindowDimensions();
  const compact = width / fontScale < 360;
  const [expanded, setExpanded] = useState(false);
  const enabled = !!user?.uid && tier !== "guest" && focused;
  const query = useQuery({
    queryKey: ["live-classes", user?.uid, revision],
    queryFn: () => apiFetch<{ classes: Session[] }>("/api/app/me/live-classes"),
    enabled,
    gcTime: 0,
    retry: false,
    refetchInterval: enabled ? 30000 : false,
  });
  if (!enabled) return null;
  if (query.isError) return courseId ? null : (
    <Pressable accessibilityRole="button" onPress={() => void query.refetch()} style={{ paddingVertical: 14 }}>
      <Text style={{ color: colors.accentStrong }}>Schedule unavailable. Tap to retry.</Text>
    </Pressable>
  );
  const now = new Date();
  const today = now.toDateString();
  const rows = (query.data?.classes ?? []).filter(item =>
    Date.parse(item.endsAt) > now.getTime() &&
    (!courseId || (item.courseId === courseId &&
      (Date.parse(item.startsAt) <= now.getTime() || new Date(item.startsAt).toDateString() === today)))
  );
  if (!rows.length) return null;
  const visible = courseId ? rows.slice(0, 1) : expanded ? rows : rows.slice(0, 2);
  const accent = colors.accentStrong;

  return (
    <View style={{ marginVertical: 8, paddingHorizontal: 12, borderRadius: 18, borderWidth: 1,
      backgroundColor: courseId ? colors.surface : colors.surfaceTint, borderColor: colors.border }}>
      {!courseId && (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingTop: 8, minHeight: 46 }}>
          <Ionicons name="calendar-outline" size={19} color={accent} />
          <Text style={{ flex: 1, color: colors.textPrimary, fontWeight: "700", fontSize: 16 }}>Upcoming classes</Text>
          {rows.length > 2 && (
            <Pressable accessibilityRole="button" accessibilityState={{ expanded }}
              onPress={() => setExpanded(!expanded)} hitSlop={8}
              style={{ flexDirection: "row", alignItems: "center", gap: 4, paddingVertical: 8 }}>
              <Text style={{ color: accent, fontWeight: "600" }}>{expanded ? "Show less" : "View all"}</Text>
              <Ionicons name={expanded ? "chevron-up" : "chevron-down"} size={15} color={accent} />
            </Pressable>
          )}
        </View>
      )}
      {visible.map((item, index) => {
        const start = new Date(item.startsAt);
        const end = new Date(item.endsAt);
        const live = start <= now;
        const sameDay = start.toDateString() === today;
        const link = item.zoomUrl;
        const join = (sameDay || live) && link ? (
          <Pressable accessibilityRole="button" accessibilityLabel={"Join " + item.name + " on Zoom"}
            onPress={() => Linking.openURL(link).catch(() => Alert.alert("Unable to open Zoom", "Please try again."))}
            style={({ pressed }) => ({ backgroundColor: accent, opacity: pressed ? 0.75 : 1,
              alignSelf: compact ? "flex-start" : "center", borderRadius: 24, paddingHorizontal: 14,
              minHeight: 44, justifyContent: "center" })}>
            <Text style={{ color: scheme === "dark" ? colors.background : colors.accentText, fontWeight: "700" }}>Join now</Text>
          </Pressable>
        ) : null;
        return (
          <View key={item.courseId + "/" + item.id} style={{ flexDirection: "row", alignItems: "center",
            gap: 10, paddingVertical: 13, borderTopWidth: index ? 1 : 0, borderColor: colors.border }}>
            <View style={{ backgroundColor: colors.accentSoft, borderRadius: 13, padding: 7,
              minWidth: courseId ? 40 : 54, minHeight: 46, justifyContent: "center", alignItems: "center" }}>
              {courseId ? <Ionicons name="videocam" size={23} color={accent} /> : (
                <>
                  <Text style={{ color: accent, fontWeight: "700", fontSize: 13 }}>
                    {live ? "Live" : sameDay ? "Today" : start.toLocaleDateString(undefined, { weekday: "short" })}
                  </Text>
                  <Text style={{ color: colors.textSecondary, fontSize: 12 }}>
                    {start.toLocaleDateString(undefined, { month: "short", day: "numeric" })}
                  </Text>
                </>
              )}
            </View>
            <View style={{ flex: 1, gap: 3 }}>
              {!courseId && <Text style={{ color: colors.textSecondary, fontSize: 12 }}>{item.batchName}</Text>}
              <Text style={{ color: colors.textPrimary, fontSize: 15, fontWeight: "700" }}>{item.name}</Text>
              <Text style={{ color: colors.textSecondary, fontSize: 13 }}>
                {courseId && (live ? "Live now · " : "Today · ")}{clock(start)} – {clock(end)}
                {start.toDateString() !== end.toDateString() && " (+1 day)"}
              </Text>
              {compact && join}
            </View>
            {!compact && join}
          </View>
        );
      })}
    </View>
  );
}
`;
const changes=[];
{
 const file=f=>path.resolve(f);
 const dest=file('components/LiveClasses.tsx');
 if(fs.existsSync(dest))throw Error("LiveClasses.tsx already exists. Review this branch before applying again.");
 changes.push([dest,card]);
 function modify(f,transform){
 const p=file(f),s=fs.readFileSync(p,'utf8');
 if(s.includes('import { LiveClasses }') || s.includes('async function requestMentor(')) throw Error('Already modified: '+p);
 const next=transform(s.replaceAll('\r\n','\n'));
 if(!next.includes('LiveClasses')&&!next.includes('connect-to-mentor'))throw Error(p);
 changes.push([p,s.includes('\r\n')?next.replaceAll('\n','\r\n'):next]);
 }
 const imp='import { LiveClasses } from "@/components/LiveClasses";\n';
 modify('app/(tabs)/courses.tsx',s=>imp+s
 .replace('const ids = new Set(section.linkedContentIds);', `const ids = new Set(section.linkedContentIds);
  const positions = new Map(section.linkedContentIds.map((id, i) => [id, i]));
  const rank = (...keys: (string | undefined)[]) =>
    Math.min(ids.size, ...keys.map(key => key ? positions.get(key) ?? ids.size : ids.size));
  const byId = (a: { id: string }, b: { id: string }) => rank(a.id) - rank(b.id);`)
 .replace('return unique.map', 'return unique.sort((a,b) => rank(a.id, a.sectionId) - rank(b.id, b.sectionId)).map')
 .replace('.map((quiz) => ({', '.sort((a,b) => rank(a.id, ...(a.bankIds ?? [])) - rank(b.id, ...(b.bankIds ?? [])))\n      .map((quiz) => ({')
 .replace('.filter((mock) => ids.has(mock.id))', '.filter((mock) => ids.has(mock.id)).sort(byId)')
 .replace('return vivaCases\n      .filter((item) => ids.has(item.id))', 'return vivaCases\n      .filter((item) => ids.has(item.id)).sort(byId)')
 .replace('          {course.sections.map','          <LiveClasses courseId={course.id} />\n          {course.sections.map'));
 modify('app/(tabs)/saved.tsx',s=>imp+s.replace('  const [activeFilter','  const [revision, setRevision] = useState(0);\n  const [activeFilter').replace('void refreshBookmarks();','setRevision(n => n + 1); void refreshBookmarks();').replace('Your bookmarked revision items','Your classes and saved revision items').replace('      <View className="mt-2">','      <LiveClasses revision={revision} />\n\n      <View className="mt-2">'));
 if(platform==='android')modify('components/marketplace/MemberAccessScreen.tsx',s=>'import { apiFetch } from "@/services/appApi";\n'+s.replace('  Linking,','  Platform,\n  Linking,').replace('function usePlanCatalog() {',`function usePlanCatalog() {
  const [sending, setSending] = useState(false);
  async function requestMentor(planName: string) {
    if (Platform.OS !== "android") return contactMentor(planName);
    if (sending) return;
    setSending(true);
    try {
      await apiFetch("/api/app/marketplace/connect-to-mentor", { method: "POST" });
      Alert.alert("Request sent", "Our team will contact you at your account email.");
    } catch (error) {
      Alert.alert("Could not send request", error instanceof Error ? error.message : "Please try again.");
    } finally {
      setSending(false);
    }
  }`).replace('onPress={() => void contactMentor(plan.name)}','disabled={sending}\n                  onPress={() => void requestMentor(plan.name)}'));
}
for(const [p,s] of changes){
 if(p.endsWith('MemberAccessScreen.tsx')&&!s.includes('void requestMentor(plan.name)'))throw Error(p);
 if(p.endsWith('saved.tsx')&&(!s.includes('<LiveClasses revision')||!s.includes('const [revision, setRevision]')||!s.includes('setRevision(n => n + 1)')))throw Error(p);
 if(p.endsWith('courses.tsx')&&(!s.includes('<LiveClasses courseId')||!s.includes('const positions = new Map')||!s.includes('unique.sort((a,b) => rank')||!s.includes('rank(a.id, ...')||s.split('.sort(byId)').length!==3))throw Error(p);
 console.log(p);
}
if(flag==="--apply"){
  for(const [p,s] of changes) fs.writeFileSync(p,s);
  console.log("Updated " + platform + " on " + branch + " only.");
} else console.log("Preview only. Pass --apply to write these files.");
