'use client';

import { useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';
import { useToast } from '@/hooks/use-toast';
import { customersApi } from '@/lib/api/customersApi';
import { Customer } from '../../../../../types/customer';

export function AdjustLoyaltyDialog({
  open,
  onOpenChange,
  customer,
  onAdjusted,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  customer: Customer;
  onAdjusted: (customer: Customer) => void;
}) {
  const { toast } = useToast();
  const [mode, setMode] = useState<'earn' | 'redeem'>('earn');
  const [points, setPoints] = useState('');
  const [saving, setSaving] = useState(false);

  const handleSave = async () => {
    const amount = Number(points);
    if (!amount || amount <= 0) {
      toast({ title: 'Enter a positive number of points', variant: 'destructive' });
      return;
    }
    setSaving(true);
    try {
      const delta = mode === 'earn' ? amount : -amount;
      const updated = await customersApi.adjustLoyalty(customer.id, delta);
      toast({ title: mode === 'earn' ? `Added ${amount} points` : `Redeemed ${amount} points` });
      onAdjusted(updated);
      setPoints('');
      onOpenChange(false);
    } catch (e: any) {
      toast({ title: 'Failed to adjust loyalty points', description: e?.message, variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Adjust loyalty points</DialogTitle>
          <DialogDescription>
            Current balance: {customer.loyaltyPoints.toLocaleString()} points ({customer.loyaltyTier}).
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div className="flex rounded-lg border border-border bg-muted/40 p-0.5">
            <button
              onClick={() => setMode('earn')}
              className={cn(
                'flex-1 rounded-md py-1.5 text-xs font-medium transition-colors',
                mode === 'earn' ? 'bg-primary text-primary-foreground shadow-sm' : 'text-muted-foreground',
              )}
            >
              Earn
            </button>
            <button
              onClick={() => setMode('redeem')}
              className={cn(
                'flex-1 rounded-md py-1.5 text-xs font-medium transition-colors',
                mode === 'redeem' ? 'bg-primary text-primary-foreground shadow-sm' : 'text-muted-foreground',
              )}
            >
              Redeem
            </button>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="points">Points</Label>
            <Input id="points" type="number" min={1} value={points} onChange={(e) => setPoints(e.target.value)} />
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={handleSave} disabled={saving}>
            {saving ? 'Saving…' : mode === 'earn' ? 'Add points' : 'Redeem points'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
