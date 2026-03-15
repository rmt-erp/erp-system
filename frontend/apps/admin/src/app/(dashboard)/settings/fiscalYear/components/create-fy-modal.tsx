"use client";

import { useState, useEffect } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Loader2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DatePickerInput } from "@/components/ui/date-picker-input";
import { Modal } from "@/components/ui/modal";
import { useToast } from "@/hooks/use-toast";
import { fiscalYearApi } from "@/lib/api/clientApi";

interface CreateFiscalYearModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function CreateFiscalYearModal({
  isOpen,
  onClose,
}: CreateFiscalYearModalProps) {
  const { toast } = useToast();
  const qc = useQueryClient();

  const [name, setName] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [error, setError] = useState<string | null>(null);

  const createFy = useMutation({
    mutationFn: (dto: { name: string; startDateAd: string; endDateAd: string }) =>
      fiscalYearApi.create(dto),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["fiscal-years"] });
      toast({ title: "Fiscal year created successfully" });
      handleClose();
    },
    onError: (e: Error) =>
      toast({
        title: "Failed to create fiscal year",
        description: e.message,
        variant: "destructive",
      }),
  });

  useEffect(() => {
    if (isOpen) {
      setName("");
      setStartDate("");
      setEndDate("");
      setError(null);
    }
  }, [isOpen]);

  const handleSubmit = () => {
    setError(null);
    if (!name.trim()) return setError("Fiscal year name is required");
    if (!startDate) return setError("Start date is required");
    if (!endDate) return setError("End date is required");
    if (new Date(endDate) <= new Date(startDate))
      return setError("End date must be after start date");

    const dto = { name: name.trim(), startDateAd: startDate, endDateAd: endDate };

    createFy.mutate(dto);
  };

  const handleClose = () => {
    setName("");
    setStartDate("");
    setEndDate("");
    setError(null);
    onClose();
  };

  const isPending = createFy.isPending;

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      title="Create Fiscal Year"
      size="md"
    >
      <div className="p-1 space-y-4">
        {error && (
          <div className="flex items-center gap-2 px-3 py-2 text-sm text-red-600 dark:text-red-400 border border-red-200 dark:border-red-500/20 rounded-lg bg-red-50 dark:bg-red-500/10">
            <X className="w-4 h-4 shrink-0" />
            {error}
          </div>
        )}

        <div>
          <label className="block text-sm font-medium mb-1.5">
            Fiscal Year Name
          </label>
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. FY 2026/27"
          />
          <p className="text-[11px] text-muted-foreground mt-1">
            A unique name to identify this fiscal year
          </p>
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium mb-1.5">
              Start Date
            </label>
            <DatePickerInput value={startDate} onChange={setStartDate} />
          </div>
          <div>
            <label className="block text-sm font-medium mb-1.5">
              End Date
            </label>
            <DatePickerInput value={endDate} onChange={setEndDate} />
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-3 border-t">
          <Button variant="outline" onClick={handleClose}>
            Cancel
          </Button>
          <Button onClick={handleSubmit} disabled={isPending}>
            {isPending && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}
            Create Fiscal Year
          </Button>
        </div>
      </div>
    </Modal>
  );
}
