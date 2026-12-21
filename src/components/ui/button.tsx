import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "@/lib/utils"
import { Slot } from "radix-ui"

const buttonVariants = cva(
  "inline-flex shrink-0 items-center justify-center gap-2 rounded-[var(--fc-radius-button)] text-sm font-medium whitespace-nowrap transition-all outline-none focus-visible:ring-2 focus-visible:ring-[var(--fc-study-primary)] focus-visible:ring-offset-[3px] disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-destructive/20 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default:
          "bg-[var(--fc-study-primary)] text-[var(--fc-study-on-primary)] hover:bg-[var(--fc-study-hover)] active:bg-[var(--fc-study-pressed)]",
        explore:
          "bg-[var(--fc-explore-gold)] text-[var(--fc-explore-on-gold)] hover:bg-[var(--fc-explore-gold-hover)] active:bg-[var(--fc-explore-gold-pressed)] font-semibold",
        accent:
          "bg-[var(--fc-study-primary)] text-[var(--fc-study-on-primary)] hover:bg-[var(--fc-study-hover)] active:bg-[var(--fc-study-pressed)] shadow-xs",
        caution:
          "bg-[var(--fc-study-pending-bg)] text-[var(--fc-study-pending)] border border-[var(--fc-study-pending)]/30 hover:opacity-90",
        destructive:
          "bg-[var(--fc-study-error)] text-[var(--fc-study-on-primary)] hover:opacity-90 focus-visible:ring-[var(--fc-study-error)]/30",
        outline:
          "border border-[var(--fc-study-divider)] bg-[var(--fc-study-surface)] text-[var(--fc-study-text)] shadow-xs hover:bg-[var(--fc-study-workspace)]",
        secondary:
          "bg-[var(--fc-study-workspace)] text-[var(--fc-study-text)] hover:bg-[var(--fc-study-selected)]",
        ghost:
          "text-[var(--fc-study-text)] hover:bg-[var(--fc-study-selected)]",
        link: "text-[var(--fc-study-primary)] underline-offset-4 hover:underline",
      },
      size: {
        default: "min-h-[var(--fc-tap-min)] h-11 px-4 py-2 rounded-[var(--fc-radius-button)] has-[>svg]:px-3.5",
        xs: "h-7 pointer-coarse:min-h-[var(--fc-tap-min)] pointer-coarse:min-w-[var(--fc-tap-min)] gap-1 rounded-[var(--fc-radius-button)] px-2 text-xs has-[>svg]:px-1.5 [&_svg:not([class*='size-'])]:size-3",
        sm: "min-h-[var(--fc-tap-min)] h-11 gap-1.5 rounded-[var(--fc-radius-button)] px-3.5 has-[>svg]:px-3",
        lg: "min-h-12 h-12 rounded-[var(--fc-radius-option)] px-6 text-[15px] has-[>svg]:px-4",
        icon: "min-h-[var(--fc-tap-min)] min-w-[var(--fc-tap-min)] size-11 rounded-[var(--fc-radius-button)]",
        "icon-xs": "size-7 pointer-coarse:min-h-[var(--fc-tap-min)] pointer-coarse:min-w-[var(--fc-tap-min)] rounded-[var(--fc-radius-button)] [&_svg:not([class*='size-'])]:size-3",
        "icon-sm": "min-h-[var(--fc-tap-min)] min-w-[var(--fc-tap-min)] size-11 rounded-[var(--fc-radius-button)]",
        "icon-lg": "size-12 rounded-[var(--fc-radius-option)]",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

function Button({
  className,
  variant = "default",
  size = "default",
  asChild = false,
  ...props
}: React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean
  }) {
  const Comp = asChild ? Slot.Root : "button"

  return (
    <Comp
      data-slot="button"
      data-variant={variant}
      data-size={size}
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  )
}

export { Button, buttonVariants }
