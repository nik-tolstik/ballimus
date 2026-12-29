import { useMemo, useState } from 'react'
import { RotateCw, TriangleAlert } from 'lucide-react'
import { toast } from 'sonner'
import { useQueryClient } from '@tanstack/react-query'
import {
  createIdempotencyKey as requestKey,
  getErrorCode,
  getErrorStatus,
  getListOwnerMatchesQueryKey,
  getListOwnerPollsQueryKey,
  getListOwnerVenuesQueryKey,
  useArchiveOwnerMatch,
  useArchiveOwnerPoll,
  useCreateOwnerMatch,
  useCreateOwnerPoll,
  useCreateOwnerVenue,
  useDeleteArchivedOwnerMatch,
  useDeleteArchivedOwnerPoll,
  useDeleteOwnerVenue,
  useListOwnerMatches,
  useListOwnerPolls,
  useListOwnerVenues,
  useGetMiniAppSession,
  useSendCurrentWeather,
  useUpdateOwnerMatch,
  useUpdateOwnerPollNotificationSettings,
  useUpdateOwnerVenue,
} from '@football/api-client'

import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { ActionsPanel } from '@/components/football/actions-panel'
import { ConfirmationSheet } from '@/components/football/confirmation-sheet'
import { MatchesPanel } from '@/components/football/panels'
import { PollsPanel } from '@/components/football/polls-panel'
import { StateScreen } from '@/components/football/state-screen'
import { TabBar, type Tab } from '@/components/football/navigation'
import { VenuesPanel } from '@/components/football/venues-panel'
import type { EditorValues } from '@/components/football/match-editor'
import { pollRequest, type PollEditorValues } from '@/components/football/poll-editor'
import type { VenueFormValues } from '@/components/football/venue-form'
import { normalizeMatch, normalizeVenue, type NormalizedMatch, type NormalizedVenue } from './normalize'
import { useTelegramWebApp, type TelegramSession } from './telegram'

interface AppProps { readonly telegramSession?: TelegramSession }
type AuthFailure = 'unauthorized' | 'expired' | undefined
const POLL_RESULTS_REFRESH_INTERVAL_MS = 3_000

function errorMessage(error: unknown): string {
  if (getErrorCode(error) === 'VENUE_IN_USE') return 'Нельзя удалить площадку: она используется в существующем матче.'
  if (getErrorCode(error) === 'WEATHER_UNAVAILABLE') return 'Не удалось отправить текущую погоду. Попробуйте ещё раз.'
  return 'Не удалось выполнить запрос. Попробуйте ещё раз.'
}

function authFailureFor(error: unknown): AuthFailure {
  if (getErrorCode(error) === 'TELEGRAM_INIT_DATA_EXPIRED') return 'expired'
  const status = getErrorStatus(error)
  return status === 401 || status === 403 ? 'unauthorized' : undefined
}

function matchRequest(values: EditorValues) {
  return {
    date: values.date,
    time: values.time,
    durationMinutes: Number(values.durationMinutes),
    venueId: values.venueId,
    fieldPriceRubles: values.fieldPriceByn.trim() === '' ? null : Number(values.fieldPriceByn),
  }
}

