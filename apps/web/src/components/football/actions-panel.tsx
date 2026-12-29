import { ChevronRight, CloudSun, Monitor, Moon, Send, Sun, UserRoundCog } from 'lucide-react'
import { useTheme } from 'next-themes'

import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { PanelHeading } from './panel-heading'
import { AdminsPanel } from './admins-panel'

const themes = [
  { value: 'light', label: 'Светлая', icon: Sun },
  { value: 'dark', label: 'Тёмная', icon: Moon },
  { value: 'system', label: 'Авто', icon: Monitor },
]

const actionRowClass = [
  'h-16 justify-start gap-3 px-3.5 text-[15px] transition-colors',
  'rounded-none first:rounded-t-[inherit] last:rounded-b-[inherit] focus-visible:ring-inset',
  'hover:bg-primary/5 dark:hover:bg-primary/10 aria-expanded:bg-transparent',
  'active:bg-primary/10 active:not-aria-[haspopup]:translate-y-0',
].join(' ')

interface ActionsPanelProps {
  readonly canManageAdmins: boolean
  readonly canSendWeather: boolean
  readonly weatherPending: boolean
  readonly onSendWeather: () => void
}

export function ActionsPanel({ canManageAdmins, canSendWeather, weatherPending, onSendWeather }: ActionsPanelProps) {
  const { theme, setTheme } = useTheme()
  return <section className="flex flex-col gap-5">
    <PanelHeading title="Действия" />
    <div className="grid gap-2">
      <h2 id="theme-label" className="px-1 text-sm font-medium">Тема</h2>
      <ToggleGroup
        aria-labelledby="theme-label"
        type="single"
        value={theme ?? 'system'}
        onValueChange={(value) => { if (value) setTheme(value) }}
        variant="segment"
        spacing={1}
        className="grid w-full grid-cols-3 rounded-xl bg-muted p-1"
      >
        {themes.map(({ value, label, icon: Icon }) => (
          <ToggleGroupItem key={value} value={value} className="h-10 gap-1.5 px-1 text-[13px] min-[380px]:text-sm">
            <Icon aria-hidden="true" />{label}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
    </div>
    {canSendWeather || canManageAdmins ? <div className="surface flex flex-col overflow-hidden">
      {canSendWeather ? <Button type="button" variant="ghost" className={actionRowClass} disabled={weatherPending} onClick={onSendWeather}>
        <span className="grid size-9 place-items-center rounded-lg bg-primary/10 text-primary"><CloudSun className="size-5" /></span>
        Отправить погоду
        <Send className="ml-auto text-muted-foreground transition-colors group-hover/button:text-primary" />
      </Button> : null}
      {canManageAdmins && canSendWeather ? <div className="mr-4 ml-[62px] h-px bg-border" /> : null}
      {canManageAdmins ? <Sheet>
        <SheetTrigger asChild>
          <Button type="button" variant="ghost" className={actionRowClass}>
            <span className="grid size-9 place-items-center rounded-lg bg-chart-4/10 text-chart-4"><UserRoundCog className="size-5" /></span>
            Администраторы
            <ChevronRight className="ml-auto size-5 text-muted-foreground transition-colors group-hover/button:text-primary" />
          </Button>
        </SheetTrigger>
        <SheetContent side="bottom" className="mx-auto max-h-[92svh] w-full max-w-[480px] gap-0 rounded-t-2xl p-0" aria-describedby={undefined}>
          <div className="mx-auto mt-2 h-1 w-10 rounded-full bg-muted-foreground/35" />
          <SheetHeader className="pt-3"><SheetTitle className="text-lg">Администраторы</SheetTitle></SheetHeader>
          <div className="min-h-0 overflow-y-auto px-4 pb-[calc(1rem+var(--tg-safe-bottom))]">
            <AdminsPanel />
          </div>
        </SheetContent>
      </Sheet> : null}
    </div> : null}
  </section>
}
