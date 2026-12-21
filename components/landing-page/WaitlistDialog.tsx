"use client";

import { useEffect, useState, type FormEvent } from "react";
import Image from "next/image";
import { Heart, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

type CountryOption = {
  label: string;
  value: string;
};

type RestCountry = {
  name?: {
    common?: string;
  };
  idd?: {
    root?: string;
    suffixes?: string[];
  };
};

const fallbackCountries: CountryOption[] = [
  { label: "India (+91)", value: "India-+91" },
  { label: "United Kingdom (+44)", value: "United Kingdom-+44" },
  { label: "United States (+1)", value: "United States-+1" },
  { label: "United Arab Emirates (+971)", value: "United Arab Emirates-+971" },
  { label: "Singapore (+65)", value: "Singapore-+65" },
];

function getPhoneDigits(value: string) {
  return value.replace(/\D/g, "");
}

export function WaitlistDialog({
  triggerLabel = "Write a Query",
  triggerClassName = "",
  controlledOpen,
  onControlledOpenChange,
}: {
  triggerLabel?: string;
  triggerClassName?: string;
  controlledOpen?: boolean;
  onControlledOpenChange?: (open: boolean) => void;
}) {
  const [countries, setCountries] = useState<CountryOption[]>(fallbackCountries);
  const [internalOpen, setInternalOpen] = useState(false);
  const [country, setCountry] = useState("United Kingdom-+44");
  const [status, setStatus] = useState<"idle" | "submitting" | "success">("idle");
  const [error, setError] = useState("");
  const open = controlledOpen ?? internalOpen;
  const setOpen = onControlledOpenChange ?? setInternalOpen;

  useEffect(() => {
    if (!open) return;

    let cancelled = false;

    async function loadCountries() {
      try {
        const response = await fetch(
          "https://restcountries.com/v3.1/all?fields=name,idd"
        );
        const data = await response.json();

        if (!Array.isArray(data)) return;

        const nextCountries = (data as RestCountry[])
          .map((country) => {
            const root = country?.idd?.root;
            const suffix = country?.idd?.suffixes?.[0] ?? "";
            const name = country?.name?.common;

            if (!root || !name) return null;

            const dialCode = `${root}${suffix}`;
            return {
              label: `${name} (${dialCode})`,
              value: `${name}-${dialCode}`,
            };
          })
          .filter((option): option is CountryOption => option !== null)
          .sort((a, b) => a.label.localeCompare(b.label));

        if (!cancelled && nextCountries.length > 0) {
          setCountries(nextCountries);
        }
      } catch {
        if (!cancelled) {
          setCountries(fallbackCountries);
        }
      }
    }

    loadCountries();

    return () => {
      cancelled = true;
    };
  }, [open]);

  const submitWaitlist = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    setError("");
    setStatus("submitting");

    const formData = new FormData(form);
    const payload = {
      name: String(formData.get("name") || ""),
      email: String(formData.get("email") || ""),
      country,
      phone: String(formData.get("phone") || ""),
      title: String(formData.get("title") || ""),
      currentInstitute: String(formData.get("currentInstitute") || ""),
      note: String(formData.get("note") || ""),
    };

    if (getPhoneDigits(payload.phone).length !== 10) {
      setStatus("idle");
      setError("Phone number should be exactly 10 digits");
      return;
    }

    try {
      const response = await fetch("/api/joinlist", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      });
      const data = await response.json().catch(() => null);

      if (!response.ok) {
        throw new Error(data?.error || "Failed to send query");
      }

      setStatus("success");
      form.reset();
      setCountry("United Kingdom-+44");
    } catch (err) {
      setStatus("idle");
      setError(err instanceof Error ? err.message : "Failed to send query");
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      {controlledOpen === undefined ? (
        <DialogTrigger asChild>
          <Button className={`rounded-full bg-gradient-to-r from-[#0f7896] to-[#1294ba] px-8 py-7 text-base font-bold text-white shadow-[0_8px_30px_rgba(15,120,150,0.25)] transition-all duration-300 hover:-translate-y-1 hover:scale-105 hover:from-[#1294ba] hover:to-[#0f7896] hover:shadow-[0_12px_40px_rgba(15,120,150,0.4)] ${triggerClassName}`}>
            {triggerLabel}
          </Button>
        </DialogTrigger>
      ) : null}
      <DialogContent className="max-h-[92vh] overflow-y-auto rounded-[32px] border border-[#0f7896]/14 bg-white p-6 shadow-[0_24px_70px_rgba(15,120,150,0.18)] sm:max-w-2xl">
        <DialogHeader className="items-center text-center sm:text-center">
          <DialogTitle className="text-3xl font-extrabold tracking-[-0.04em] text-[#071014]">
            Let us know how we can help
          </DialogTitle>
          <DialogDescription className="text-[#071014]/58">
            Tell us a little about you. We will get back to you at our earliest.
          </DialogDescription>
        </DialogHeader>

        {status === "success" ? (
          <div className="relative mt-4 overflow-hidden rounded-[28px] border border-[#0f7896]/14 bg-gradient-to-br from-cyan-50 via-white to-cyan-50 p-8 text-center shadow-[0_18px_50px_rgba(15,120,150,0.12)]">
            <Heart className="absolute left-8 top-8 h-5 w-5 animate-bounce fill-[#0f7896] text-[#0f7896]" />
            <Heart className="absolute right-10 top-12 h-4 w-4 animate-pulse fill-[#1294ba] text-[#1294ba]" />
            <Heart className="absolute bottom-10 left-12 h-4 w-4 animate-ping fill-[#0f7896] text-[#0f7896]" />
            <Image
              src="/logo.webp"
              alt="Urologics logo"
              width={84}
              height={84}
              className="mx-auto h-20 w-20 rounded-2xl object-contain"
            />
            <h3 className="mt-4 text-3xl font-black tracking-[-0.04em] text-[#071014]">
              Thank you!
            </h3>
            <p className="mx-auto mt-3 max-w-sm text-base font-semibold leading-7 text-[#071014]/62">
              Your query has been sent. We will get back to you as soon as we can.
            </p>
            <Button
              type="button"
              onClick={() => setOpen(false)}
              className="mt-6 rounded-2xl bg-gradient-to-r from-[#0f7896] to-[#1294ba] px-7 py-5 font-extrabold text-white hover:from-[#1294ba] hover:to-[#0f7896]"
            >
              Close
            </Button>
          </div>
        ) : (
          <form onSubmit={submitWaitlist} className="mt-3 grid gap-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <label htmlFor="query-name" className="text-sm font-semibold text-[#071014]/68">
                  Name
                </label>
                <Input
                  id="query-name"
                  name="name"
                  required
                  placeholder="Dr. John Doe"
                  className="h-12 rounded-2xl border-[#0f7896]/14 bg-cyan-50/60"
                />
              </div>
              <div className="space-y-2">
                <label htmlFor="query-email" className="text-sm font-semibold text-[#071014]/68">
                  Email
                </label>
                <Input
                  id="query-email"
                  name="email"
                  type="email"
                  required
                  placeholder="you@example.com"
                  className="h-12 rounded-2xl border-[#0f7896]/14 bg-cyan-50/60"
                />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-[0.8fr_1.2fr]">
              <div className="space-y-2">
                <label htmlFor="query-country" className="text-sm font-semibold text-[#071014]/68">
                  Country
                </label>
                <Select value={country} onValueChange={setCountry}>
                  <SelectTrigger id="query-country" className="h-12 w-full rounded-2xl border-[#0f7896]/14 bg-cyan-50/60">
                    <SelectValue placeholder="Country" />
                  </SelectTrigger>
                  <SelectContent className="max-h-72">
                    {countries.map((country) => (
                      <SelectItem
                        key={`${country.label}-${country.value}`}
                        value={country.value}
                      >
                        {country.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <label htmlFor="query-phone" className="text-sm font-semibold text-[#071014]/68">
                  Number
                </label>
                <Input
                  id="query-phone"
                  name="phone"
                  type="tel"
                  required
                  placeholder="98765 43210"
                  onChange={(event) => {
                    event.currentTarget.value = getPhoneDigits(event.currentTarget.value).slice(
                      0,
                      10
                    );
                  }}
                  className="h-12 rounded-2xl border-[#0f7896]/14 bg-cyan-50/60"
                />
              </div>
            </div>

            <div className="space-y-2">
              <label htmlFor="query-title" className="text-sm font-semibold text-[#071014]/68">
                Title
              </label>
              <Input
                id="query-title"
                name="title"
                placeholder="Urologist, resident, doctor, educator..."
                className="h-12 rounded-2xl border-[#0f7896]/14 bg-cyan-50/60"
              />
            </div>

            <div className="space-y-2">
              <label htmlFor="query-institute" className="text-sm font-semibold text-[#071014]/68">
                Current Institute/Trust
              </label>
              <Input
                id="query-institute"
                name="currentInstitute"
                placeholder="NHS Trust, hospital, medical college..."
                className="h-12 rounded-2xl border-[#0f7896]/14 bg-cyan-50/60"
              />
            </div>

            <div className="space-y-2">
              <label htmlFor="query-note" className="text-sm font-semibold text-[#071014]/68">
                Your query
              </label>
              <Textarea
                id="query-note"
                name="note"
                required
                placeholder="How can we help you?"
                className="min-h-28 rounded-2xl border-[#0f7896]/14 bg-cyan-50/60"
              />
            </div>

            {error && <p className="text-sm font-semibold text-red-500">{error}</p>}

            <Button
              type="submit"
              disabled={status === "submitting"}
              className="mt-2 rounded-2xl bg-gradient-to-r from-[#0f7896] to-[#1294ba] py-6 text-base font-extrabold text-white hover:from-[#1294ba] hover:to-[#0f7896]"
            >
              {status === "submitting" ? "Sending..." : "Send Query"}
              <Send className="h-4 w-4" />
            </Button>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
