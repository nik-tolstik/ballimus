import { useRef, useState } from 'react'
import { Archive, BarChart3, Bell, BellOff, Check, ChevronRight, Ellipsis, Files, History, ListChecks, LoaderCircle, Minus, Repeat2, RotateCcw, Save, Trash2, TriangleAlert, UserRoundCheck, UsersRound, type LucideIcon } from 'lucide-react'
import { getOwnerPollVoteHistory, useGetOwnerPollVoteHistory, type PollResponseDto, type PollTemplateResponseDto, type PollVoteHistoryEventResponseDto } from '@football/api-client'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Empty, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty'
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { formatVoteHistoryDateTime } from '@/lib/date-format'
import { cn } from '@/lib/utils'
import { PanelHeading } from './panel-heading'
import { ConfirmationSheet } from './confirmation-sheet'
import { PollTemplates, type TemplateView } from './poll-templates'
import { PollEditor, pollEditorValues, SettingIcon, type PollEditorValues } from './poll-editor'
import { PollOptionVoters } from './poll-option-voters'

function publicationLabel(poll: PollResponseDto): string {
  if (poll.publicationState === 'published') return poll.closedAt === null ? 'Активен' : 'Завершён'
  if (poll.publicationState === 'cancelled') return 'В архиве'
  if (poll.publicationState === 'pending') return 'Публикуется'
  if (poll.publicationState === 'uncertain') return 'Проверьте General'
  return 'Не опубликован'
}

function publicationVariant(poll: PollResponseDto) {
  if (poll.publicationState === 'published') return poll.closedAt === null ? 'success' : 'secondary'
  if (poll.publicationState === 'pending' || poll.publicationState === 'uncertain') return 'info'
  return 'destructive'
}

interface PollSummaryProps {
  readonly poll: PollResponseDto
  readonly onOpen: () => void
  readonly onRepeat?: () => void
  readonly onHistory?: () => void
}

function PollSummary({ poll, onOpen, onRepeat, onHistory }: PollSummaryProps) {
  // For multiple choice polls this is the distribution of selections, not unique voters.
  const selections = poll.options.reduce((total, option) => total + option.voterCount, 0)
  const archived = poll.archivedAt !== null
  return <article className="surface">
    <div className="relative grid gap-3 p-4">
      <div className="flex items-start gap-2">
        <h2 className={cn('min-w-0 flex-1 text-[17px] leading-snug font-semibold tracking-tight wrap-anywhere', !archived && 'line-clamp-3')}>{poll.question}</h2>
        <ChevronRight className="mt-0.5 size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
      </div>
      <ul className="grid gap-2.5">
        {poll.options.map((option, index) => <li key={index} className="grid gap-1">
          <div className="flex items-baseline gap-2 text-[15px] leading-5">
            <span className={cn('min-w-0 wrap-anywhere', !archived && 'line-clamp-2')}>{option.text}</span>
            {poll.notificationThreshold !== null && option.notificationEnabled && !archived ? (
              <span className={cn('inline-flex shrink-0 items-center gap-1 self-start text-xs leading-5 font-medium tabular-nums', option.notificationQueuedAt ? 'text-success' : 'text-warning')}
                aria-label={`Оповещение от ${poll.notificationThreshold}`}>
                <Bell className="size-3.5" aria-hidden="true" />от {poll.notificationThreshold}
              </span>
            ) : null}
            <span className="ml-auto font-semibold tabular-nums">{option.voterCount}</span>
          </div>
          {selections > 0 ? <div className="h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden="true">
            <div className="h-full rounded-full bg-primary transition-[width] duration-300" style={{ width: `${100 * option.voterCount / selections}%` }} />
          </div> : null}
        </li>)}
      </ul>
      <button type="button" className="surface-open"
        onClick={onOpen} aria-label={`${archived ? 'Открыть архивный опрос' : 'Открыть опрос'} ${poll.question}`} />
    </div>
    {!archived ? <div className="mx-3 flex min-h-12 flex-wrap items-center justify-end gap-x-1 border-t border-border/70 py-0.5">
      <Badge className="mr-auto h-6" variant={publicationVariant(poll)}>
        {poll.publicationState === 'pending' ? <LoaderCircle role="status" aria-label="Публикация опроса" className="animate-spin" /> : null}
        {publicationLabel(poll)}
      </Badge>
      {onHistory ? <Button type="button" variant="link" className="h-11 px-2 text-[13px] text-muted-foreground hover:text-primary"
        aria-label={`История голосов — ${poll.question}`} onClick={onHistory}>
        <History className="max-[360px]:hidden" />История
      </Button> : null}
      {onRepeat && poll.publicationState === 'published' ? <Button type="button" variant="link" className="h-11 px-2 text-[13px] hover:text-blue-800 dark:hover:text-blue-200"
        aria-label={`Повторить опрос — ${poll.question}`} onClick={onRepeat}>
        <Repeat2 className="max-[360px]:hidden" />Повторить
      </Button> : null}
    </div> : null}
  </article>
}

