'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useToast } from '@/hooks/use-toast';
import { apiClient } from '@/lib/api/client';
import { useAuthStore } from '@/store/auth.store';

const KINDS = [
  { path: 'vendors', label: 'Vendors', permission: 'vendors.delete' },
  { path: 'services', label: 'Services', permission: 'services.delete' },
  { path: 'itineraries', label: 'Itineraries', permission: 'itinerary.delete' },
  { path: 'users', label: 'Users', permission: 'users.manage' },
];

interface TrashItem { id: string; name: string; detail?: string | null; deletedAt: string }

export default function TrashPage() {
  const { toast } = useToast();
  const qc = useQueryClient();
  const hydrated = useAuthStore((s) => s._hasHydrated);
  useAuthStore((s) => s.user); // re-render once permissions load
  const hasPermission = useAuthStore((s) => s.hasPermission);
  const allowed = hydrated ? KINDS.filter((k) => hasPermission(k.permission)) : [];
  const [picked, setPicked] = useState('');
  const [target, setTarget] = useState<TrashItem | null>(null);
  const kind = allowed.find((k) => k.path === picked) ?? allowed[0];

  const { data = [], isLoading, isError } = useQuery({
    queryKey: ['trash', kind?.path],
    queryFn: () => apiClient.get<TrashItem[]>(`/trash/${kind!.path}`).then((r) => r.data),
    enabled: !!kind,
    staleTime: 0,
  });

  const action = useMutation({
    mutationFn: ({ id, purge }: { id: string; purge: boolean }) =>
      purge ? apiClient.delete(`/trash/${kind!.path}/${id}`) : apiClient.post(`/trash/${kind!.path}/${id}/restore`),
    onSuccess: (_res, { purge }) => {
      toast({ title: purge ? 'Permanently deleted' : 'Restored' });
      // Restored items must reappear in their own lists too.
      qc.invalidateQueries();
    },
    onError: (e: any) =>
      toast({ title: 'Could not complete that', description: e?.response?.data?.message ?? 'Please try again.', variant: 'destructive' }),
    onSettled: () => setTarget(null),
  });

  if (!hydrated) return <p className="p-6 text-sm text-slate-500">Loading…</p>;
  if (!kind) return <p className="p-6 text-sm text-slate-600">You do not have access to the Trash.</p>;

  return (
    <div className="space-y-4 p-4 md:p-6">
      <h1 className="text-lg font-semibold text-slate-900">Trash</h1>
      <div className="flex flex-wrap gap-2">
        {allowed.map((k) => (
          <Button key={k.path} variant={k.path === kind.path ? 'default' : 'outline'} onClick={() => setPicked(k.path)}>
            {k.label}
          </Button>
        ))}
      </div>

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
        <table className="w-full min-w-[640px] text-left text-sm text-slate-700">
          <thead className="bg-slate-100 text-xs uppercase text-slate-500">
            <tr><th className="px-3 py-2">Name</th><th className="px-3 py-2">Deleted on</th><th className="px-3 py-2 text-right">Actions</th></tr>
          </thead>
          <tbody>
            {data.map((item) => (
              <tr key={item.id} className="border-t border-slate-100">
                <td className="px-3 py-2">
                  <div className="font-medium">{item.name}</div>
                  <div className="text-xs text-slate-500">{item.detail}</div>
                </td>
                <td className="px-3 py-2">{new Date(item.deletedAt).toLocaleString()}</td>
                <td className="space-x-2 whitespace-nowrap px-3 py-2 text-right">
                  <Button variant="outline" disabled={action.isPending} onClick={() => action.mutate({ id: item.id, purge: false })}>Restore</Button>
                  <Button variant="destructive" disabled={action.isPending} onClick={() => setTarget(item)}>Delete permanently</Button>
                </td>
              </tr>
            ))}
            {!data.length && (
              <tr><td colSpan={3} className="px-3 py-8 text-center text-slate-500">
                {isLoading ? 'Loading…' : isError ? 'Could not load the Trash.' : 'Nothing here.'}
              </td></tr>
            )}
          </tbody>
        </table>
      </div>

      <Dialog open={!!target} onOpenChange={(open: boolean) => !open && setTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete permanently?</DialogTitle>
            <DialogDescription>“{target?.name}” will be removed for good. This cannot be undone.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setTarget(null)}>Cancel</Button>
            <Button variant="destructive" disabled={action.isPending} onClick={() => target && action.mutate({ id: target.id, purge: true })}>
              Delete permanently
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
