import React from "react";
import { cn } from "@/lib/utils";

interface BrandLogoProps {
  className?: string;
  size?: "sm" | "md" | "lg";
  variant?: "auto" | "dark" | "light-badge";
}

export function BrandLogo({ className, size = "md", variant = "auto" }: BrandLogoProps) {
  const heights = {
    sm: "h-7",
    md: "h-9",
    lg: "h-14",
  };

  if (variant === "dark") {
    return (
      <div className={cn("inline-flex items-center select-none", className)}>
        <img
          src="/brand/finvy-logo-dark.png"
          alt="FINVY"
          draggable={false}
          className={cn(heights[size], "w-auto object-contain")}
        />
      </div>
    );
  }

  if (variant === "light-badge") {
    return (
      <div
        className={cn(
          "inline-flex items-center rounded-2xl bg-white px-3 py-1.5 shadow-lg",
          className
        )}
      >
        <img
          src="/brand/finvy-logo-light.png"
          alt="FINVY — Your Money. Your Control."
          draggable={false}
          className={cn(heights[size], "w-auto object-contain")}
        />
      </div>
    );
  }

  // Uses the HD official FINVY logo (white+gradient on dark surfaces, navy+gradient on light surfaces)
  return (
    <div className={cn("inline-flex items-center select-none", className)}>
      <img
        src="/brand/finvy-logo-dark.png"
        alt="FINVY"
        draggable={false}
        className={cn(heights[size], "w-auto object-contain hidden dark:block")}
      />
      <img
        src="/brand/finvy-logo-light.png"
        alt="FINVY"
        draggable={false}
        className={cn(heights[size], "w-auto object-contain block dark:hidden")}
      />
    </div>
  );
}
