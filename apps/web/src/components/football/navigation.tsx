import { motion, useReducedMotion } from 'framer-motion'
import { BarChart3, CalendarDays, LayoutGrid, MapPinned } from 'lucide-react'

export type Tab = 'matches' | 'polls' | 'venues' | 'actions'

const tabs: readonly { readonly value: Tab; readonly label: string; readonly icon: typeof CalendarDays }[] = [
  { value: 'polls', label: 'Опросы', icon: BarChart3 },
  { value: 'matches', label: 'Матчи', icon: CalendarDays },
  { value: 'venues', label: 'Места', icon: MapPinned },
  { value: 'actions', label: 'Действия', icon: LayoutGrid },
]

export function TabBar({ value, onChange }: {
  readonly value: Tab
  readonly onChange: (tab: Tab) => void
}) {
  const reduceMotion = useReducedMotion()

  return (
    <nav className="telegram-nav" aria-label="Основная навигация">
      {tabs.map(({ value: tabValue, label, icon: Icon }) => {
        const active = value === tabValue
        return (
          <button
            key={tabValue}
            type="button"
            className="relative isolate flex min-h-14 flex-1 flex-col items-center justify-center gap-1 rounded-lg text-xs font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring aria-[current=page]:font-semibold aria-[current=page]:text-primary"
            onClick={() => onChange(tabValue)}
            aria-current={active ? 'page' : undefined}
          >
            {active ? <motion.span
              layoutId="active-tab"
              className="absolute inset-0 -z-10 rounded-lg bg-accent"
              transition={{ duration: reduceMotion ? 0 : 0.18, ease: 'easeOut' }}
            /> : null}
            <Icon className="size-[22px]" strokeWidth={active ? 2.25 : 1.8} aria-hidden="true" />
            <span>{label}</span>
          </button>
        )
      })}
    </nav>
  )
}
