import { Icon } from "@iconify/react";
import type { CSSProperties } from "react";

export interface SuiteIconProps {
  icon: string;
  size?: number;
  className?: string;
  style?: CSSProperties;
  ariaLabel?: string;
}

export function SuiteIcon({
  icon,
  size = 16,
  className,
  style,
  ariaLabel,
}: SuiteIconProps) {
  return (
    <Icon
      icon={icon}
      width={size}
      height={size}
      className={className ? `ccr-suite-icon ${className}` : "ccr-suite-icon"}
      style={{
        display: "inline-flex",
        flexShrink: 0,
        verticalAlign: "middle",
        ...style,
      }}
      aria-label={ariaLabel}
      aria-hidden={ariaLabel ? undefined : true}
    />
  );
}
