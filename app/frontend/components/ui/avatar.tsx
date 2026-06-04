"use client"

import * as React from "react"
import * as AvatarPrimitive from "@radix-ui/react-avatar"

import { cn } from "@/lib/utils"

const avatarSizes = {
  sm: "size-8 text-xs",
  md: "size-10 text-sm",
  lg: "size-12 text-base",
  xl: "size-20 text-xl",
  default: "size-10 text-sm",
} as const

function getInitials(value?: string | null) {
  if (!value) return "?"
  return value
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("")
}

function Avatar({
  className,
  src,
  fallback,
  alt,
  size = "default",
  ...props
}: React.ComponentPropsWithoutRef<typeof AvatarPrimitive.Root> & {
  src?: string | null
  fallback?: string | null
  alt?: string
  size?: keyof typeof avatarSizes
}) {
  return (
    <AvatarPrimitive.Root
      data-slot="avatar"
      className={cn(
        "relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full border border-border/70 bg-muted/70 text-foreground shadow-sm ring-2 ring-background transition-transform duration-200",
        avatarSizes[size],
        className
      )}
      {...props}
    >
      <AvatarPrimitive.Image
        className="size-full object-cover"
        src={src ?? undefined}
        alt={alt ?? fallback ?? "Avatar"}
      />
      <AvatarPrimitive.Fallback className="flex size-full items-center justify-center bg-muted font-medium text-muted-foreground">
        {getInitials(fallback)}
      </AvatarPrimitive.Fallback>
    </AvatarPrimitive.Root>
  )
}

const AvatarImage = AvatarPrimitive.Image
const AvatarFallback = AvatarPrimitive.Fallback

export { Avatar, AvatarImage, AvatarFallback }
