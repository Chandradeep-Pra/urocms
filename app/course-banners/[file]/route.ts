import { parseBanner } from "@/lib/courseDetails";

export async function GET(_: Request, {params}: {params: Promise<{file:string}>}) {
  const {file} = await params;
  const match = /^custom-([\w-]{1,680})\.webp$/.exec(file);
  const url = match && parseBanner(Buffer.from(match[1], "base64url").toString());
  if (!url?.startsWith("https://")) return new Response(null,{status:404});
  return Response.redirect(url.replace("/image/upload/", "/image/upload/w_1500,c_limit,f_webp,q_auto/"),302);
}
