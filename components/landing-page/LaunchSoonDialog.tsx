"use client";

import Image from "next/image";
import { ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

const stores = {
  apple: {
    name: "App Store",
    url: "https://apps.apple.com/app/urologics/id6777512648",
    qr: "/urologics-app-store-qr.png",
  },
  google: {
    name: "Google Play",
    url: "https://play.google.com/store/apps/details?id=com.urologics.app&pcampaignid=web_share",
    qr: "/urologics-play-store-qr.png",
  },
};

export type Store = keyof typeof stores;

export function LaunchSoonDialog({ store, open, onOpenChange }: {
  store: Store;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const selected = stores[store];
  return <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent className="rounded-[32px] border border-[#0f7896]/15 bg-white p-6 shadow-[0_24px_70px_rgba(15,120,150,0.18)] sm:max-w-md">
      <DialogHeader className="items-center text-center sm:text-center">
        <DialogTitle className="text-2xl font-extrabold tracking-tight text-[#071014]">Install Urologics</DialogTitle>
        <DialogDescription className="text-[#071014]/65">Scan the QR code to install from {selected.name}, or open the store directly.</DialogDescription>
      </DialogHeader>
      <div className="flex flex-col items-center gap-5 py-3">
        <div className="rounded-2xl border border-[#0f7896]/15 bg-white p-3">
          <Image src={selected.qr} alt={`QR code to install Urologics from ${selected.name}`} width={220} height={220} unoptimized className="h-auto w-52" />
        </div>
        <Button asChild className="w-full rounded-2xl bg-gradient-to-r from-[#0f7896] to-[#1294ba] py-6 font-bold text-white hover:from-[#1294ba] hover:to-[#0f7896]">
          <a href={selected.url} target="_blank" rel="noopener noreferrer">Open {selected.name}<ExternalLink className="h-4 w-4" /></a>
        </Button>
      </div>
    </DialogContent>
  </Dialog>;
}
