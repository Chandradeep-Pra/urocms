"use client";

import { useId } from "react";
import { Check } from "lucide-react";
import { courseBanners, type Banner } from "@/lib/courseDetails";

const background = (id: Banner) => ({ backgroundImage: `url(/course-banners/${id}.webp)` });

export function CourseBanner({ title, value, onChange }: {
  title: string;
  value: Banner;
  onChange: (banner: Banner) => void;
}) {
  const name = useId();
  return (
    <fieldset className="min-w-0 space-y-3">
      <legend className="text-sm font-semibold">Course banner</legend>
      <div style={background(value)} className="flex aspect-[3/1] items-center rounded-xl bg-slate-950 bg-cover bg-center px-[5%]">
        <span className="line-clamp-3 w-[56%] break-words text-lg font-bold leading-tight text-white">
          {title.trim() || "Course title"}
        </span>
      </div>
      <div className="grid grid-cols-3 gap-2">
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
      </div>
    </fieldset>
  );
}
