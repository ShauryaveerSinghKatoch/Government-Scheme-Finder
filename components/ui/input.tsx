import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

export function Input({ className, ...props }: ComponentProps<"input">) {
  return (
    <input
      className={cn(
        "min-h-12 w-full min-w-0 rounded-lg border-2 border-input bg-card px-4 xl:min-h-10 xl:px-3 text-base placeholder:text-muted-foreground disabled:opacity-60 aria-invalid:border-destructive",
        className,
      )}
      {...props}
    />
  );
}
