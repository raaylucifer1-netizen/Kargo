"use client";
import { Eye, EyeOff } from "lucide-react";
import { useState, type InputHTMLAttributes, type ReactNode } from "react";

interface HoldPasswordInputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "type"> {
  leftIcon?: ReactNode;
  hasError?: boolean;
}

export default function HoldPasswordInput({
  leftIcon,
  hasError,
  className = "",
  style,
  ...props
}: HoldPasswordInputProps) {
  const [peeking, setPeeking] = useState(false);

  const reveal = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    setPeeking(true);
  };
  const hide = () => setPeeking(false);

  return (
    <div className="relative">
      {leftIcon}
      <input
        {...props}
        type={peeking ? "text" : "password"}
        className={`w-full rounded-lg border ${leftIcon ? "pl-10" : "pl-3.5"} pr-10 py-2.5 text-sm focus:border-emerald-500 focus:outline-none ${className}`}
        style={{
          backgroundColor: "var(--kg-field)",
          borderColor: hasError ? "#ef4444" : "var(--kg-border)",
          color: "var(--kg-ink)",
          ...style,
        }}
      />
      <button
        type="button"
        tabIndex={-1}
        aria-label="Hold to reveal password"
        title="Hold to view password"
        onPointerDown={reveal}
        onPointerUp={hide}
        onPointerLeave={hide}
        onPointerCancel={hide}
        onBlur={hide}
        onContextMenu={(e) => e.preventDefault()}
        className="absolute right-2.5 top-1/2 -translate-y-1/2 select-none rounded p-1 transition-colors"
        style={{ color: peeking ? "#10b981" : "var(--kg-muted)", touchAction: "none" }}
      >
        {peeking ? <Eye size={16} /> : <EyeOff size={16} />}
      </button>
    </div>
  );
}