function SettingRow({
  icon: Icon,
  tone,
  label,
  value,
  enabled = true,
}: {
  readonly icon: LucideIcon
  readonly tone: 'notification' | 'multiple' | 'identity' | 'revoting'
  readonly label: string
  readonly value?: string
  readonly enabled?: boolean
}) {
  return <div className="flex min-h-12 items-center gap-2.5 py-1.5">
    <SettingIcon icon={Icon} tone={tone} />
    <span className="min-w-0 flex-1 wrap-anywhere">{label}</span>
    {value === undefined ? enabled ? <Check className="size-4.5 shrink-0 text-success" aria-hidden="true" /> : <Minus className="size-4.5 shrink-0 text-muted-foreground/45" aria-hidden="true" /> : <span className="shrink-0 font-medium tabular-nums text-muted-foreground">{value}</span>}
  </div>
}

function PollNotificationSettingsEditor({ poll, saving, onSave, onOpenActions, onOpenVoteHistory }: { readonly poll: PollResponseDto; readonly saving: boolean; readonly onSave: (notificationEnabled: readonly boolean[]) => void; readonly onOpenActions: () => void; readonly onOpenVoteHistory: () => void }) {
  const [notificationEnabled, setNotificationEnabled] = useState(() => poll.options.map((option) => option.notificationEnabled))

  return <form className="min-h-0 flex flex-1 flex-col" onSubmit={(event) => { event.preventDefault(); onSave(notificationEnabled) }}>
    <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4">
      <div className="flex flex-col gap-4">
        <h3 className="text-[17px] leading-snug font-semibold wrap-anywhere">{poll.question}</h3>
        <section aria-label="Варианты ответа">
          <div className="divide-y divide-border/70 rounded-xl bg-muted/60 px-3">
            {poll.options.map((option, index) => {
              const enabled = notificationEnabled[index] ?? false
              return <div key={`${poll.id}-${String(index)}`} className="flex min-h-14 items-center gap-1 py-1 text-[15px]">
                <span className="min-w-0 flex-1 pr-1 wrap-anywhere">{option.text}</span>
                <span className="shrink-0 font-semibold tabular-nums" aria-label={`${String(option.voterCount)} голосов`}>{option.voterCount}</span>
                {poll.publicationState === 'published' && !poll.isAnonymous
                  ? <PollOptionVoters pollId={poll.id} optionIndex={index} optionText={option.text} />
                  : null}
                <Button type="button" variant="ghost" size="icon" className="size-11 aria-pressed:bg-warning/10" aria-label={`Оповещение для варианта ${String(index + 1)}`} aria-pressed={enabled} disabled={saving} onClick={() => setNotificationEnabled((current) => current.map((value, optionIndex) => optionIndex === index ? !value : value))}>
                  {enabled ? <Bell className="text-warning" /> : <BellOff className="text-muted-foreground" />}
                </Button>
              </div>
            })}
          </div>
        </section>
        {poll.publicationState === 'failed' || poll.publicationState === 'uncertain' ? <div className={cn('rounded-xl p-3', poll.publicationState === 'failed' ? 'bg-destructive/10 text-destructive' : 'bg-warning/10 text-warning')}>
          <div className="flex items-center gap-2 font-medium"><TriangleAlert className="size-4.5 shrink-0" aria-hidden="true" />{poll.publicationState === 'failed' ? 'Опрос не опубликован' : 'Проверьте опрос в General'}</div>
        </div> : null}
        <Button type="button" variant="ghost" className="h-11 w-full justify-start gap-2 bg-accent px-3 text-primary" onClick={onOpenVoteHistory}>
          <History className="size-[18px]" />История голосов<ChevronRight className="ml-auto" />
        </Button>
        <section className="flex flex-col" aria-labelledby="poll-edit-capabilities">
          <h3 id="poll-edit-capabilities" className="mb-1 text-sm font-semibold">Настройки</h3>
          <div className="divide-y divide-border/70">
            <SettingRow icon={UsersRound} tone="notification" label="Оповестить о количестве" value={poll.notificationThreshold === null ? 'Выключено' : String(poll.notificationThreshold)} />
            <SettingRow icon={ListChecks} tone="multiple" label="Несколько ответов" enabled={poll.allowsMultipleAnswers} />
            <SettingRow icon={UserRoundCheck} tone="identity" label={poll.isAnonymous ? 'Анонимное голосование' : 'Неанонимное голосование'} />
            <SettingRow icon={RotateCcw} tone="revoting" label="Голос можно отменять" enabled={poll.allowsRevoting} />
          </div>
        </section>
      </div>
    </div>
    <div className="sheet-actions"><div className="flex gap-2"><Button type="submit" className="flex-1" disabled={saving}>{saving ? <LoaderCircle className="animate-spin" data-icon="inline-start" /> : <Save data-icon="inline-start" />}Сохранить</Button><Button type="button" variant="ghost" size="icon-lg" className="size-11 bg-muted" aria-label="Действия опроса" disabled={saving} onClick={onOpenActions}><Ellipsis /></Button></div></div>
  </form>
}

