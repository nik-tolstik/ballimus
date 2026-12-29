import { useState } from 'react'
import {
  createIdempotencyKey,
  getErrorCode,
  getListPollTemplatesQueryKey,
  useCreatePollTemplate,
  useDeletePollTemplate,
  useListPollTemplates,
  useUpdatePollTemplate,
  type PollResponseDto,
  type PollTemplateResponseDto,
} from '@football/api-client'
import { useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, Files, Pencil, Plus, Trash2 } from 'lucide-react'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import { Empty, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty'
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'
import { ConfirmationSheet } from './confirmation-sheet'
import { PollEditor, pollEditorValues, pollRequest, type PollEditorValues } from './poll-editor'

export type TemplateView =
  | { kind: 'list' }
  | { kind: 'create'; source?: PollResponseDto }
  | { kind: 'edit'; source: PollTemplateResponseDto }

interface PollTemplatesProps {
  readonly view: TemplateView | undefined
  readonly onChange: (view: TemplateView | undefined) => void
  readonly onUse: (template: PollTemplateResponseDto) => void
  readonly onMutationError: (error: unknown) => void
}

function versionedRequest(template: PollTemplateResponseDto, key = createIdempotencyKey()) {
  return {
    id: template.id,
    headers: { 'Idempotency-Key': key, 'If-Match': String(template.version) },
  }
}

export function PollTemplates({ view, onChange, onUse, onMutationError }: PollTemplatesProps) {
  const [deleting, setDeleting] = useState<PollTemplateResponseDto>()
  const client = useQueryClient()
  const templates = useListPollTemplates({ query: { enabled: view !== undefined, refetchOnWindowFocus: true } })
  const create = useCreatePollTemplate()
  const update = useUpdatePollTemplate()
  const remove = useDeletePollTemplate()
  const pending = create.isPending || update.isPending || remove.isPending
  const editor = view?.kind === 'create' || view?.kind === 'edit' ? view : undefined
  const refresh = () => client.invalidateQueries({ queryKey: getListPollTemplatesQueryKey() })

  function handleError(error: unknown) {
    const code = getErrorCode(error)
    if (code === 'CONFLICT' || code === 'RESOURCE_NOT_FOUND') {
      setDeleting(undefined)
      void refresh()
      toast.error(code === 'CONFLICT' ? 'Шаблон изменился. Откройте его заново.' : 'Этот шаблон уже удалён.')
    } else {
      onMutationError(error)
    }
  }

  async function save(values: PollEditorValues, key: string, name: string) {
    if (!editor || pending) return
    const data = { ...pollRequest(values), name }
    try {
      if (editor.kind === 'edit') await update.mutateAsync({ ...versionedRequest(editor.source, key), data })
      else await create.mutateAsync({ data, headers: { 'Idempotency-Key': key } })
      onChange({ kind: 'list' })
      void refresh()
      toast.success('Шаблон сохранён.')
    } catch (error) {
      handleError(error)
    }
  }

  async function confirmDelete() {
    if (!deleting || pending) return
    try {
      await remove.mutateAsync(versionedRequest(deleting))
      setDeleting(undefined)
      void refresh()
      toast.success('Шаблон удалён.')
    } catch (error) {
      handleError(error)
    }
  }

  return <Sheet open={view !== undefined} onOpenChange={(open) => { if (!open && !pending) onChange(undefined) }}>
    <SheetContent side="bottom" aria-describedby={undefined}
      className={cn('mx-auto max-h-[92svh] w-full max-w-[480px] gap-0 rounded-t-2xl p-0', editor && 'data-[side=bottom]:h-[min(92svh,48rem)]')}>
      <div className="mx-auto mt-2 h-1 w-10 rounded-full bg-muted-foreground/35" />
      <SheetHeader className="flex-row items-center gap-1 py-1.5 pr-12 min-h-14">
        {editor ? <Button type="button" variant="ghost" size="icon" className="-ml-2 size-10" aria-label="К списку шаблонов"
          disabled={pending} onClick={() => onChange({ kind: 'list' })}><ArrowLeft /></Button> : null}
        <SheetTitle className="text-lg">
          {editor ? editor.kind === 'edit' ? 'Редактировать шаблон' : 'Новый шаблон' : 'Шаблоны опросов'}
        </SheetTitle>
      </SheetHeader>
      {editor ? (
        <PollEditor
          templateName={editor.kind === 'edit' ? editor.source.name : editor.source?.question.slice(0, 80) ?? ''}
          initialValues={editor.source ? pollEditorValues(editor.source) : undefined}
          saving={pending}
          onSave={(values, key, name) => void save(values, key, name)}
        />
      ) : <>
        <div className="min-h-0 overflow-y-auto px-4 pb-4">
          {templates.isPending ? <Skeleton className="h-16" /> : templates.isError ? (
            <div className="grid justify-items-center gap-3 py-5">
              <p role="alert">Не удалось загрузить шаблоны.</p>
              <Button variant="ghost" disabled={templates.isFetching} onClick={() => void templates.refetch()}>Повторить</Button>
            </div>
          ) : templates.data.templates.length === 0 ? (
            <Empty><EmptyHeader><EmptyMedia variant="icon"><Files /></EmptyMedia><EmptyTitle>Шаблонов пока нет</EmptyTitle></EmptyHeader></Empty>
          ) : (
            <ul className="divide-y divide-border" aria-label="Шаблоны опросов">
              {templates.data.templates.map((template) => (
                <li key={template.id} className="flex items-center gap-1">
                  <button type="button" className="flex min-w-0 flex-1 items-center gap-3 rounded-lg py-3 text-left hover:bg-muted"
                    aria-label={`Создать опрос из шаблона «${template.name}»`} onClick={() => onUse(template)}>
                    <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary"><Plus className="size-5" /></span>
                    <span className="grid min-w-0 gap-0.5">
                      <span className="line-clamp-2 text-[15px] font-semibold wrap-anywhere">{template.name}</span>
                      <span className="truncate text-sm text-muted-foreground">
                        {template.question === template.name ? template.options.map((option) => option.text).join(' · ') : template.question}
                      </span>
                    </span>
                  </button>
                  <Button variant="ghost" size="icon-lg" className="size-10 text-muted-foreground" aria-label={`Редактировать шаблон «${template.name}»`}
                    onClick={() => onChange({ kind: 'edit', source: template })}><Pencil /></Button>
                  <Button variant="ghost" size="icon-lg" className="size-10 text-destructive hover:bg-destructive/10 hover:text-destructive"
                    aria-label={`Удалить шаблон «${template.name}»`} onClick={() => setDeleting(template)}><Trash2 /></Button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="sheet-actions">
          <Button className="w-full" onClick={() => onChange({ kind: 'create' })}>
            <Plus data-icon="inline-start" />Новый шаблон
          </Button>
        </div>
      </>}
      <ConfirmationSheet open={deleting !== undefined} title="Удалить шаблон?"
        description={`«${deleting?.name ?? ''}». Уже опубликованные опросы сохранятся.`}
        confirmLabel="Удалить" destructive pending={remove.isPending}
        onOpenChange={(open) => { if (!open) setDeleting(undefined) }}
        onConfirm={() => void confirmDelete()} />
    </SheetContent>
  </Sheet>
}
