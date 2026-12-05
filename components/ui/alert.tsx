import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

const TONES = {
  info: "border-primary/30 bg-secondary text-secondary-foreground",
  warning: "border-possible-foreground/30 bg-possible text-possible-foreground",
  error: "border-destructive/40 bg-card text-destructive",
};

export function Alert({ className, tone = "info", ...props }: ComponentProps<"div"> & { tone?: keyof typeof TONES }) {
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={cn("flex items-start gap-3 rounded-lg border px-4 py-3 text-base [&>svg]:mt-1 [&>svg]:size-5 [&>svg]:shrink-0", TONES[tone], className)}
      {...props}
    />
  );
}