function optionLabels(poll: PollResponseDto, indexes: readonly number[]): string {
  const labels = indexes.flatMap((index) => poll.options[index] === undefined ? [] : [poll.options[index].text])
  return labels.length === 0 ? '—' : labels.join(', ')
}

function voteHistoryAction(poll: PollResponseDto, event: PollVoteHistoryEventResponseDto): string {
  const previous = optionLabels(poll, event.previousOptionIndexes)
  const selected = optionLabels(poll, event.selectedOptionIndexes)
  if (event.kind === 'voted') return `Проголосовал: ${selected}`
  if (event.kind === 'changed') return `Изменил голос: ${previous} → ${selected}`
  return `Отменил голос: ${previous}`
}

interface PollsPanelProps {
  readonly polls: readonly PollResponseDto[]
  readonly archivedPolls: readonly PollResponseDto[]
  readonly saving: boolean
  readonly templatesEnabled: boolean
  readonly onMutationError: (error: unknown) => void
  readonly onCreate: (values: PollEditorValues, key: string) => Promise<boolean>
  readonly onUpdateNotificationSettings: (pollId: string, notificationEnabled: readonly boolean[]) => Promise<boolean>
  readonly onArchive: (pollId: string) => Promise<boolean>
  readonly onDeleteArchived: (pollId: string) => Promise<boolean>
}

