import { ChevronRight, CloudSun, Monitor, Moon, Send, Sun, UserRoundCog } from 'lucide-react'
import { useTheme } from 'next-themes'

import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { AdminsPanel } from './admins-panel'

const themes = [
  { value: 'light', label: 'Светлая', icon: Sun },
  { value: 'dark', label: 'Тёмная', icon: Moon },
  { value: 'system', label: 'Авто', icon: Monitor },
]

interface ActionsPanelProps {
  readonly canManageAdmins: boolean
  readonly canSendWeather: boolean
  readonly weatherPending: boolean
  readonly onSendWeather: () => void
}

export function ActionsPanel({ canManageAdmins, canSendWeather, weatherPending, onSendWeather }: ActionsPanelProps) {
  const { theme, setTheme } = useTheme()
  return <section className="flex flex-col gap-5">
    <h1 className="text-2xl font-semibold tracking-tight">Действия</h1>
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
    {canSendWeather || canManageAdmins ? <div className="flex flex-col rounded-xl bg-card px-1 shadow-sm">
      {canSendWeather ? <Button type="button" variant="ghost" className="h-16 justify-start gap-3" disabled={weatherPending} onClick={onSendWeather}>
        <span className="grid size-9 place-items-center rounded-lg bg-primary/10 text-primary"><CloudSun className="size-5" /></span>
        Отправить погоду
        <Send className="ml-auto text-muted-foreground" />
      </Button> : null}
      {canManageAdmins && canSendWeather ? <div className="mr-3 ml-[58px] h-px bg-border" /> : null}
      {canManageAdmins ? <Sheet>
        <SheetTrigger asChild>
          <Button type="button" variant="ghost" className="h-16 justify-start gap-3">
            <span className="grid size-9 place-items-center rounded-lg bg-chart-4/10 text-chart-4"><UserRoundCog className="size-5" /></span>
            Администраторы
            <ChevronRight className="ml-auto size-5 text-muted-foreground" />
          </Button>
        </SheetTrigger>
        <SheetContent side="bottom" className="mx-auto max-h-[92svh] w-full max-w-[480px] gap-0 rounded-t-2xl p-0 [&>[data-slot=sheet-close]]:top-6" aria-describedby={undefined}>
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
