"use client"

import { Clock3, FileText, MapPin, UtensilsCrossed } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { cn } from "@/lib/utils"

export type OrderStatus = "new" | "on-progress" | "ready" | "cancelled"

type OrderCardProps = {
  id: string
  guestName: string
  guestImage?: string
  roomNumber: string
  status: OrderStatus
  total: number
  notes?: string
  items: Array<{
    name: string
    price: number
    quantity: number
  }>
}

const statusClasses: Record<OrderStatus, string> = {
  new: "border-sky-500/20 bg-sky-500/10 text-sky-700 dark:text-sky-300",
  "on-progress": "border-amber-500/20 bg-amber-500/10 text-amber-700 dark:text-amber-300",
  ready: "border-emerald-500/20 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
  cancelled: "border-destructive/20 bg-destructive/10 text-destructive",
}

function OrderCard({
  guestName,
  roomNumber,
  status,
  total,
  notes,
  items,
}: OrderCardProps) {
  return (
    <Card className="card-shadow gap-4 border-border/70 bg-card/95 py-5">
      <CardHeader className="gap-3 border-b border-border/70 pb-4">
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1">
            <CardTitle className="text-lg font-semibold">{guestName}</CardTitle>
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <MapPin className="h-3.5 w-3.5" />
              Room {roomNumber}
            </div>
          </div>
          <Badge variant="outline" className={cn("capitalize", statusClasses[status])}>
            {status.replace("-", " ")}
          </Badge>
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="space-y-2">
          {items.map((item) => (
            <div
              key={`${item.name}-${item.quantity}`}
              className="flex items-start justify-between gap-3 rounded-lg border border-border/60 bg-muted/20 px-3 py-2 transition-colors hover:bg-muted/40"
            >
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium leading-snug text-foreground break-words">{item.name}</p>
                <p className="text-xs text-muted-foreground">Qty {item.quantity}</p>
              </div>
              <span className="shrink-0 text-sm font-medium text-foreground">
                ${item.price.toFixed(2)}
              </span>
            </div>
          ))}
        </div>
        {notes ? (
          <div className="flex gap-2 rounded-lg border border-border/60 bg-muted/20 px-3 py-2 text-xs text-muted-foreground">
            <FileText className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <p>{notes}</p>
          </div>
        ) : null}
      </CardContent>
      <CardFooter className="items-center justify-between border-t border-border/70 pt-4">
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <Clock3 className="h-3.5 w-3.5" />
          Kitchen queue
        </div>
        <div className="flex items-center gap-3">
          <span className="text-sm font-semibold text-foreground">${total.toFixed(2)}</span>
          <Button size="sm" className="gap-1.5">
            <UtensilsCrossed className="h-3.5 w-3.5" />
            View
          </Button>
        </div>
      </CardFooter>
    </Card>
  )
}

export { OrderCard }