export function PollsPanel({ polls, archivedPolls, saving, templatesEnabled, onMutationError, onCreate, onUpdateNotificationSettings, onArchive, onDeleteArchived }: PollsPanelProps) {
  const [templateView, setTemplateView] = useState<TemplateView>()
  const [editorOpen, setEditorOpen] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [actionsOpen, setActionsOpen] = useState(false)
  const [archiveOpen, setArchiveOpen] = useState(false)
  const [archivedActionsOpen, setArchivedActionsOpen] = useState(false)
  const [historyOpen, setHistoryOpen] = useState(false)
  const [confirmation, setConfirmation] = useState<'archive' | 'delete-archived'>()
  const [selectedPollId, setSelectedPollId] = useState<string>()
  const [archivedPollId, setArchivedPollId] = useState<string>()
  const [repeatSource, setRepeatSource] = useState<PollResponseDto | PollTemplateResponseDto>()
  const [historyPoll, setHistoryPoll] = useState<PollResponseDto>()
  const [olderHistoryEvents, setOlderHistoryEvents] = useState<PollVoteHistoryEventResponseDto[]>([])
  const [olderHistoryNextCursor, setOlderHistoryNextCursor] = useState<string | null>()
  const [loadingOlderHistory, setLoadingOlderHistory] = useState(false)
  const [olderHistoryError, setOlderHistoryError] = useState(false)
  const historyRequestVersion = useRef(0)
  const selectedPoll = polls.find((poll) => poll.id === selectedPollId)
  const archivedPoll = archivedPolls.find((poll) => poll.id === archivedPollId)
  const voteHistoryQuery = useGetOwnerPollVoteHistory(historyPoll?.id ?? '', { limit: 50 }, { query: { enabled: historyOpen && historyPoll !== undefined } })
  const voteHistoryEvents = [...(voteHistoryQuery.data?.events ?? []), ...olderHistoryEvents]
  const nextHistoryCursor = olderHistoryNextCursor === undefined ? voteHistoryQuery.data?.nextCursor ?? null : olderHistoryNextCursor
  const openSettings = (poll: PollResponseDto) => { setSelectedPollId(poll.id); setSettingsOpen(true) }
  const openCreate = () => { setRepeatSource(undefined); setEditorOpen(true) }
  const closePollDetails = () => {
    setActionsOpen(false)
    setArchivedActionsOpen(false)
    setSettingsOpen(false)
    setArchiveOpen(false)
  }
  const openRepeat = (source: PollResponseDto | PollTemplateResponseDto) => {
    closePollDetails()
    setTemplateView(undefined)
    setRepeatSource(source)
    setEditorOpen(true)
  }
  const saveAsTemplate = (source: PollResponseDto) => {
    closePollDetails()
    setTemplateView({ kind: 'create', source })
  }
  const closeEditor = (open: boolean) => {
    setEditorOpen(open)
    if (open) return
    setRepeatSource(undefined)
  }
  const openVoteHistory = (poll: PollResponseDto) => {
    historyRequestVersion.current += 1
    setHistoryPoll(poll)
    setOlderHistoryEvents([])
    setOlderHistoryNextCursor(undefined)
    setOlderHistoryError(false)
    setHistoryOpen(true)
  }
  const closeVoteHistory = (open: boolean) => {
    setHistoryOpen(open)
    if (open) return
    historyRequestVersion.current += 1
    setHistoryPoll(undefined)
    setOlderHistoryEvents([])
    setOlderHistoryNextCursor(undefined)
    setOlderHistoryError(false)
  }
  const loadOlderHistory = async () => {
    if (historyPoll === undefined || nextHistoryCursor === null || loadingOlderHistory) return
    const requestVersion = historyRequestVersion.current
    setLoadingOlderHistory(true)
    setOlderHistoryError(false)
    try {
      const page = await getOwnerPollVoteHistory(historyPoll.id, { cursor: nextHistoryCursor, limit: 50 })
      if (requestVersion !== historyRequestVersion.current) return
      setOlderHistoryEvents((current) => [...current, ...page.events])
      setOlderHistoryNextCursor(page.nextCursor)
    } catch {
      if (requestVersion !== historyRequestVersion.current) return
      setOlderHistoryError(true)
    } finally {
      if (requestVersion === historyRequestVersion.current) setLoadingOlderHistory(false)
    }
  }
  const archiveSelectedPoll = async () => {
    if (selectedPoll === undefined) return
    if (await onArchive(selectedPoll.id)) {
      setConfirmation(undefined)
      setActionsOpen(false)
      setSettingsOpen(false)
      setSelectedPollId(undefined)
    }
  }
  const deleteArchivedSelectedPoll = async () => {
    if (archivedPoll === undefined) return
    if (await onDeleteArchived(archivedPoll.id)) {
      setConfirmation(undefined)
      setArchivedActionsOpen(false)
      setArchiveOpen(false)
      setArchivedPollId(undefined)
    }
  }
  const closeConfirmation = (open: boolean) => {
    if (open) return
    const currentConfirmation = confirmation
    setConfirmation(undefined)
    if (currentConfirmation === 'archive') setActionsOpen(true)
    if (currentConfirmation === 'delete-archived') setArchivedActionsOpen(true)
  }
  const updateSelectedPollNotifications = async (notificationEnabled: readonly boolean[]) => {
    if (selectedPoll === undefined) return
    if (await onUpdateNotificationSettings(selectedPoll.id, notificationEnabled)) setSettingsOpen(false)
  }

  return <section className="flex flex-col gap-4">
    <PanelHeading title="Опросы" createLabel="Новый опрос" onCreate={openCreate} />
    <div className="flex gap-2">
      {templatesEnabled ? <Button variant="ghost" className="h-11 flex-1 bg-card text-primary hover:bg-accent" onClick={() => setTemplateView({ kind: 'list' })}>
        <Files className="size-[18px]" />Шаблоны
      </Button> : null}
      <Button variant="ghost" className="h-11 flex-1 bg-card hover:bg-accent" aria-label="Архив опросов" onClick={() => setArchiveOpen(true)}>
        <Archive className="size-[18px] text-muted-foreground" />Архив
      </Button>
    </div>
    {templatesEnabled ? <PollTemplates view={templateView} onChange={setTemplateView} onUse={openRepeat} onMutationError={onMutationError} /> : null}
    {polls.length === 0 ? <Empty><EmptyHeader><EmptyMedia variant="icon"><BarChart3 /></EmptyMedia><EmptyTitle>Опросов пока нет</EmptyTitle></EmptyHeader></Empty> : (
      <div className="grid gap-3">
        {polls.map((poll) => <PollSummary key={poll.id} poll={poll} onOpen={() => openSettings(poll)}
          onRepeat={() => openRepeat(poll)} onHistory={() => openVoteHistory(poll)} />)}
      </div>
    )}
    <Sheet open={editorOpen} onOpenChange={(open) => { if (!saving) closeEditor(open) }}>
      <SheetContent side="bottom" focusTitle={repeatSource !== undefined} aria-describedby={undefined} className="mx-auto max-h-[92svh] w-full max-w-[480px] gap-0 rounded-t-2xl p-0 data-[side=bottom]:h-[min(92svh,48rem)]">
        <div className="mx-auto mt-2 h-1 w-10 rounded-full bg-muted-foreground/35" />
        <SheetHeader className="px-4 pt-3 pb-4"><SheetTitle className="text-lg">Новый опрос</SheetTitle></SheetHeader>
        <PollEditor key={repeatSource?.id ?? 'new'} initialValues={repeatSource ? pollEditorValues(repeatSource) : undefined}
          saving={saving} onSave={async (values, key) => {
            if (await onCreate(values, key)) closeEditor(false)
          }} />
      </SheetContent>
    </Sheet>
    <Sheet open={settingsOpen} onOpenChange={setSettingsOpen}><SheetContent side="bottom" className="mx-auto max-h-[92svh] w-full max-w-[480px] gap-0 rounded-t-2xl p-0"><div className="mx-auto mt-2 h-1 w-10 rounded-full bg-muted-foreground/35" /><SheetHeader className="px-4 pt-3 pb-4"><SheetTitle className="text-lg">Опрос</SheetTitle></SheetHeader>{selectedPoll === undefined ? null : <PollNotificationSettingsEditor key={selectedPoll.id} poll={selectedPoll} saving={saving} onSave={(notificationEnabled) => { void updateSelectedPollNotifications(notificationEnabled) }} onOpenActions={() => setActionsOpen(true)} onOpenVoteHistory={() => openVoteHistory(selectedPoll)} />}</SheetContent></Sheet>
    <Sheet open={actionsOpen} onOpenChange={setActionsOpen}><SheetContent side="bottom" className="mx-auto w-full max-w-[480px] gap-0 rounded-t-2xl p-0"><div className="mx-auto mt-2 h-1 w-10 rounded-full bg-muted-foreground/35" /><SheetHeader className="px-4 pt-3 pb-4"><SheetTitle className="text-lg">Действия с опросом</SheetTitle></SheetHeader><div className="flex flex-col gap-1 px-2 pb-[max(1rem,calc(1rem+var(--tg-safe-bottom)))]">{selectedPoll === undefined ? null : <><Button type="button" variant="ghost" className="h-11 justify-start" disabled={saving} onClick={() => openRepeat(selectedPoll)}><Repeat2 data-icon="inline-start" />Повторить</Button>
      {templatesEnabled ? <Button type="button" variant="ghost" className="h-11 justify-start" disabled={saving} onClick={() => saveAsTemplate(selectedPoll)}><Files data-icon="inline-start" />Сохранить как шаблон</Button> : null}
      <Button type="button" variant="ghost" className="h-11 justify-start" disabled={saving} onClick={() => { setActionsOpen(false); setConfirmation('archive') }}><Archive data-icon="inline-start" />В архив</Button></>}</div></SheetContent></Sheet>
    <Sheet open={archiveOpen} onOpenChange={setArchiveOpen}>{archiveOpen ? <SheetContent side="bottom" className="mx-auto max-h-[92svh] w-full max-w-[480px] gap-0 rounded-t-2xl p-0"><div className="mx-auto mt-2 h-1 w-10 rounded-full bg-muted-foreground/35" /><SheetHeader className="px-4 pt-3 pb-4"><SheetTitle className="text-lg">Архив опросов</SheetTitle></SheetHeader><div className="min-h-0 overflow-y-auto px-4 pb-[max(1rem,calc(1rem+var(--tg-safe-bottom)))]">{archivedPolls.length === 0 ? <Empty><EmptyHeader><EmptyMedia variant="icon"><Archive /></EmptyMedia><EmptyTitle>Архив пуст</EmptyTitle></EmptyHeader></Empty> : <div className="grid gap-3">
      {archivedPolls.map((poll) => <PollSummary key={poll.id} poll={poll}
        onOpen={() => { setArchivedPollId(poll.id); setArchivedActionsOpen(true) }} />)}
    </div>}</div></SheetContent> : null}</Sheet>
    <Sheet open={archivedActionsOpen} onOpenChange={setArchivedActionsOpen}><SheetContent side="bottom" className="mx-auto w-full max-w-[480px] gap-0 rounded-t-2xl p-0"><div className="mx-auto mt-2 h-1 w-10 rounded-full bg-muted-foreground/35" /><SheetHeader className="px-4 pt-3 pb-4"><SheetTitle className="text-lg">Архивный опрос</SheetTitle></SheetHeader><div className="flex flex-col gap-1 px-2 pb-[max(1rem,calc(1rem+var(--tg-safe-bottom)))]">{archivedPoll === undefined ? null : <><Button type="button" variant="ghost" className="h-11 justify-start" disabled={saving} onClick={() => openRepeat(archivedPoll)}><Repeat2 data-icon="inline-start" />Повторить</Button>
      {templatesEnabled ? <Button type="button" variant="ghost" className="h-11 justify-start" disabled={saving} onClick={() => saveAsTemplate(archivedPoll)}><Files data-icon="inline-start" />Сохранить как шаблон</Button> : null}
      <Button type="button" variant="ghost" className="h-11 justify-start" onClick={() => { setArchivedActionsOpen(false); openVoteHistory(archivedPoll) }}><History data-icon="inline-start" />История голосов</Button><Button type="button" variant="ghost" className="h-11 justify-start text-destructive hover:bg-destructive/10 hover:text-destructive" disabled={saving} onClick={() => { setArchivedActionsOpen(false); setConfirmation('delete-archived') }}><Trash2 data-icon="inline-start" />Удалить</Button></>}</div></SheetContent></Sheet>
    <Sheet open={historyOpen} onOpenChange={closeVoteHistory}><SheetContent side="bottom" className="mx-auto max-h-[92svh] w-full max-w-[480px] gap-0 rounded-t-2xl p-0 data-[side=bottom]:h-[min(92svh,48rem)]"><div className="mx-auto mt-2 h-1 w-10 rounded-full bg-muted-foreground/35" /><SheetHeader className="px-4 pt-3 pb-4"><SheetTitle className="text-lg">История голосов</SheetTitle></SheetHeader><div className="min-h-0 flex-1 overflow-y-auto px-4 pb-[max(1rem,calc(1rem+var(--tg-safe-bottom)))]">{historyPoll === undefined || voteHistoryQuery.isPending ? <div className="flex h-full items-center justify-center"><LoaderCircle className="size-5 animate-spin" role="status" aria-label="Загрузка истории голосов" /></div> : voteHistoryQuery.isError ? <div className="flex h-full flex-col items-center justify-center gap-3"><p className="text-sm text-muted-foreground">Не удалось загрузить историю голосов.</p><Button type="button" variant="ghost" className="bg-card shadow-sm" onClick={() => { void voteHistoryQuery.refetch() }}>Повторить</Button></div> : voteHistoryEvents.length === 0 ? <Empty><EmptyHeader><EmptyMedia variant="icon"><History /></EmptyMedia><EmptyTitle>История пуста</EmptyTitle></EmptyHeader></Empty> : <div className="flex flex-col gap-2">{voteHistoryEvents.map((event, index) => <article key={`${event.occurredAt}-${event.kind}-${String(index)}`} className="rounded-xl bg-card p-3 shadow-sm"><div className="flex flex-col-reverse gap-1 wrap-anywhere"><div className="min-w-0"><p className="font-medium">{event.displayName}{event.username === null || event.username === '' ? null : <span className="text-muted-foreground"> @{event.username}</span>}</p><p className="mt-1 text-sm text-muted-foreground">{voteHistoryAction(historyPoll, event)}</p></div><time className="shrink-0 text-xs text-muted-foreground" dateTime={event.occurredAt}>{formatVoteHistoryDateTime(event.occurredAt, voteHistoryQuery.data?.timezone ?? 'Europe/Minsk')}</time></div></article>)}{olderHistoryError ? <div className="flex flex-col items-center gap-2 py-2"><p className="text-sm text-muted-foreground">Не удалось загрузить записи.</p><Button type="button" variant="ghost" className="bg-card shadow-sm" onClick={() => { void loadOlderHistory() }}>Повторить</Button></div> : nextHistoryCursor === null ? null : <Button type="button" variant="ghost" className="h-10 bg-card shadow-sm" disabled={loadingOlderHistory} onClick={() => { void loadOlderHistory() }}>{loadingOlderHistory ? <LoaderCircle className="animate-spin" data-icon="inline-start" /> : null}Показать ещё</Button>}</div>}</div></SheetContent></Sheet>
    <ConfirmationSheet open={confirmation !== undefined} title={confirmation === 'archive' ? 'Переместить опрос в архив?' : 'Удалить опрос навсегда?'} description={confirmation === 'archive' ? `«${selectedPoll?.question ?? 'Опрос'}» будет удалён из Telegram.` : `«${archivedPoll?.question ?? 'Архивный опрос'}». Действие нельзя отменить.`} confirmLabel={confirmation === 'archive' ? 'В архив' : 'Удалить'} destructive pending={saving} onOpenChange={closeConfirmation} onConfirm={() => { if (confirmation === 'archive') void archiveSelectedPoll(); else void deleteArchivedSelectedPoll() }} />
  </section>
}
