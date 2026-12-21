import React from "react";
import { cn } from "@/lib/utils";

export type CardProps = Readonly<React.HTMLAttributes<HTMLDivElement>>;

export function Card({ className, ...props }: CardProps) {
  return (
    <div
      className={cn("rounded-[8px] bg-sheet border border-subtle", className)}
      {...props}
    />
  );
}

export function CardHeader({ className, ...props }: CardProps) {
  return <div className={cn("p-5 pb-3 flex flex-col gap-1", className)} {...props} />;
}

export function CardTitle({
  className,
  ...props
}: Readonly<React.HTMLAttributes<HTMLHeadingElement>>) {
  return (
    <h3
      className={cn("text-[15.5px] font-semibold text-ink-primary tracking-[-0.015em]", className)}
      {...props}
    />
  );
}

export function CardDescription({
  className,
  ...props
}: Readonly<React.HTMLAttributes<HTMLParagraphElement>>) {
  return <p className={cn("text-[13px] text-ink-secondary leading-relaxed", className)} {...props} />;
}

export function CardContent({ className, ...props }: CardProps) {
  return <div className={cn("p-5 pt-2", className)} {...props} />;
}
