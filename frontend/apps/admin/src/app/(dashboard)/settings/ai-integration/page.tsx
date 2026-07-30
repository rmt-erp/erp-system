"use client";

import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Loader2, KeyRound, Sparkles, Trash2, Eye, EyeOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { aiSettingsApi } from "@/lib/api/aiSettingsApi";
import { Can } from "@/components/can";

// ── Shared primitives (mirrors the other settings pages' card/header style) ──

function SectionCard({ children }: { children: React.ReactNode }) {
  return (
    <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
      {children}
    </div>
  );
}

function SectionHeader({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <div className="px-6 py-4 border-b border-slate-200">
      <h2 className="text-sm font-semibold text-slate-800 uppercase tracking-wider">
        {title}
      </h2>
      {subtitle && <p className="text-xs text-slate-400 mt-0.5">{subtitle}</p>}
    </div>
  );
}

// Common Chat Completions models — kept as suggestions, not a hard limit
// (the field underneath is a free-text override so a newer/renamed model
// id still works without a code change).
const MODEL_OPTIONS = [
  { value: "gpt-4o-mini", label: "gpt-4o-mini (fast, low cost)" },
  { value: "gpt-4o", label: "gpt-4o" },
  { value: "gpt-4.1-mini", label: "gpt-4.1-mini" },
  { value: "gpt-4.1", label: "gpt-4.1" },
];

export default function AiIntegrationSettingsPage() {
  const queryClient = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: ["settings", "ai-integration"],
    queryFn: () => aiSettingsApi.get(),
  });

  const [apiKeyInput, setApiKeyInput] = useState("");
  const [showKey, setShowKey] = useState(false);
  const [model, setModel] = useState("gpt-4o-mini");

  // Seed the model dropdown from what's saved; the key field always starts
  // blank — it's write-only, we never get the real value back from the API.
  useEffect(() => {
    if (data?.model) setModel(data.model);
  }, [data?.model]);

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["settings", "ai-integration"] });

  const saveMutation = useMutation({
    mutationFn: () =>
      aiSettingsApi.update({
        // Only send the key if the office actually typed a new one — an
        // empty field means "keep whatever's already saved".
        ...(apiKeyInput.trim() ? { apiKey: apiKeyInput.trim() } : {}),
        model,
      }),
    onSuccess: () => {
      setApiKeyInput("");
      setShowKey(false);
      invalidate();
      toast.success("AI settings saved");
    },
    onError: (err: any) =>
      toast.error(err?.response?.data?.message || "Failed to save AI settings"),
  });

  const clearMutation = useMutation({
    mutationFn: () => aiSettingsApi.clearApiKey(),
    onSuccess: () => {
      invalidate();
      toast.success("ChatGPT API key removed");
    },
    onError: () => toast.error("Failed to remove the API key"),
  });

  return (
    <div className="max-w-2xl space-y-6">
      <div>
        <h1 className="text-lg font-bold text-slate-900 flex items-center gap-2">
          <Sparkles className="w-5 h-5 text-violet-500" />
          AI Integration
        </h1>
        <p className="text-sm text-slate-500 mt-1">
          Connect your own ChatGPT (OpenAI) API key to power the &quot;Generate with AI&quot; button on
          the itinerary Edit PDF page. You can update this key any time.
        </p>
      </div>

      <SectionCard>
        <SectionHeader
          title="ChatGPT API Key"
          subtitle={
            isLoading
              ? "Loading…"
              : data?.hasApiKey
              ? `Connected — currently using ${data.maskedApiKey}`
              : "Not connected yet"
          }
        />
        <div className="p-6 space-y-5">
          <div className="space-y-1.5">
            <Label htmlFor="ai-api-key">API Key</Label>
            <div className="relative">
              <KeyRound className="w-4 h-4 text-slate-300 absolute left-3 top-1/2 -translate-y-1/2" />
              <Input
                id="ai-api-key"
                type={showKey ? "text" : "password"}
                value={apiKeyInput}
                onChange={(e) => setApiKeyInput(e.target.value)}
                placeholder={data?.hasApiKey ? "Enter a new key to replace the current one" : "sk-…"}
                className="pl-9 pr-9"
                autoComplete="off"
              />
              <button
                type="button"
                onClick={() => setShowKey((v) => !v)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-300 hover:text-slate-500"
                tabIndex={-1}
              >
                {showKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
            <p className="text-xs text-slate-400">
              Stored securely on the server and never shown again in full — only a masked preview
              is displayed once saved. Leave this blank and hit Save if you only want to change the
              model below.
            </p>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="ai-model">Model</Label>
            <Select value={model} onValueChange={setModel}>
              <SelectTrigger id="ai-model">
                <SelectValue placeholder="Select a model" />
              </SelectTrigger>
              <SelectContent>
                {MODEL_OPTIONS.map((m) => (
                  <SelectItem key={m.value} value={m.value}>
                    {m.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Input
              value={model}
              onChange={(e) => setModel(e.target.value)}
              className="mt-1.5"
              placeholder="Or type a custom model id"
            />
          </div>

          <Can permissions={["settings.manage"]} fallback={
            <p className="text-xs text-amber-600">You need settings.manage permission to change this.</p>
          }>
            <div className="flex items-center gap-2 pt-1">
              <Button
                onClick={() => saveMutation.mutate()}
                disabled={saveMutation.isPending}
              >
                {saveMutation.isPending && <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />}
                Save
              </Button>
              {data?.hasApiKey && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => clearMutation.mutate()}
                  disabled={clearMutation.isPending}
                  className="text-red-600 hover:text-red-700 hover:bg-red-50 border-red-200"
                >
                  {clearMutation.isPending
                    ? <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                    : <Trash2 className="w-3.5 h-3.5 mr-1.5" />}
                  Remove Key
                </Button>
              )}
            </div>
          </Can>
        </div>
      </SectionCard>
    </div>
  );
}
