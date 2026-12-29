import { useMemo, useState } from 'react'
import { MapPin, Search, Trash2, X } from 'lucide-react'

import type { NormalizedVenue } from '@/normalize'
import type { VenueFormValues } from './venue-form'
import { VenueForm } from './venue-form'
import { Button } from '@/components/ui/button'
import { PanelHeading } from './panel-heading'
import { VenueSummary } from './venue-summary'
import { Empty, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty'
import { Input } from '@/components/ui/input'
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { ConfirmationSheet } from './confirmation-sheet'

interface VenuesPanelProps {
  readonly venues: readonly NormalizedVenue[]
  readonly onCreate: (values: VenueFormValues) => Promise<NormalizedVenue>
  readonly onUpdate: (venue: NormalizedVenue, values: VenueFormValues) => Promise<void>
  readonly onDelete: (venue: NormalizedVenue) => Promise<boolean>
  readonly saving: boolean
}

export function VenuesPanel({ venues, onCreate, onUpdate, onDelete, saving }: VenuesPanelProps) {
  const [search, setSearch] = useState('')
  const [sheetOpen, setSheetOpen] = useState(false)
  const [actionsOpen, setActionsOpen] = useState(false)
  const [confirmationOpen, setConfirmationOpen] = useState(false)
  const [editingId, setEditingId] = useState<string | undefined>()
  const filtered = useMemo(() => {
    const needle = search.trim().toLocaleLowerCase()
    return needle === '' ? venues : venues.filter((venue) => venue.name.toLocaleLowerCase().includes(needle))
  }, [search, venues])
  const editing = venues.find((venue) => venue.id === editingId)
  const openCreate = () => { setEditingId(undefined); setActionsOpen(false); setSheetOpen(true) }
  const openEdit = (venue: NormalizedVenue) => { setEditingId(venue.id); setActionsOpen(false); setSheetOpen(true) }
  const closeEditor = (open: boolean) => { setSheetOpen(open); if (!open) setActionsOpen(false) }
  const deleteVenue = async (venue: NormalizedVenue) => {
    if (await onDelete(venue)) { setConfirmationOpen(false); setSheetOpen(false) }
  }
  const closeConfirmation = (open: boolean) => { setConfirmationOpen(open); if (!open) setActionsOpen(true) }

  return <section className="flex flex-col gap-4">
    <PanelHeading title="Места" createLabel="Добавить" onCreate={openCreate} />
    {venues.length > 0 ? <div className="relative">
      <Search className="pointer-events-none absolute top-1/2 left-3.5 size-[18px] -translate-y-1/2 text-muted-foreground" />
      <Input value={search} onChange={(event) => setSearch(event.target.value)} aria-label="Поиск по названию" placeholder="Поиск по названию" className="bg-card pr-11 pl-11" />
      {search ? <Button type="button" className="absolute top-0 right-0 size-11 text-muted-foreground" variant="ghost" size="icon"
        aria-label="Очистить поиск" onClick={() => setSearch('')}><X /></Button> : null}
    </div> : null}
    {filtered.length === 0 ? <Empty><EmptyHeader><EmptyMedia variant="icon"><MapPin /></EmptyMedia>
      <EmptyTitle>{search.trim() === '' || !venues.length ? 'Мест пока нет' : 'Ничего не найдено'}</EmptyTitle>
    </EmptyHeader></Empty> : <div className="grid gap-3">
      {filtered.map((venue) => <article key={venue.id} className="surface relative p-4">
        <button type="button" className="surface-open"
          onClick={() => openEdit(venue)} aria-label={`Открыть место ${venue.name}`} />
        <VenueSummary venue={venue} />
      </article>)}
    </div>}
    <Sheet open={sheetOpen} onOpenChange={(open) => { if (!saving) closeEditor(open) }}>
      <SheetContent side="bottom" focusTitle={editing !== undefined} className="mx-auto max-h-[92svh] w-full max-w-[480px] gap-0 rounded-t-2xl p-0">
        <div className="mx-auto mt-2 h-1 w-10 rounded-full bg-muted-foreground/35" />
        <SheetHeader className="px-4 pt-3 pb-4"><SheetTitle className="text-lg">{editing === undefined ? 'Новое место' : 'Редактировать место'}</SheetTitle></SheetHeader>
        <VenueForm key={editing?.id ?? 'new'}
          {...(editing === undefined ? {} : { venue: editing, onOpenActions: () => setActionsOpen(true) })}
          saving={saving} onSave={async (values) => {
            if (editing === undefined) await onCreate(values)
            else await onUpdate(editing, values)
            if (editing === undefined || !values.name.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase())) setSearch('')
            setSheetOpen(false)
          }}
        />
      </SheetContent>
    </Sheet>
    <Sheet open={actionsOpen} onOpenChange={setActionsOpen}><SheetContent side="bottom" className="mx-auto w-full max-w-[480px] gap-0 rounded-t-2xl p-0"><div className="mx-auto mt-2 h-1 w-10 rounded-full bg-muted-foreground/35" /><SheetHeader className="px-4 pt-3 pb-4"><SheetTitle className="text-lg">Действия с местом</SheetTitle></SheetHeader><div className="flex flex-col gap-1 px-2 pb-[max(1rem,calc(1rem+var(--tg-safe-bottom)))]">{editing === undefined ? null : <Button type="button" variant="ghost" className="h-11 justify-start text-destructive hover:bg-destructive/10 hover:text-destructive" disabled={saving} onClick={() => { setActionsOpen(false); setConfirmationOpen(true) }}><Trash2 data-icon="inline-start" />Удалить навсегда</Button>}</div></SheetContent></Sheet>
    <ConfirmationSheet open={confirmationOpen} title="Удалить место навсегда?" description={`«${editing?.name ?? 'Место'}» больше нельзя будет выбрать для новых матчей.`} confirmLabel="Удалить" destructive pending={saving} onOpenChange={closeConfirmation} onConfirm={() => { if (editing !== undefined) void deleteVenue(editing) }} />
  </section>
}
