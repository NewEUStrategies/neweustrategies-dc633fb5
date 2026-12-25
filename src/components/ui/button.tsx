import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-[6px] text-sm font-medium cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50 disabled:cursor-not-allowed [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground shadow hover:bg-primary/90",
        destructive: "bg-destructive text-destructive-foreground shadow-sm hover:bg-destructive/90",
        outline:
          "border border-input bg-background shadow-sm hover:bg-accent hover:text-accent-foreground",
        secondary: "bg-secondary text-secondary-foreground shadow-sm hover:bg-secondary/80",
        ghost: "hover:bg-accent hover:text-accent-foreground",
        link: "text-primary underline-offset-4 hover:underline",
      },
      // The default height is the shared form-field dimension, so a button
      // next to an input or a select always lines up with it.
      // pointer-coarse: on touch devices every size meets the 44px (WCAG
      // 2.5.5 / HIG) target without changing the compact desktop density.
      size: {
        default: "h-(--form-field-height) px-3 py-1.5 pointer-coarse:min-h-11",
        sm: "h-7 px-2.5 py-1 text-xs pointer-coarse:min-h-11",
        lg: "h-10 px-6 pointer-coarse:min-h-11",
        icon: "h-(--form-field-height) w-(--form-field-height) pointer-coarse:min-h-11 pointer-coarse:min-w-11",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : "button";
    // Przycisk z własnym tłem: ikona ma kolor napisu, a nie kolor ikon motywu,
    // także gdy `className` podmienia tło (np. akcent z ustawień widgetu).
    const filled = !variant || variant === "default" || variant === "destructive";
    return (
      <Comp
        data-slot="button"
        data-icon-inherit={filled ? "" : undefined}
        className={cn(buttonVariants({ variant, size, className }))}
        ref={ref}
        {...props}
      />
    );
  },
);
Button.displayName = "Button";

export { Button, buttonVariants };