export function App({ telegramSession }: AppProps = {}) {
  const detectedSession = useTelegramWebApp()
  const session = telegramSession ?? detectedSession
  const queryClient = useQueryClient()
  const [tab, setTab] = useState<Tab>('polls')
  const [conflict, setConflict] = useState('')
  const [authFailure, setAuthFailure] = useState<AuthFailure>()
  const [weatherConfirmationOpen, setWeatherConfirmationOpen] = useState(false)
  const sessionReady = session.status === 'ready' && session.initData !== undefined
  const accessQuery = useGetMiniAppSession({ query: { enabled: sessionReady, refetchOnWindowFocus: true } })
  const role = accessQuery.data?.role
  // A newly deployed frontend can still run against an older, owner-only API.
  const legacyApi = getErrorStatus(accessQuery.error) === 404
  const canManageAdmins = role === 'owner'
  const queryEnabled = sessionReady && authFailure === undefined && (role === 'owner' || role === 'admin' || legacyApi)
  const matchesQuery = useListOwnerMatches(undefined, { query: { enabled: queryEnabled } })
  const archivedMatchesQuery = useListOwnerMatches({ archived: true }, { query: { enabled: queryEnabled } })
  const pollsQuery = useListOwnerPolls(undefined, { query: { enabled: queryEnabled, refetchInterval: tab === 'polls' ? POLL_RESULTS_REFRESH_INTERVAL_MS : false, refetchOnWindowFocus: true } })
  const archivedPollsQuery = useListOwnerPolls({ archived: true }, { query: { enabled: queryEnabled } })
  const venuesQuery = useListOwnerVenues({ query: { enabled: queryEnabled } })
  const matches = useMemo(() => matchesQuery.data?.matches.map(normalizeMatch) ?? [], [matchesQuery.data])
  const archivedMatches = useMemo(() => archivedMatchesQuery.data?.matches.map(normalizeMatch) ?? [], [archivedMatchesQuery.data])
  const venues = useMemo(() => venuesQuery.data?.venues.map(normalizeVenue) ?? [], [venuesQuery.data])

  const invalidateMatches = () => void queryClient.invalidateQueries({ queryKey: getListOwnerMatchesQueryKey() })
  const invalidateArchivedMatches = () => void queryClient.invalidateQueries({ queryKey: getListOwnerMatchesQueryKey({ archived: true }) })
  const invalidatePolls = () => void queryClient.invalidateQueries({ queryKey: getListOwnerPollsQueryKey() })
  const invalidateArchivedPolls = () => void queryClient.invalidateQueries({ queryKey: getListOwnerPollsQueryKey({ archived: true }) })
  const invalidateVenues = () => void queryClient.invalidateQueries({ queryKey: getListOwnerVenuesQueryKey() })
  const handleMutationError = (error: unknown) => {
    const auth = authFailureFor(error)
    if (auth !== undefined) { setAuthFailure(auth); return }
    if (getErrorStatus(error) === 409 && getErrorCode(error) === 'MATCH_VERSION_STALE') {
      setConflict('Матч уже изменился на сервере. Обновите данные и повторите попытку.')
      return
    }
    toast.error(errorMessage(error))
  }
  const mutationOptions = { mutation: { onError: handleMutationError } }
  const createMatchMutation = useCreateOwnerMatch(mutationOptions)
  const createPollMutation = useCreateOwnerPoll(mutationOptions)
  const archivePollMutation = useArchiveOwnerPoll(mutationOptions)
  const deleteArchivedPollMutation = useDeleteArchivedOwnerPoll(mutationOptions)
  const updatePollNotificationSettingsMutation = useUpdateOwnerPollNotificationSettings(mutationOptions)
  const updateMatchMutation = useUpdateOwnerMatch(mutationOptions)
  const archiveMatchMutation = useArchiveOwnerMatch(mutationOptions)
  const deleteArchivedMatchMutation = useDeleteArchivedOwnerMatch(mutationOptions)
  const weatherMutation = useSendCurrentWeather({ mutation: {
    onError: handleMutationError,
    onSuccess: () => toast.success('Погода отправлена.'),
  } })
  const createVenueMutation = useCreateOwnerVenue(mutationOptions)
  const updateVenueMutation = useUpdateOwnerVenue(mutationOptions)
  const deleteVenueMutation = useDeleteOwnerVenue(mutationOptions)

  const queryAuthFailure = [accessQuery.error, matchesQuery.error, archivedMatchesQuery.error, pollsQuery.error, archivedPollsQuery.error, venuesQuery.error].map(authFailureFor).find((value) => value !== undefined)
  const effectiveAuthFailure = authFailure ?? queryAuthFailure
  if (session.status === 'loading') return <StateScreen kind="loading" title="Подготавливаем команду" copy="Подключаемся к Telegram…" />
  if (session.status === 'outside-telegram') return <StateScreen kind="outside" title="Откройте приложение в Telegram" copy="Это закрытое мини-приложение. Запустите его из Telegram." />
  if (effectiveAuthFailure === 'expired') return <StateScreen kind="unauthorized" title="Сессия Telegram истекла" copy="Закройте это окно и заново откройте Mini App из Telegram." />
  if (session.status === 'error') return <StateScreen kind="error" title="Не удалось запустить Telegram" copy={session.reason ?? 'Telegram не смог запустить мини-приложение.'} />
  if (session.status === 'unauthorized' || effectiveAuthFailure === 'unauthorized' || role === 'guest') {
    return <StateScreen
      kind="unauthorized"
      title="Нужен доступ администратора"
      copy="Попросите владельца Ballimus назначить вас администратором."
      action={<>
        {role === 'guest' ? <p className="text-sm text-muted-foreground">Ваш Telegram ID <span className="select-all font-semibold tabular-nums text-foreground">{accessQuery.data?.telegramUserId}</span></p> : null}
        <Button onClick={() => window.location.reload()}><RotateCw data-icon="inline-start" />Перезагрузить</Button>
      </>}
    />
  }
  if (accessQuery.isLoading) return <StateScreen kind="loading" title="Загружаем данные" copy="Проверяем доступ…" />
  if (accessQuery.isError && !legacyApi && role === undefined) return <StateScreen kind="error" title="Не удалось проверить доступ" copy="Попробуйте ещё раз." action={<Button onClick={() => void accessQuery.refetch()}>Повторить</Button>} />

  const handleCreateMatch = async (values: EditorValues, key: string): Promise<boolean> => {
    try {
      await createMatchMutation.mutateAsync({ data: matchRequest(values), headers: { 'Idempotency-Key': key } })
      invalidateMatches()
      toast.success('Матч создан.')
      return true
    } catch {
      return false
    }
  }
  const handleCreatePoll = async (values: PollEditorValues, key: string): Promise<boolean> => {
    try {
      const { poll } = await createPollMutation.mutateAsync({ data: pollRequest(values), headers: { 'Idempotency-Key': key } })
      invalidatePolls()
      if (poll.publicationState === 'published') toast.success('Опрос отправлен в Telegram.')
      else if (poll.publicationState === 'failed') toast.error('Не удалось опубликовать опрос. Проверьте General.')
      else toast.warning('Telegram не подтвердил отправку. Проверьте General.')
      return true
    } catch {
      return false
    }
  }
  const handleUpdatePollNotificationSettings = async (pollId: string, notificationEnabled: readonly boolean[]): Promise<boolean> => {
    try {
      await updatePollNotificationSettingsMutation.mutateAsync({
        id: pollId,
        data: { options: notificationEnabled.map((enabled) => ({ notificationEnabled: enabled })) },
        headers: { 'Idempotency-Key': requestKey() },
      })
      invalidatePolls()
      toast.success('Оповещения обновлены.')
      return true
    } catch {
      return false
    }
  }
  const handleArchivePoll = async (pollId: string): Promise<boolean> => {
    try {
      await archivePollMutation.mutateAsync({ id: pollId, headers: { 'Idempotency-Key': requestKey() } })
      invalidatePolls()
      invalidateArchivedPolls()
      toast.success('Опрос перемещён в архив.')
      return true
    } catch {
      return false
    }
  }
  const handleDeleteArchivedPoll = async (pollId: string): Promise<boolean> => {
    try {
      await deleteArchivedPollMutation.mutateAsync({ id: pollId, headers: { 'Idempotency-Key': requestKey() } })
      invalidateArchivedPolls()
      toast.success('Архивный опрос удалён.')
      return true
    } catch {
      return false
    }
  }
  const handleUpdateMatch = async (match: NormalizedMatch, values: EditorValues, key: string): Promise<boolean> => {
    try {
      await updateMatchMutation.mutateAsync({ id: match.id, data: matchRequest(values), headers: { 'Idempotency-Key': key, 'If-Match': String(match.version) } })
      setConflict('')
      invalidateMatches()
      toast.success('Карточка матча обновлена.')
      return true
    } catch {
      return false
    }
  }
  const handleArchiveMatch = async (match: NormalizedMatch): Promise<boolean> => {
    try {
      await archiveMatchMutation.mutateAsync({ id: match.id, headers: { 'Idempotency-Key': requestKey(), 'If-Match': String(match.version) } })
      invalidateMatches()
      invalidateArchivedMatches()
      toast.success('Матч перемещён в архив.')
      return true
    } catch {
      return false
    }
  }
  const handleDeleteArchivedMatch = async (match: NormalizedMatch): Promise<boolean> => {
    try {
      await deleteArchivedMatchMutation.mutateAsync({ id: match.id, headers: { 'Idempotency-Key': requestKey(), 'If-Match': String(match.version) } })
      invalidateArchivedMatches()
      toast.success('Архивный матч удалён.')
      return true
    } catch {
      return false
    }
  }
  const handleCreateVenue = async (values: VenueFormValues) => {
    const response = await createVenueMutation.mutateAsync({ data: values, headers: { 'Idempotency-Key': requestKey() } })
    invalidateVenues()
    return normalizeVenue(response.venue)
  }
  const handleUpdateVenue = async (venue: NormalizedVenue, values: VenueFormValues) => {
    await updateVenueMutation.mutateAsync({ id: venue.id, data: values, headers: { 'Idempotency-Key': requestKey(), 'If-Match': String(venue.version) } })
    invalidateVenues(); invalidateMatches()
  }
  const handleDeleteVenue = async (venue: NormalizedVenue): Promise<boolean> => {
    try {
      await deleteVenueMutation.mutateAsync({ id: venue.id, headers: { 'Idempotency-Key': requestKey(), 'If-Match': String(venue.version) } })
      invalidateVenues()
      toast.success('Площадка удалена.')
      return true
    } catch {
      return false
    }
  }
  const matchSaving = [createMatchMutation, updateMatchMutation, archiveMatchMutation, deleteArchivedMatchMutation].some((mutation) => mutation.isPending)
  const pollSaving = createPollMutation.isPending || archivePollMutation.isPending || deleteArchivedPollMutation.isPending || updatePollNotificationSettingsMutation.isPending
  const venueSaving = [createVenueMutation, updateVenueMutation, deleteVenueMutation].some((mutation) => mutation.isPending)
  const loading = matchesQuery.isLoading || archivedMatchesQuery.isLoading || pollsQuery.isLoading || archivedPollsQuery.isLoading || venuesQuery.isLoading
  const failure = [matchesQuery.error, archivedMatchesQuery.error, pollsQuery.error, archivedPollsQuery.error, venuesQuery.error].find((error) => error !== null && error !== undefined)

  function renderTab() {
    if (tab === 'actions') return <ActionsPanel
      canManageAdmins={canManageAdmins}
      canSendWeather={canManageAdmins || legacyApi}
      weatherPending={weatherMutation.isPending}
      onSendWeather={() => setWeatherConfirmationOpen(true)}
    />
    if (loading) return <StateScreen kind="loading" title="Загружаем данные" copy="Синхронизируем данные…" />
    if (tab === 'matches') return <MatchesPanel
      matches={matches} archivedMatches={archivedMatches} venues={venues} saving={matchSaving}
      conflict={conflict} onClearConflict={() => setConflict('')}
      onCreate={handleCreateMatch} onUpdate={handleUpdateMatch} onArchive={handleArchiveMatch}
      onDeleteArchived={handleDeleteArchivedMatch} onCreateVenue={handleCreateVenue}
    />
    if (tab === 'polls') return <PollsPanel
      templatesEnabled={!legacyApi} onMutationError={handleMutationError}
      polls={pollsQuery.data?.polls ?? []} archivedPolls={archivedPollsQuery.data?.polls ?? []} saving={pollSaving}
      onCreate={handleCreatePoll} onUpdateNotificationSettings={handleUpdatePollNotificationSettings}
      onArchive={handleArchivePoll} onDeleteArchived={handleDeleteArchivedPoll}
    />
    return <VenuesPanel venues={venues} saving={venueSaving}
      onCreate={handleCreateVenue} onUpdate={handleUpdateVenue} onDelete={handleDeleteVenue} />
  }

  return <div className="app-shell flex flex-col">
    <main key={tab} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pt-4 pb-5">
      {tab !== 'actions' && failure !== undefined ? <Alert variant="destructive" className="mb-4"><TriangleAlert /><AlertTitle>Не удалось загрузить данные</AlertTitle><AlertDescription>{errorMessage(failure)}</AlertDescription></Alert> : null}
      {renderTab()}
    </main>
    <TabBar value={tab} onChange={setTab} />
    <ConfirmationSheet open={weatherConfirmationOpen} title="Отправить погоду?" confirmLabel="Отправить"
      pending={weatherMutation.isPending} onOpenChange={setWeatherConfirmationOpen}
      onConfirm={() => { setWeatherConfirmationOpen(false); weatherMutation.mutate() }} />
  </div>
}

export default App
