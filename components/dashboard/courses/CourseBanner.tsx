"use client";

import { useId, useState } from "react";
import { adminFetch } from "@/lib/client/adminApi";
import { toast } from "sonner";
import { Check, Loader2, Plus } from "lucide-react";
import { parseBanner, courseBanners, type Banner } from "@/lib/courseDetails";

const background = (id: Banner) => ({ backgroundImage: id.startsWith("https://") ? "url("+id+")" : `url(/course-banners/${id}.webp)` });

export function CourseBanner({ title, value, onChange, onUploading }: {
  onUploading: (busy:boolean)=>void;
  title: string;
  value: Banner;
  onChange: (banner: Banner) => void;
}) {
  const name = useId();
  const [busy,setBusy] = useState(false);
  const custom = value.startsWith("https://");
  async function upload(file:File) {
    if (!["image/jpeg","image/png","image/webp"].includes(file.type)) {
      toast.error("Choose a JPG, PNG or WebP image.");
      return;
    }
    setBusy(true);
    onUploading(true);
    try {
      const body = new FormData();
      body.append("folder","course-banners");
      body.append("file",file);
      const res = await adminFetch("/api/cloudinary-upload",{method:"POST",body});
      const data = await res.json();
      const banner = parseBanner(data.url);
      if (!res.ok || !banner) throw Error(data.error || "Banner upload failed.");
      onChange(banner);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Banner upload failed.");
    } finally {
      setBusy(false);
      onUploading(false);
    }
  }
  return (
    <fieldset disabled={busy} className="min-w-0 space-y-3">
      <legend className="text-sm font-semibold">Course banner</legend>
      <div style={background(value)} className="flex aspect-[3/1] items-center rounded-xl bg-slate-950 bg-cover bg-center px-[5%]">
        <span className="line-clamp-3 w-[56%] break-words text-lg font-bold leading-tight text-white">
          {title.trim() || "Course title"}
        </span>
      </div>
      <div className="grid grid-cols-4 gap-2">
        {courseBanners.map(({ id, label }) => (
          <label key={id} className="cursor-pointer">
            <input type="radio" className="peer sr-only" name={name} value={id}
              checked={value === id} onChange={() => onChange(id)} />
            <span style={background(id)} className="block aspect-[3/1] rounded-lg bg-slate-950 bg-cover bg-center peer-checked:ring-2 peer-checked:ring-teal-600 peer-checked:ring-offset-2 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-4" />
            <span className="mt-2 flex items-center justify-center gap-1 text-xs text-slate-600 peer-checked:font-semibold peer-checked:text-teal-700">
              {value === id && <Check size={14} aria-hidden="true" />}{label}
            </span>
          </label>
        ))}
        <label className="cursor-pointer">
          <input type="file" className="peer sr-only" aria-label="Upload course banner"
            accept="image/jpeg,image/png,image/webp" onChange={event=>{
              const file = event.target.files?.[0];
              event.target.value="";
              if (file) void upload(file);
            }} />
          <span style={custom ? background(value) : undefined}
            className={"flex aspect-[3/1] items-center justify-center rounded-lg border-2 border-dotted bg-cover bg-center peer-focus-visible:outline-2 hover:border-teal-600 "+(custom ? "ring-2 ring-teal-600 ring-offset-2" : "border-slate-400 bg-slate-50")}>
            {busy ? <Loader2 className="size-5 animate-spin"/> : <Plus className="size-5 rounded-full bg-white/90 text-teal-700"/>}
          </span>
          <span className="mt-2 flex items-center justify-center gap-1 text-xs text-slate-600">
            {custom && <Check size={14}/>}{custom ? "Replace" : "Upload"}
          </span>
        </label>
      </div>
    </fieldset>
  );
}
