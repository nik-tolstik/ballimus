import { Fragment, useState } from 'react'
import { Archive, Banknote, CalendarDays, LoaderCircle, Repeat2, Trash2 } from 'lucide-react'

import type { NormalizedMatch, NormalizedVenue } from '@/normalize'
import type { EditorValues } from './match-editor'
import type { VenueFormValues } from './venue-form'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { formatMatchDate, formatMatchTimeRange } from '@/lib/date-format'
import { PanelHeading } from './panel-heading'
import { VenueSummary } from './venue-summary'
import { Empty, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty'
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { ConfirmationSheet } from './confirmation-sheet'
import { MatchEditor } from './match-editor'

interface MatchesPanelProps {
  readonly matches: readonly NormalizedMatch[]
  readonly archivedMatches: readonly NormalizedMatch[]
  readonly venues: readonly NormalizedVenue[]
  readonly onCreate: (values: EditorValues, key: string) => Promise<boolean>
  readonly onUpdate: (match: NormalizedMatch, values: EditorValues, key: string) => Promise<boolean>
  readonly onArchive: (match: NormalizedMatch) => Promise<boolean>
  readonly onDeleteArchived: (match: NormalizedMatch) => Promise<boolean>
  readonly onCreateVenue: (values: VenueFormValues) => Promise<NormalizedVenue>
  readonly saving: boolean
  readonly conflict: string
  readonly onClearConflict: () => void
}

function publicationLabel(match: NormalizedMatch): string {
  if (match.publicCardState === 'published') return 'Опубликована'
  if (match.publicCardState === 'pending') return 'Публикуется'
  if (match.publicCardState === 'deleted') return 'Удалена'
  if (match.publicCardState === 'failed') return 'Ошибка публикации'
  if (match.publicCardState === 'uncertain') return 'Проверяется'
  return 'Не опубликована'
}

function publicationVariant(match: NormalizedMatch) {
  if (match.publicCardState === 'published') return 'success'
  if (match.publicCardState === 'pending' || match.publicCardState === 'uncertain') return 'info'
  if (match.publicCardState === 'failed') return 'destructive'
  return 'secondary'
}

function repeatValues(match: NormalizedMatch): EditorValues {
  return {
    date: match.date,
    time: match.time,
    durationMinutes: String(match.durationMinutes),
    venueId: match.venue.id,
    fieldPriceByn: match.fieldPriceByn === undefined ? '' : String(match.fieldPriceByn),
  }
}

function MatchList({ matches, onOpen, archived = false }: {
  readonly matches: readonly NormalizedMatch[]
  readonly onOpen: (match: NormalizedMatch) => void
  readonly archived?: boolean
}) {
  return <div className="grid gap-3">
    {matches.map((match, index) => <Fragment key={match.id}>
      {matches[index - 1]?.date !== match.date ? <h2 className="px-1 text-[15px] font-medium text-muted-foreground not-first:mt-2">
        {formatMatchDate(match.date, '')}
      </h2> : null}
      <article className="surface relative grid gap-3 px-4 py-3.5">
        <button type="button" className="surface-open"
          aria-label={`${archived ? 'Открыть архивный матч' : 'Открыть матч'} ${match.dateLabel}`} onClick={() => onOpen(match)} />
        <div className="flex flex-wrap items-center justify-between gap-1">
          <h3 className="text-lg font-semibold tracking-tight tabular-nums min-[360px]:text-xl">
            {formatMatchTimeRange(match.time, match.durationMinutes).replace('-', '–')}
          </h3>
          {!archived ? <Badge className="h-6" variant={publicationVariant(match)}>
            {match.publicCardState === 'pending' || match.publicCardState === 'uncertain'
              ? <LoaderCircle role="status" aria-label="Публикация карточки" className="animate-spin" /> : null}
            {publicationLabel(match)}
          </Badge> : null}
        </div>
        <VenueSummary venue={match.venue}>
          <span className="inline-flex items-center gap-1.5">
            <Banknote className="size-4" aria-hidden="true" />
            {match.fieldPriceByn === undefined ? 'Стоимость уточняется' : `${match.fieldPriceByn} руб.`}
          </span>
        </VenueSummary>
      </article>
    </Fragment>)}
  </div>
}

export function MatchesPanel({ matches, archivedMatches, venues, onCreate, onUpdate, onArchive, onDeleteArchived, onCreateVenue, saving, conflict, onClearConflict }: MatchesPanelProps) {
  const [editorOpen, setEditorOpen] = useState(false)
  const [actionsOpen, setActionsOpen] = useState(false)
  const [archiveOpen, setArchiveOpen] = useState(false)
  const [archivedActionsOpen, setArchivedActionsOpen] = useState(false)
  const [confirmation, setConfirmation] = useState<'delete-archived'>()
  const [editingId, setEditingId] = useState<string | undefined>()
  const [repeatSource, setRepeatSource] = useState<NormalizedMatch | undefined>()
  const [archivedId, setArchivedId] = useState<string | undefined>()
  const editing = matches.find((match) => match.id === editingId)
  const archivedEditing = archivedMatches.find((match) => match.id === archivedId)

  const openCreate = () => {
    setEditingId(undefined)
    setRepeatSource(undefined)
    setActionsOpen(false)
    setEditorOpen(true)
  }
  const openEdit = (match: NormalizedMatch) => {
    setEditingId(match.id)
    setRepeatSource(undefined)
    setActionsOpen(false)
    setEditorOpen(true)
  }
  const openRepeat = (match: NormalizedMatch) => {
    setEditingId(undefined)
    setRepeatSource(match)
    setArchivedActionsOpen(false)
    setArchiveOpen(false)
    setEditorOpen(true)
  }
  const closeEditor = (open: boolean) => {
    setEditorOpen(open)
    if (!open) {
      onClearConflict()
      setActionsOpen(false)
      setRepeatSource(undefined)
    }
  }
  const closeConfirmation = (open: boolean) => {
    if (open) return
    const currentConfirmation = confirmation
    setConfirmation(undefined)
    if (currentConfirmation === 'delete-archived') setArchivedActionsOpen(true)
  }
  const confirmDeletion = async () => {
    if (confirmation === 'delete-archived' && archivedEditing !== undefined && await onDeleteArchived(archivedEditing)) {
      setConfirmation(undefined)
      setArchiveOpen(false)
    }
  }

  return <section className="flex flex-col gap-4">
    <PanelHeading title="Матчи" createLabel="Новый матч" onCreate={openCreate}>
      <Button variant="ghost" size="icon-lg" className="size-11 bg-card text-muted-foreground hover:bg-accent" aria-label="Архив матчей" onClick={() => setArchiveOpen(true)}>
        <Archive className="size-[18px]" />
      </Button>
    </PanelHeading>
    {matches.length === 0 ? <Empty><EmptyHeader><EmptyMedia variant="icon"><CalendarDays /></EmptyMedia><EmptyTitle>Матчей пока нет</EmptyTitle></EmptyHeader></Empty>
      : <MatchList matches={matches} onOpen={openEdit} />}
    <Sheet open={editorOpen} onOpenChange={(open) => { if (!saving) closeEditor(open) }}>
      <SheetContent side="bottom" focusTitle={editing !== undefined || repeatSource !== undefined} className="mx-auto max-h-[92svh] w-full max-w-[480px] gap-0 rounded-t-2xl p-0">
        <div className="mx-auto mt-2 h-1 w-10 rounded-full bg-muted-foreground/35" />
        <SheetHeader className="px-4 pt-3 pb-4"><SheetTitle className="text-lg">{editing === undefined ? 'Новый матч' : 'Редактировать матч'}</SheetTitle></SheetHeader>
        <MatchEditor key={editing?.id ?? repeatSource?.id ?? 'new'}
          {...(editing === undefined ? {} : { match: editing, onOpenActions: () => setActionsOpen(true) })}
          {...(repeatSource === undefined ? {} : { initialValues: repeatValues(repeatSource) })}
          venues={venues} saving={saving} conflict={conflict} onClearConflict={onClearConflict} onCreateVenue={onCreateVenue}
          onSave={async (values, key) => {
            const saved = editing === undefined ? await onCreate(values, key) : await onUpdate(editing, values, key)
            if (saved) closeEditor(false)
          }}
        />
      </SheetContent>
    </Sheet>
    <Sheet open={actionsOpen} onOpenChange={setActionsOpen}><SheetContent side="bottom" className="mx-auto w-full max-w-[480px] gap-0 rounded-t-2xl p-0"><div className="mx-auto mt-2 h-1 w-10 rounded-full bg-muted-foreground/35" /><SheetHeader className="px-4 pt-3 pb-4"><SheetTitle className="text-lg">Действия с матчем</SheetTitle></SheetHeader><div className="flex flex-col gap-1 px-2 pb-[max(1rem,calc(1rem+var(--tg-safe-bottom)))]">{editing === undefined ? null : <Button type="button" variant="ghost" className="h-11 justify-start" disabled={saving} onClick={() => { void onArchive(editing).then((archived) => { if (archived) { setActionsOpen(false); setEditorOpen(false) } }) }}><Archive data-icon="inline-start" />В архив</Button>}</div></SheetContent></Sheet>
    <Sheet open={archiveOpen} onOpenChange={setArchiveOpen}><SheetContent side="bottom" className="mx-auto max-h-[92svh] w-full max-w-[480px] gap-0 rounded-t-2xl p-0"><div className="mx-auto mt-2 h-1 w-10 rounded-full bg-muted-foreground/35" /><SheetHeader className="px-4 pt-3 pb-4"><SheetTitle className="text-lg">Архив матчей</SheetTitle></SheetHeader><div className="min-h-0 overflow-y-auto px-4 pb-[max(1rem,calc(1rem+var(--tg-safe-bottom)))]">{archivedMatches.length === 0 ? <Empty><EmptyHeader><EmptyMedia variant="icon"><Archive /></EmptyMedia><EmptyTitle>Архив пуст</EmptyTitle></EmptyHeader></Empty> : <MatchList matches={archivedMatches} archived onOpen={(match) => { setArchivedId(match.id); setArchivedActionsOpen(true) }} />}</div></SheetContent></Sheet>
    <Sheet open={archivedActionsOpen} onOpenChange={setArchivedActionsOpen}><SheetContent side="bottom" className="mx-auto w-full max-w-[480px] gap-0 rounded-t-2xl p-0"><div className="mx-auto mt-2 h-1 w-10 rounded-full bg-muted-foreground/35" /><SheetHeader className="px-4 pt-3 pb-4"><SheetTitle className="text-lg">Архивный матч</SheetTitle></SheetHeader><div className="flex flex-col gap-1 px-2 pb-[max(1rem,calc(1rem+var(--tg-safe-bottom)))]">{archivedEditing === undefined ? null : <><Button type="button" variant="ghost" className="h-11 justify-start" disabled={saving} onClick={() => openRepeat(archivedEditing)}><Repeat2 data-icon="inline-start" />Повторить</Button><Button type="button" variant="ghost" className="h-11 justify-start text-destructive hover:bg-destructive/10 hover:text-destructive" disabled={saving} onClick={() => { setArchivedActionsOpen(false); setConfirmation('delete-archived') }}><Trash2 data-icon="inline-start" />Удалить</Button></>}</div></SheetContent></Sheet>
    <ConfirmationSheet open={confirmation !== undefined} title="Удалить матч навсегда?" description={`${archivedEditing?.dateLabel ?? 'Архивный матч'}. Действие нельзя отменить.`} confirmLabel="Удалить" destructive pending={saving} onOpenChange={closeConfirmation} onConfirm={() => { void confirmDeletion() }} />
  </section>
}
