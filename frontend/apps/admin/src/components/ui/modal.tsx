"use client"

import * as React from "react"

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { cn } from "@/lib/utils"

const modalSizes = {
  sm: "sm:max-w-sm",
  md: "sm:max-w-md",
  lg: "sm:max-w-2xl",
  xl: "sm:max-w-4xl",
} as const

type ModalProps = {
  isOpen: boolean
  onClose: (open: boolean) => void
  title: string
  description?: string
  size?: keyof typeof modalSizes
  children: React.ReactNode
  className?: string
  /** false = clicking outside the window does not close it (only the X / a Close button does). Default true. */
  closeOnOutsideClick?: boolean
}

function Modal({
  isOpen,
  onClose,
  title,
  description,
  size = "md",
  children,
  className,
  closeOnOutsideClick = true,
}: ModalProps) {
  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent
        className={cn(modalSizes[size], className)}
        onPointerDownOutside={closeOnOutsideClick ? undefined : (e) => e.preventDefault()}
        onInteractOutside={closeOnOutsideClick ? undefined : (e) => e.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description ? <DialogDescription>{description}</DialogDescription> : null}
        </DialogHeader>
        {children}
      </DialogContent>
    </Dialog>
  )
}

export { Modal }