"use client";

import { X } from "lucide-react";
import { Dialog as DialogPrimitive } from "radix-ui";
import { useRef, type ComponentProps, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export const Sheet = DialogPrimitive.Root;

const SIDES = { left: "left-0 border-r", right: "right-0 border-l" };

interface Props extends Omit<ComponentProps<typeof DialogPrimitive.Content>, "title"> {
  side: keyof typeof SIDES;
  title: ReactNode;
  closeLabel: string;
}

/** A drawer from the side of the screen, with a fixed header and a scrolling body. */
export function SheetContent({ side, title, closeLabel, className, children, ...props }: Props) {
  // Sheets are opened from state, not by a Radix trigger, so the way back for the focus is kept here.
  const opener = useRef<Element | null>(null);
  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay className="fixed inset-0 z-40 bg-foreground/50" />
      <DialogPrimitive.Content
        aria-describedby={undefined}
        className={cn("fixed inset-y-0 z-50 flex w-full flex-col bg-card", SIDES[side], className)}
        onOpenAutoFocus={() => {
          opener.current = document.activeElement;
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          if (opener.current instanceof HTMLElement) opener.current.focus();
        }}
        {...props}
      >
        <header className="flex items-start gap-3 border-b px-5 py-4">
          <DialogPrimitive.Title className="min-w-0 flex-1 text-xl font-bold">{title}</DialogPrimitive.Title>
          <DialogPrimitive.Close asChild>
            <Button variant="ghost" size="icon" aria-label={closeLabel} className="-my-1 -mr-2 shrink-0"><X aria-hidden /></Button>
          </DialogPrimitive.Close>
        </header>
        <div className="relative min-h-0 flex-1 overflow-y-auto px-5 py-5">{children}</div>
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  );
}
