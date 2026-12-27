"use client";
import { Eye, EyeOff } from "lucide-react";
import { useState, type InputHTMLAttributes } from "react";

interface HoldPasswordInputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "type"> {
  hasError?: boolean;
}

export default function HoldPasswordInput({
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
      <input
        {...props}
        type={peeking ? "text" : "password"}
        className={`input pr-10 ${className}`}
        style={{
          ...(hasError ? { borderColor: "#ef4444" } : {}),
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
        className="absolute right-2.5 top-1/2 -translate-y-1/2 select-none rounded p-1 text-muted transition-colors hover:text-ink"
        style={{ ...(peeking ? { color: "#10b981" } : {}), touchAction: "none" }}
      >
        {peeking ? <Eye size={16} /> : <EyeOff size={16} />}
      </button>
    </div>
  );
}
