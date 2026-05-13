"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import ReactDOM from "react-dom";
import { Search, ChevronDown, X, Check, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

export interface SelectOption {
  id: string;
  label: string;
  subtitle?: string;
  badge?: string;
}

interface SearchSelectProps {
  placeholder?: string;
  value?: SelectOption | null;
  onChange: (opt: SelectOption | null) => void;
  /** Called with search string, must return options list */
  onSearch: (query: string) => Promise<SelectOption[]>;
  disabled?: boolean;
  clearable?: boolean;
  className?: string;
}

export function SearchSelect({
  placeholder = "Search…",
  value,
  onChange,
  onSearch,
  disabled,
  clearable = true,
  className,
}: SearchSelectProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [options, setOptions] = useState<SelectOption[]>([]);
  const [loading, setLoading] = useState(false);
  const [dropdownStyle, setDropdownStyle] = useState<React.CSSProperties>({});
  const wrapRef = useRef<HTMLDivElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Close on outside click — must check both the trigger wrapper AND the portal dropdown
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      const target = e.target as Node;
      const insideTrigger = wrapRef.current?.contains(target);
      const insideDropdown = dropdownRef.current?.contains(target);
      if (!insideTrigger && !insideDropdown) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  // Search on query change (debounced)
  const doSearch = useCallback(
    (q: string) => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
      debounceRef.current = setTimeout(async () => {
        setLoading(true);
        try {
          const results = await onSearch(q);
          setOptions(results);
        } catch {
          setOptions([]);
        } finally {
          setLoading(false);
        }
      }, 250);
    },
    [onSearch]
  );

  const handleOpen = () => {
    if (disabled) return;
    if (wrapRef.current) {
      const rect = wrapRef.current.getBoundingClientRect();
      setDropdownStyle({
        position: "fixed",
        top: rect.bottom + 4,
        left: rect.left,
        width: rect.width,
        zIndex: 99999,
      });
    }
    setOpen(true);
    setQuery("");
    doSearch("");
    setTimeout(() => inputRef.current?.focus(), 50);
  };

  const handleSelect = (opt: SelectOption) => {
    onChange(opt);
    setOpen(false);
    setQuery("");
  };

  return (
    <div ref={wrapRef} className={cn("relative", className)}>
      {/* Trigger */}
      <button
        type="button"
        onClick={handleOpen}
        disabled={disabled}
        className={cn(
          "w-full flex items-center gap-2 h-9 px-3 rounded-lg border text-[13px] text-left transition-colors",
          disabled
            ? "bg-slate-100 border-slate-200 cursor-not-allowed text-slate-400"
            : "bg-white border-slate-200 hover:border-slate-300 text-slate-700"
        )}
      >
        <span className="flex-1 truncate">
          {value ? (
            <span className="text-slate-900 font-medium">{value.label}</span>
          ) : (
            <span className="text-slate-400">{placeholder}</span>
          )}
        </span>
        {clearable && value && !disabled ? (
          <span
            role="button"
            onClick={(e) => { e.stopPropagation(); onChange(null); }}
            className="text-slate-400 hover:text-slate-700 flex-shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </span>
        ) : (
          <ChevronDown className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" />
        )}
      </button>

      {/* Dropdown — portal-rendered at document root to escape overflow:hidden parents */}
      {open && typeof document !== "undefined" && ReactDOM.createPortal(
        <div
          ref={dropdownRef}
          style={dropdownStyle}
          className="bg-white border border-slate-200 rounded-xl shadow-2xl overflow-hidden"
        >
          {/* Search input */}
          <div className="flex items-center gap-2 px-3 py-2 border-b border-slate-100">
            <Search className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" />
            <input
              ref={inputRef}
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                doSearch(e.target.value);
              }}
              placeholder="Search…"
              className="flex-1 text-[13px] bg-transparent text-slate-800 placeholder:text-slate-400 focus:outline-none"
            />
            {loading && <Loader2 className="w-3.5 h-3.5 text-slate-400 animate-spin" />}
          </div>

          {/* Options */}
          <div className="max-h-52 overflow-y-auto">
            {options.length === 0 && !loading ? (
              <div className="px-3 py-6 text-center text-[12px] text-slate-400">
                No results found
              </div>
            ) : (
              options.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => handleSelect(opt)}
                  className={cn(
                    "w-full flex items-center gap-2 px-3 py-2 text-left hover:bg-slate-50 transition-colors",
                    value?.id === opt.id && "bg-blue-50"
                  )}
                >
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-[13px] font-medium text-slate-800 truncate">{opt.label}</span>
                      {opt.badge && (
                        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-slate-100 text-slate-500 flex-shrink-0">
                          {opt.badge}
                        </span>
                      )}
                    </div>
                    {opt.subtitle && (
                      <p className="text-[11px] text-slate-400 truncate">{opt.subtitle}</p>
                    )}
                  </div>
                  {value?.id === opt.id && (
                    <Check className="w-3.5 h-3.5 text-blue-500 flex-shrink-0" />
                  )}
                </button>
              ))
            )}
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}