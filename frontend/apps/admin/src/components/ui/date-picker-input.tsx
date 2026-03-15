"use client";

import { useEffect, useRef, useState } from "react";
import { CalendarDays } from "lucide-react";

import { Input } from "@/components/ui/input";
import { formatDateForApi, formatDateForDisplay } from "@/lib/date-format";

interface DatePickerInputProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
}

export function DatePickerInput({
  value,
  onChange,
  placeholder = "DD-MM-YYYY",
  disabled,
  className,
}: DatePickerInputProps) {
  const nativePickerRef = useRef<HTMLInputElement>(null);
  const [draftValue, setDraftValue] = useState(formatDateForDisplay(value));
  const apiValue = formatDateForApi(value);

  useEffect(() => {
    setDraftValue(formatDateForDisplay(value));
  }, [value]);

  const formatTypingValue = (raw: string) => {
    const digits = raw.replace(/\D/g, "").slice(0, 8);

    if (digits.length <= 2) return digits;
    if (digits.length <= 4) {
      return `${digits.slice(0, 2)}-${digits.slice(2)}`;
    }

    return `${digits.slice(0, 2)}-${digits.slice(2, 4)}-${digits.slice(4)}`;
  };

  const commitValue = (displayValue: string) => {
    if (!displayValue.trim()) {
      onChange("");
      return;
    }

    const apiValue = formatDateForApi(displayValue);
    if (apiValue) {
      onChange(apiValue);
      setDraftValue(formatDateForDisplay(apiValue));
    }
  };

  const openNativePicker = () => {
    if (!nativePickerRef.current || disabled) return;

    if (typeof nativePickerRef.current.showPicker === "function") {
      nativePickerRef.current.showPicker();
      return;
    }

    nativePickerRef.current.focus();
    nativePickerRef.current.click();
  };

  return (
    <div className="relative">
      <Input
        type="text"
        value={draftValue}
        onChange={(event) => {
          const next = formatTypingValue(event.target.value);
          setDraftValue(next);

          if (next.length === 10) {
            const nextApiValue = formatDateForApi(next);
            if (nextApiValue) {
              onChange(nextApiValue);
            }
          }
        }}
        onBlur={() => commitValue(draftValue)}
        placeholder={placeholder}
        inputMode="numeric"
        pattern="\\d{2}-\\d{2}-\\d{4}"
        maxLength={10}
        disabled={disabled}
        className={className}
      />

      <button
        type="button"
        onClick={openNativePicker}
        disabled={disabled}
        aria-label="Open date picker"
        className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:pointer-events-none disabled:opacity-50"
      >
        <CalendarDays className="h-4 w-4" />
      </button>

      <input
        ref={nativePickerRef}
        type="date"
        value={apiValue}
        onChange={(event) => {
          const nextApiValue = event.target.value || "";
          onChange(nextApiValue);
          setDraftValue(formatDateForDisplay(nextApiValue));
        }}
        tabIndex={-1}
        aria-hidden="true"
        disabled={disabled}
        className="pointer-events-none absolute h-0 w-0 opacity-0"
      />
    </div>
  );
}
