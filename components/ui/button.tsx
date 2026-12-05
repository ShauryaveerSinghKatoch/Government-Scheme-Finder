import { cva, type VariantProps } from "class-variance-authority";
import { Slot } from "radix-ui";
import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 rounded-lg text-base font-semibold transition-colors disabled:opacity-50 [&_svg]:size-5 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground hover:bg-primary-deep",
        secondary: "bg-secondary text-secondary-foreground hover:bg-secondary/70",
        outline: "border-2 border-primary bg-card text-primary hover:bg-accent",
        ghost: "text-primary hover:bg-accent",
        destructive: "bg-destructive text-destructive-foreground hover:bg-destructive/90",
      },
      // At least 44px on touch screens; tighter where a mouse is the usual pointer.
      size: {
        default: "min-h-12 px-5 py-2 xl:min-h-10 xl:px-4 xl:py-1.5",
        sm: "min-h-11 px-4 py-1.5 xl:min-h-9 xl:px-3 xl:py-1 xl:text-sm xl:[&_svg]:size-4",
        icon: "size-12 xl:size-10",
      },
    },
    defaultVariants: { variant: "default", size: "default" },
  },
);

type ButtonProps = ComponentProps<"button"> & VariantProps<typeof buttonVariants> & { asChild?: boolean };

export function Button({ className, variant, size, asChild = false, type = "button", ...props }: ButtonProps) {
  const Comp = asChild ? Slot.Root : "button";
  return (
    <Comp className={cn(buttonVariants({ variant, size }), className)} {...(asChild ? {} : { type })} {...props} />
  );
}
