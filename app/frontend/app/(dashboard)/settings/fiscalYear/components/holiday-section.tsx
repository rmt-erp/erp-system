"use client";

import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import {
  PartyPopper,
  Plus,
  Trash2,
  Loader2,
  CalendarDays,
  X,
  Pencil,
} from "lucide-react";

import { Holiday } from "@travel-erp/types";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { DatePickerInput } from "@/components/ui/date-picker-input";
import { Can } from "@/components/can";
import { useToast } from "@/hooks/use-toast";
import { holidayApi } from "@/lib/api/clientApi";
import { formatDateForDisplay } from "@/lib/date-format";

interface HolidaySectionProps {
  fiscalYearId?: string;
  fyName?: string;
  isFyClosed?: boolean;
}

export function HolidaySection({
  fiscalYearId,
  fyName,
  isFyClosed = false,
}: HolidaySectionProps) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const queryKey = ["holidays", fiscalYearId ?? "all"];

  // ── Data ───────────────────────────────────────────────────────
  const { data: holidays = [], isLoading } = useQuery({
    queryKey,
    queryFn: () => holidayApi.getAll(fiscalYearId),
    enabled: !!fiscalYearId,
  });

  // ── Form state ─────────────────────────────────────────────────
  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState("");
  const [date, setDate] = useState("");
  const [description, setDescription] = useState("");
  const [editingHoliday, setEditingHoliday] = useState<Holiday | null>(null);

  const resetForm = () => {
    setName("");
    setDate("");
    setDescription("");
    setEditingHoliday(null);
    setShowForm(false);
  };

  // ── Mutations ──────────────────────────────────────────────────
  const createHoliday = useMutation({
    mutationFn: (dto: {
      name: string;
      date: string;
      description?: string;
      fiscalYearId?: string;
    }) => holidayApi.create(dto),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey });
      toast({ title: "Holiday added" });
      resetForm();
    },
    onError: (e: Error) =>
      toast({
        title: "Failed to add holiday",
        description: e.message,
        variant: "destructive",
      }),
  });

  const updateHoliday = useMutation({
    mutationFn: ({
      id,
      dto,
    }: {
      id: string;
      dto: Partial<{ name: string; date: string; description: string }>;
    }) => holidayApi.update(id, dto),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey });
      toast({ title: "Holiday updated" });
      resetForm();
    },
    onError: (e: Error) =>
      toast({
        title: "Failed to update holiday",
        description: e.message,
        variant: "destructive",
      }),
  });

  const deleteHoliday = useMutation({
    mutationFn: (id: string) => holidayApi.delete(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey });
      toast({ title: "Holiday removed" });
    },
    onError: (e: Error) =>
      toast({
        title: "Failed to delete holiday",
        description: e.message,
        variant: "destructive",
      }),
  });

  // ── Handlers ───────────────────────────────────────────────────
  const handleSubmit = () => {
    if (!name.trim() || !date) return;
    if (isFyClosed) {
      toast({
        title: "Fiscal year is closed",
        description: "Holiday changes are disabled for closed fiscal years.",
      });
      return;
    }
    if (editingHoliday) {
      updateHoliday.mutate({
        id: editingHoliday.id,
        dto: {
          name: name.trim(),
          date,
          description: description.trim() || undefined,
        },
      });
    } else {
      createHoliday.mutate({
        name: name.trim(),
        date,
        description: description.trim() || undefined,
        fiscalYearId,
      });
    }
  };

  const handleEditClick = (holiday: Holiday) => {
    if (isFyClosed) {
      toast({
        title: "Fiscal year is closed",
        description: "Holiday changes are disabled for closed fiscal years.",
      });
      return;
    }
    setEditingHoliday(holiday);
    setName(holiday.name);
    setDate(holiday.dateAd.split("T")[0]);
    setDescription(holiday.description || "");
    setShowForm(true);
  };

  // ── Sorted + grouped holidays ──────────────────────────────────
  const sorted = [...holidays].sort(
    (a, b) => new Date(a.dateAd).getTime() - new Date(b.dateAd).getTime(),
  );
  const grouped = sorted.reduce<Record<string, Holiday[]>>((acc, h) => {
    const month = format(new Date(h.dateAd), "MMMM yyyy");
    if (!acc[month]) acc[month] = [];
    acc[month].push(h);
    return acc;
  }, {});

  const fmtShort = (d: string) => {
    try {
      return formatDateForDisplay(d);
    } catch {
      return d;
    }
  };

  // ── Render ─────────────────────────────────────────────────────
  return (
    <section className="overflow-hidden border shadow-sm rounded-xl bg-card">
      {/* Header */}
      <div className="flex items-center justify-between px-5 py-4 border-b bg-gradient-to-r from-amber-50 to-yellow-50 dark:from-amber-950/20 dark:to-yellow-950/20">
        <div className="flex items-center gap-2.5">
          <div className="flex items-center justify-center w-8 h-8 rounded-lg bg-amber-100 dark:bg-amber-900/40">
            <PartyPopper className="w-4 h-4 text-amber-600 dark:text-amber-400" />
          </div>
          <div>
            <h2 className="text-sm font-semibold">
              Public holidays{fyName ? ` — ${fyName}` : ""}
            </h2>
            <p className="text-[11px] text-muted-foreground">
              {holidays.length} holiday{holidays.length !== 1 ? "s" : ""}{" "}
              configured
            </p>
          </div>
        </div>

        <Can permissions={["fiscalYear.manage", "settings.manage"]}>
          <Button
            size="sm"
            variant={showForm ? "secondary" : "outline"}
            onClick={() => {
              if (isFyClosed) return;
              if (showForm && editingHoliday) resetForm();
              else setShowForm(!showForm);
            }}
            className="h-8 text-xs"
            disabled={isFyClosed}
          >
            {showForm ? (
              <>
                <X className="mr-1.5 h-3.5 w-3.5" /> Cancel
              </>
            ) : (
              <>
                <Plus className="mr-1.5 h-3.5 w-3.5" />
                {isFyClosed ? "FY closed" : "Add holiday"}
              </>
            )}
          </Button>
        </Can>
      </div>

      {/* Add / edit form */}
      {showForm && (
        <div className="p-4 border-b bg-amber-50/30 dark:bg-amber-950/10">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
            <div className="sm:col-span-4">
              <label className="block mb-1 text-xs font-medium text-muted-foreground">
                Holiday name *
              </label>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Dashain"
                disabled={isFyClosed}
                className="w-full px-3 text-sm border rounded-lg outline-none h-9 bg-background focus:ring-2 focus:ring-primary/20"
              />
            </div>
            <div className="sm:col-span-3">
              <label className="block mb-1 text-xs font-medium text-muted-foreground">
                Date *
              </label>
              <DatePickerInput
                value={date}
                onChange={setDate}
                disabled={isFyClosed}
              />
            </div>
            <div className="sm:col-span-3">
              <label className="block mb-1 text-xs font-medium text-muted-foreground">
                Description
              </label>
              <input
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Optional note"
                disabled={isFyClosed}
                className="w-full px-3 text-sm border rounded-lg outline-none h-9 bg-background focus:ring-2 focus:ring-primary/20"
              />
            </div>
            <div className="flex items-end sm:col-span-2">
              <Can permissions={["fiscalYear.manage", "settings.manage"]}>
                <Button
                  size="sm"
                  onClick={handleSubmit}
                  disabled={
                    isFyClosed ||
                    createHoliday.isPending ||
                    updateHoliday.isPending ||
                    !name.trim() ||
                    !date
                  }
                  className="w-full h-9"
                >
                  {createHoliday.isPending || updateHoliday.isPending ? (
                    <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                  ) : editingHoliday ? (
                    <Pencil className="mr-1.5 h-3.5 w-3.5" />
                  ) : (
                    <Plus className="mr-1.5 h-3.5 w-3.5" />
                  )}
                  {editingHoliday ? "Update" : "Add"}
                </Button>
              </Can>
            </div>
          </div>
        </div>
      )}

      {/* Body */}
      <div className="p-4">
        {isLoading ? (
          <div className="flex justify-center py-10">
            <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
          </div>
        ) : !fiscalYearId ? (
          <p className="py-10 text-sm text-center text-muted-foreground">
            Select a fiscal year to view holidays.
          </p>
        ) : holidays.length === 0 ? (
          <div className="py-10 text-center">
            <CalendarDays className="w-10 h-10 mx-auto text-muted-foreground/40" />
            <p className="mt-3 text-sm text-muted-foreground">
              No holidays added yet for this fiscal year.
            </p>
            <Can permissions={["fiscalYear.manage", "settings.manage"]}>
              {!showForm && (
                <Button
                  size="sm"
                  variant="outline"
                  className="mt-3"
                  onClick={() => {
                    if (!isFyClosed) setShowForm(true);
                  }}
                  disabled={isFyClosed}
                >
                  <Plus className="mr-1.5 h-3.5 w-3.5" /> Add first holiday
                </Button>
              )}
            </Can>
          </div>
        ) : (
          <div className="space-y-4">
            {Object.entries(grouped).map(([month, items]) => (
              <div key={month}>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground mb-2">
                  {month}
                </p>
                <div className="space-y-1">
                  {items.map((h) => {
                    const isDeleting =
                      deleteHoliday.isPending &&
                      deleteHoliday.variables === h.id;
                    return (
                      <div
                        key={h.id}
                        className="group flex items-center gap-3 rounded-lg border px-3 py-2.5 transition-colors hover:bg-muted/30"
                      >
                        <div className="flex items-center justify-center rounded-lg h-9 w-9 shrink-0 bg-amber-100/50 dark:bg-amber-900/20">
                          <span className="text-xs font-bold text-amber-600 dark:text-amber-400">
                            {format(new Date(h.dateAd), "dd")}
                          </span>
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2">
                            <p className="text-sm font-medium truncate">
                              {h.name}
                            </p>
                            {h.isRecurring && (
                              <Badge
                                variant="secondary"
                                className="text-[9px] shrink-0"
                              >
                                Recurring
                              </Badge>
                            )}
                          </div>
                          <p className="text-[11px] text-muted-foreground">
                            {fmtShort(h.dateAd)}
                            {h.description ? ` · ${h.description}` : ""}
                          </p>
                        </div>

                        {/* Edit / delete only for settings.manage + open FY */}
                        {!isFyClosed && (
                          <Can permissions={["fiscalYear.manage", "settings.manage"]}>
                            <div className="flex items-center gap-1">
                              <button
                                onClick={() => handleEditClick(h)}
                                className="shrink-0 rounded-md p-1.5 text-muted-foreground opacity-0 transition-all hover:bg-blue-100 hover:text-blue-600 group-hover:opacity-100 dark:hover:bg-blue-950/30 dark:hover:text-blue-400"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </button>
                              <button
                                onClick={() => deleteHoliday.mutate(h.id)}
                                disabled={isDeleting}
                                className="shrink-0 rounded-md p-1.5 text-muted-foreground opacity-0 transition-all hover:bg-red-100 hover:text-red-600 group-hover:opacity-100 dark:hover:bg-red-950/30 dark:hover:text-red-400"
                              >
                                {isDeleting ? (
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                ) : (
                                  <Trash2 className="h-3.5 w-3.5" />
                                )}
                              </button>
                            </div>
                          </Can>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
