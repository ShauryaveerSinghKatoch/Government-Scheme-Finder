import { ChevronDown } from "lucide-react";
import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

/** The device's own picker: familiar, fast and keyboard friendly. */
export function NativeSelect({ className, ...props }: ComponentProps<"select">) {
  return (
    <span className="relative inline-flex w-full">
      <select
        className={cn(
          "min-h-12 w-full appearance-none rounded-lg border-2 border-input bg-card py-2 pr-10 pl-4 xl:min-h-10 xl:py-1 xl:pl-3 text-base text-foreground disabled:opacity-60",
          className,
        )}
        {...props}
      />
      <ChevronDown aria-hidden className="pointer-events-none absolute top-1/2 right-3 size-5 -translate-y-1/2 text-foreground" />
    </span>
  );
}
