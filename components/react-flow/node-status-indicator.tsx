import { type ReactNode } from "react";
import { LoaderCircle } from "lucide-react";

import { cn } from "@/lib/utils";

export type NodeStatus = "loading" | "success" | "error" | "initial";

export type NodeStatusVariant = "overlay" | "border";

export type NodeStatusIndicatorProps = {
  status?: NodeStatus;
  variant?: NodeStatusVariant;
  children: ReactNode;
  className?: string
};

export const SpinnerLoadingIndicator = ({
  children,
}: {
  children: ReactNode;
}) => {
  return (
    <div className="relative">
      <StatusBorder className="border-blue-700/40">{children}</StatusBorder>

      <div className="bg-background/50 backdrop-blur-xs absolute inset-0 z-50 rounded-[9px]" />
      <div className="absolute inset-0 z-50">
        <span className="absolute left-[calc(50%-1.25rem)] top-[calc(50%-1.25rem)] inline-block h-10 w-10 animate-ping rounded-full bg-blue-700/20" />

        <LoaderCircle className="absolute left-[calc(50%-0.75rem)] top-[calc(50%-0.75rem)] size-6 animate-spin text-blue-700" />
      </div>
    </div>
  );
};

/**
 * The ring around a step that is running: a bright arc going round a faint ring, over a soft glow. It sits in the
 * same place as the green and red borders of a finished step (2px outside it, the step drawn over its inner half),
 * so a step looks the same size whatever it is doing.
 *
 * The arc is a turning square behind the step, sized from the ring's own width and height (see .node-ring-sweep in
 * globals.css), so it reaches every edge of a tall step too. It used to be sized from the step's width alone, which
 * left the top and bottom of For each and If/Else bare, and it defined a global `@keyframes spin` that made every
 * other spinner on the page jump while a step ran.
 */
export const BorderLoadingIndicator = ({
  children,
  className
}: {
  children: ReactNode;
  className?: string
}) => {
  return (
    <>
      <div
        aria-hidden
        className={cn("node-ring-glow pointer-events-none absolute -inset-0.5 rounded-lg shadow-[0_0_14px_2px_rgb(37_99_235/0.5)]", className)}
      />
      <div
        aria-hidden
        className={cn("pointer-events-none absolute -inset-0.5 overflow-hidden rounded-lg bg-blue-600/25 [container-type:size]", className)}
      >
        <div className="node-ring-sweep" />
      </div>
      {children}
    </>
  );
};

const StatusBorder = ({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) => {
  return (
    <>
      <div
        className={cn(
          "absolute -left-[2px] -top-[2px] h-[calc(100%+4px)] w-[calc(100%+4px)] rounded-lg border-[4px]",
          className,
        )}
      />
      {children}
    </>
  );
};

export const NodeStatusIndicator = ({
  status,
  variant = "border",
  children,
  className
}: NodeStatusIndicatorProps) => {
  switch (status) {
    case "loading":
      switch (variant) {
        case "overlay":
          return <SpinnerLoadingIndicator>{children}</SpinnerLoadingIndicator>;
        case "border":
          return <BorderLoadingIndicator className={className}>{children}</BorderLoadingIndicator>;
        default:
          return <>{children}</>;
      }
    case "success":
      return (
        <StatusBorder className={cn("border-emerald-600/50", className)}>{children}</StatusBorder>
      );
    case "error":
      return <StatusBorder className={cn("border-red-400/50", className)}>{children}</StatusBorder>;
    default:
      return <>{children}</>;
  }
};
