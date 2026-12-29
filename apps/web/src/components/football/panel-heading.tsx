import type { ReactNode } from 'react'
import { Plus } from 'lucide-react'

import { Button } from '@/components/ui/button'

interface PanelHeadingProps {
  readonly title: string
  readonly createLabel?: string
  readonly onCreate?: () => void
  readonly children?: ReactNode
}

export function PanelHeading({ title, createLabel, onCreate, children }: PanelHeadingProps) {
  return <div className="flex min-h-11 items-center gap-2">
    <h1 className="mr-auto text-[26px] leading-tight font-bold tracking-tight">{title}</h1>
    {children}
    {onCreate ? <Button className="h-11 gap-1.5 px-3.5 font-semibold has-data-[icon=inline-start]:pl-3" onClick={onCreate}>
      <Plus className="size-4.5" data-icon="inline-start" />{createLabel}
    </Button> : null}
  </div>
}
