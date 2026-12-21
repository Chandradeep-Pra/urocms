"use client";

import { useState, type ComponentType } from "react";
import { StoreButton } from "./StoreButton";
import type { Store } from "./LaunchSoonDialog";

type LaunchSoonDialogProps = {
  store: Store;
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

export function LazyLaunchSoonDialog({
  store,
  icon,
  eyebrow,
  label,
  className,
}: {
  store: Store;
  icon: string;
  eyebrow: string;
  label: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [DialogComponent, setDialogComponent] =
    useState<ComponentType<LaunchSoonDialogProps> | null>(null);

  async function openDialog() {
    setOpen(true);
    if (!DialogComponent) {
      const launchSoonDialog = await import("./LaunchSoonDialog");
      setDialogComponent(() => launchSoonDialog.LaunchSoonDialog);
    }
  }

  return (
    <>
      <StoreButton
        type="button"
        icon={icon}
        eyebrow={eyebrow}
        label={label}
        className={className}
        onClick={openDialog}
      />
      {open && DialogComponent ? (
        <DialogComponent
          store={store}
          open={open}
          onOpenChange={setOpen}
        />
      ) : null}
    </>
  );
}
