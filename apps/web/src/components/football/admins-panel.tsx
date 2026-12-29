import { useState, type FormEvent } from 'react'
import {
  getErrorCode,
  getListMiniAppAdminsQueryKey,
  useGrantMiniAppAdmin,
  useListMiniAppAdmins,
  useListMiniAppGroupMembers,
  useRevokeMiniAppAdmin,
  type MiniAppGroupMemberResponseDto,
} from '@football/api-client'
import { useQueryClient } from '@tanstack/react-query'
import { Plus, TriangleAlert } from 'lucide-react'
import { toast } from 'sonner'

import { Alert, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { ConfirmationSheet } from './confirmation-sheet'

function memberLabel(member: MiniAppGroupMemberResponseDto, members: readonly MiniAppGroupMemberResponseDto[]): string {
  if (member.username !== null) return `${member.displayName} · @${member.username}`
  const duplicateName = members.some((entry) => entry.telegramUserId !== member.telegramUserId
    && entry.username === null && entry.displayName === member.displayName)
  return duplicateName ? `${member.displayName} · ${member.telegramUserId}` : member.displayName
}

export function AdminsPanel() {
  const [selectedId, setSelectedId] = useState('')
  const [manualId, setManualId] = useState('')
  const [confirmId, setConfirmId] = useState<string>()
  const [revokeId, setRevokeId] = useState<string>()
  const [formError, setFormError] = useState('')
  const queryClient = useQueryClient()
  const admins = useListMiniAppAdmins()
  const group = useListMiniAppGroupMembers()
  const refreshAdmins = () => queryClient.invalidateQueries({ queryKey: getListMiniAppAdminsQueryKey() })
  const grant = useGrantMiniAppAdmin({ mutation: { onSuccess: refreshAdmins } })
  const revoke = useRevokeMiniAppAdmin({ mutation: { onSuccess: refreshAdmins } })
  const pending = grant.isPending || revoke.isPending
  const adminIds = new Set(admins.data?.telegramUserIds)
  const members = group.data?.members ?? []
  const available = members.filter((member) => !adminIds.has(member.telegramUserId))
    .sort((left, right) => left.displayName.localeCompare(right.displayName, 'ru') || left.telegramUserId.localeCompare(right.telegramUserId))
  const selected = available.find((member) => member.telegramUserId === selectedId)
  const revokeMember = members.find((member) => member.telegramUserId === revokeId)
  const manual = group.isError || (group.isSuccess && members.length === 0)
  const targetId = manual ? manualId.trim() : selected?.telegramUserId
  const canGrant = admins.isSuccess && targetId !== undefined && /^[1-9]\d{0,15}$/u.test(targetId)
    && Number.isSafeInteger(Number(targetId)) && !adminIds.has(targetId) && !pending

  function addAdmin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!canGrant || targetId === undefined) return
    if (manual) setConfirmId(targetId)
    else void grantAdmin(targetId)
  }

  async function grantAdmin(telegramUserId: string) {
    setFormError('')
    try {
      await grant.mutateAsync({ telegramUserId })
      setSelectedId('')
      setManualId('')
      toast.success('Доступ администратора выдан.')
    } catch (error) {
      const code = getErrorCode(error)
      if (code === 'TELEGRAM_GROUP_MEMBER_REQUIRED') {
        setSelectedId('')
        setFormError('Этот аккаунт не входит в группу.')
        if (!manual) void group.refetch()
      } else if (code === 'TELEGRAM_OWNER_IMMUTABLE') {
        setFormError('У владельца уже есть доступ.')
      } else if (code === 'TELEGRAM_GROUP_MEMBERS_UNAVAILABLE') {
        setFormError('Не удалось проверить участие в группе. Попробуйте ещё раз.')
      } else {
        setFormError('Не удалось выдать доступ. Попробуйте ещё раз.')
      }
    } finally {
      setConfirmId(undefined)
    }
  }

  async function revokeAdmin(telegramUserId: string) {
    try {
      await revoke.mutateAsync({ telegramUserId })
      setRevokeId(undefined)
      toast.success('Доступ администратора отозван.')
    } catch {
      toast.error('Не удалось отозвать доступ. Попробуйте ещё раз.')
    }
  }

  return (
    <section className="flex flex-col gap-5">
      <form className="grid gap-2" onSubmit={addAdmin}>
        <Label htmlFor="admin-group-member">{manual ? 'Telegram ID участника' : 'Участник группы'}</Label>
        <div className="flex flex-col gap-2 min-[410px]:flex-row">
          {manual ? <Input id="admin-group-member" inputMode="numeric" autoComplete="off" maxLength={16}
            value={manualId} disabled={pending || !admins.isSuccess} aria-invalid={formError !== ''}
            aria-describedby={formError === '' ? undefined : 'admin-member-error'}
            onChange={(event) => { setManualId(event.target.value); setFormError('') }} />
            : <Select value={selected?.telegramUserId ?? ''} onValueChange={(id) => { setSelectedId(id); setFormError('') }}
            disabled={pending || !admins.isSuccess || available.length === 0}>
            <SelectTrigger id="admin-group-member" className="min-h-11 w-full min-w-0 shadow-none min-[410px]:flex-1" aria-invalid={formError !== ''}
              aria-describedby={formError === '' ? undefined : 'admin-member-error'}>
              <SelectValue placeholder={group.isPending ? 'Загрузка…' : available.length === 0 ? 'Нет доступных участников' : 'Выберите участника'} />
            </SelectTrigger>
            <SelectContent position="popper" align="start" className="max-w-[calc(100vw-2rem)]">
              {available.map((member) => <SelectItem key={member.telegramUserId} value={member.telegramUserId}>
                <span className="min-w-0 truncate">{memberLabel(member, members)}</span>
              </SelectItem>)}
            </SelectContent>
          </Select>}
          <Button type="submit" className="h-11" disabled={!canGrant}>
            <Plus data-icon="inline-start" />Добавить
          </Button>
        </div>
        {formError !== '' ? <p id="admin-member-error" className="text-sm text-destructive" role="alert">{formError}</p>
          : manual && adminIds.has(manualId.trim()) ? <p className="text-sm text-muted-foreground">Доступ уже выдан.</p> : null}
      </form>
      {group.isError ? <Alert variant="destructive">
        <TriangleAlert />
        <AlertTitle>Не удалось загрузить участников группы</AlertTitle>
        <Button type="button" variant="ghost" className="col-start-2 mt-2 w-fit" disabled={group.isFetching} onClick={() => void group.refetch()}>Повторить</Button>
      </Alert> : null}
      {admins.isError ? (
        <Alert variant="destructive">
          <TriangleAlert /><AlertTitle>Не удалось загрузить список</AlertTitle>
          <Button type="button" variant="ghost" className="col-start-2 mt-2 w-fit" disabled={admins.isFetching} onClick={() => void admins.refetch()}>Повторить</Button>
        </Alert>
      ) : admins.isPending ? <Skeleton className="h-14 w-full" /> : admins.data.telegramUserIds.length === 0 ? (
        <p className="rounded-xl border border-border px-4 py-4 text-center text-sm text-muted-foreground">Администраторов пока нет</p>
      ) : (
        <ul className="divide-y divide-border rounded-xl border border-border bg-card" aria-label="Список администраторов">
          {admins.data.telegramUserIds.map((id) => {
            const member = members.find((entry) => entry.telegramUserId === id)
            const label = member === undefined ? id : memberLabel(member, members)
            return <li key={id} className="flex min-h-14 items-center justify-between gap-2 px-3">
              <span className="min-w-0 py-2 text-sm wrap-anywhere">{label}</span>
              <Button type="button" variant="ghost" size="sm" className="h-11 text-destructive" disabled={pending} aria-label={`Отозвать доступ у ${label}`} onClick={() => setRevokeId(id)}>Отозвать</Button>
            </li>
          })}
        </ul>
      )}
      <ConfirmationSheet
        open={confirmId !== undefined}
        title="Назначить администратором?"
        description={`Аккаунт ${confirmId ?? ''} сможет управлять опросами, матчами и местами.`}
        confirmLabel="Назначить"
        pending={grant.isPending}
        onOpenChange={(open) => { if (!open) setConfirmId(undefined) }}
        onConfirm={() => { if (confirmId !== undefined) void grantAdmin(confirmId) }}
      />
      <ConfirmationSheet
        open={revokeId !== undefined}
        title="Отозвать доступ?"
        description={`Аккаунт ${revokeMember === undefined ? revokeId ?? '' : memberLabel(revokeMember, members)} потеряет доступ к управлению Ballimus.`}
        confirmLabel="Отозвать"
        destructive
        pending={revoke.isPending}
        onOpenChange={(open) => { if (!open) setRevokeId(undefined) }}
        onConfirm={() => { if (revokeId !== undefined) void revokeAdmin(revokeId) }}
      />
    </section>
  )
}
