import { Can } from '@/components/can'
import { BRAND_COLORS } from '../types'
import { cn } from '@/lib/utils'

interface ColorPickerProps {
  value: string
  onChange: (color: string) => void
  disabled?: boolean
}

export function ColorPicker({ value, onChange, disabled = false }: ColorPickerProps) {
  return (
    <div className="flex items-center gap-2 flex-wrap">
      <Can permissions={["settings.manage", "brands.manage"]}>
      {BRAND_COLORS.map((color) => (
        <button
          key={color}
          type="button"
          onClick={() => onChange(color)}
          disabled={disabled}
          className={cn(
            'w-8 h-8 rounded-full transition-all duration-150 border-2',
            value === color
              ? 'border-primary scale-110 shadow-md'
              : 'border-transparent hover:scale-105'
          )}
          style={{ backgroundColor: color }}
          title={color}
        />
      ))}
      <span className="text-xs text-muted-foreground ml-1 font-mono">{value}</span>
      </Can>
    </div>
  )
}
