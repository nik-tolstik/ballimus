import { useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import type { PollCreateDto, PollResponseDto, PollTemplateResponseDto } from '@football/api-client'
import { AnimatePresence, motion, Reorder, useDragControls, useReducedMotion } from 'framer-motion'
import { Bell, BellOff, Check, GripVertical, ListChecks, Plus, RotateCcw, Save, Send, Trash2, UsersRound, type LucideIcon } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Field, FieldError, FieldGroup, FieldLabel, FieldLegend, FieldSet } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { Toggle } from '@/components/ui/toggle'
import { cn } from '@/lib/utils'
import { useSubmissionKey } from '@/lib/use-submission-key'

export interface PollEditorOptionValues {
  readonly key: string
  readonly text: string
  readonly notificationEnabled: boolean
}

export interface PollEditorValues {
  readonly question: string
  readonly options: readonly PollEditorOptionValues[]
  readonly notificationThreshold: string | null
  readonly allowsMultipleAnswers: boolean
}

export function pollRequest(values: PollEditorValues): PollCreateDto {
  return {
    question: values.question.trim(),
    options: values.options.map((option) => ({ text: option.text.trim(), notificationEnabled: option.notificationEnabled })),
    notificationThreshold: values.notificationThreshold === null ? null : Number(values.notificationThreshold),
    allowsMultipleAnswers: values.allowsMultipleAnswers,
  }
}

export function pollEditorValues(source: PollResponseDto | PollTemplateResponseDto): PollEditorValues {
  return {
    question: source.question,
    options: source.options.map((option, index) => ({ key: String(index), text: option.text, notificationEnabled: option.notificationEnabled })),
    notificationThreshold: source.notificationThreshold === null ? null : String(source.notificationThreshold),
    allowsMultipleAnswers: source.allowsMultipleAnswers,
  }
}

interface PollEditorOptionItem extends PollEditorOptionValues {
  readonly isDraft: boolean
  readonly animateEntry: boolean
}

function option(key: number, isDraft: boolean, animateEntry = true): PollEditorOptionItem {
  return { key: String(key), text: '', notificationEnabled: true, isDraft, animateEntry }
}

const settingTone = {
  notification: 'bg-warning/10 text-warning',
  multiple: 'bg-chart-4/10 text-chart-4',
  identity: 'bg-primary/10 text-primary',
  revoting: 'bg-success/10 text-success',
} as const

export function SettingIcon({ icon: Icon, tone }: { readonly icon: LucideIcon; readonly tone: keyof typeof settingTone }) {
  return <span className={cn('flex size-8 shrink-0 items-center justify-center rounded-[10px]', settingTone[tone])}><Icon className="size-4.5" aria-hidden="true" /></span>
}

function PollSetting({
  id,
  label,
  icon,
  tone,
  checked,
  onCheckedChange,
}: {
  readonly id: string
  readonly label: string
  readonly icon: LucideIcon
  readonly tone: keyof typeof settingTone
  readonly checked: boolean
  readonly onCheckedChange: (checked: boolean) => void
}) {
  return <Field orientation="horizontal" className="min-h-12 py-1.5">
    <FieldLabel htmlFor={id} className="min-w-0 flex-1 cursor-pointer items-center font-normal">
      <SettingIcon icon={icon} tone={tone} />
      <span className="min-w-0 wrap-anywhere">{label}</span>
    </FieldLabel>
    <Switch id={id} aria-label={label} checked={checked} onCheckedChange={onCheckedChange} />
  </Field>
}

function NotificationSetting({
  threshold,
  onThresholdChange,
}: {
  readonly threshold: string | null
  readonly onThresholdChange: (threshold: string | null) => void
}) {
  const enabled = threshold !== null
  const previous = useRef('10')
  return <div>
    <Field orientation="horizontal" className="min-h-12 py-1.5">
      <FieldLabel htmlFor="poll-notification-enabled" className="min-w-0 flex-1 cursor-pointer items-center font-normal">
        <SettingIcon icon={UsersRound} tone="notification" />
        <span className="min-w-0 wrap-anywhere">Оповестить о количестве</span>
      </FieldLabel>
      <Switch id="poll-notification-enabled" aria-label="Оповестить о количестве" checked={enabled} onCheckedChange={(checked) => {
        if (threshold) previous.current = threshold
        onThresholdChange(checked ? previous.current : null)
      }} />
    </Field>
    <div aria-hidden={!enabled} className={cn('grid transition-[grid-template-rows,opacity] duration-200 ease-out', enabled ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0')}>
      <div className="overflow-hidden">
        <Field orientation="horizontal" className="pb-2.5 pl-10">
          <FieldLabel htmlFor="poll-notification-threshold" className="font-normal">Порог в голосах</FieldLabel>
          <Input id="poll-notification-threshold" className="h-10 w-24 text-center tabular-nums focus-visible:ring-inset" enterKeyHint="done" aria-label="Количество для оповещения" type="number" min="1" max="1000000" inputMode="numeric" disabled={!enabled} required value={threshold ?? ''} onChange={(event) => onThresholdChange(event.target.value)} />
        </Field>
      </div>
    </div>
  </div>
}

function RevotingCapability() {
  return <Field orientation="horizontal" className="min-h-12 py-1.5">
    <div className="flex min-w-0 flex-1 items-center gap-2 text-sm">
      <SettingIcon icon={RotateCcw} tone="revoting" />
      <span className="min-w-0 wrap-anywhere">Голос можно отменять</span>
    </div>
    <Check className="size-4.5 shrink-0 text-success" aria-hidden="true" />
  </Field>
}

function OptionNotificationToggle({
  optionNumber,
  enabled,
  onEnabledChange,
}: {
  readonly optionNumber: string
  readonly enabled: boolean
  readonly onEnabledChange: (enabled: boolean) => void
}) {
  return <Toggle
    type="button"
    variant="notification"
    size="icon"
    className="size-11 data-[state=on]:shadow-none"
    pressed={enabled}
    aria-label={`Оповещение для варианта ${optionNumber}`}
    onPressedChange={onEnabledChange}
  >
    {enabled ? <Bell /> : <BellOff />}
  </Toggle>
}

function PollOptionRow({
  item,
  index,
  notificationsEnabled,
  inputRef,
  onTextChange,
  onUpdate,
  onDelete,
  onMove,
}: {
  readonly item: PollEditorOptionItem
  readonly index: number
  readonly notificationsEnabled: boolean
  readonly inputRef: (node: HTMLTextAreaElement | null) => void
  readonly onTextChange: (key: string, text: string) => void
  readonly onUpdate: (key: string, patch: Partial<PollEditorOptionValues>) => void
  readonly onDelete: (key: string) => void
  readonly onMove: (key: string, direction: -1 | 1) => void
}) {
  const dragControls = useDragControls()
  const reduceMotion = useReducedMotion()
  const [dragging, setDragging] = useState(false)
  const optionNumber = String(index + 1)

  return <Reorder.Item
    value={item.key}
    dragListener={false}
    dragControls={dragControls}
    onDragStart={() => setDragging(true)}
    onDragEnd={() => setDragging(false)}
    whileDrag={{ scale: 1.015 }}
    {...(reduceMotion ? {} : { exit: { height: 0, marginBottom: -8, opacity: 0, overflow: 'hidden' } })}
    transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
    className={cn('relative list-none rounded-xl', dragging && 'z-10 shadow-lg')}
  >
    <motion.div
      initial={item.animateEntry && !reduceMotion ? { height: 0, opacity: 0, overflow: 'hidden' } : false}
      animate={{ height: 'auto', opacity: 1, transitionEnd: { overflow: 'visible' } }}
      transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
    >
      <Field className="rounded-lg bg-input transition-shadow focus-within:ring-2 focus-within:ring-ring/50">
        <div className="flex items-center py-0.5">
          {item.isDraft ? <span className="flex h-11 w-9 shrink-0 items-center justify-center text-primary" aria-hidden="true"><Plus className="size-4.5" /></span> : <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-11 w-9 touch-none cursor-grab text-muted-foreground active:cursor-grabbing"
            aria-label={`Переместить вариант ${optionNumber}`}
            onPointerDown={(event) => dragControls.start(event)}
            onKeyDown={(event) => {
              if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return
              event.preventDefault()
              onMove(item.key, event.key === 'ArrowUp' ? -1 : 1)
            }}
          >
            <GripVertical />
          </Button>}
          <textarea
            rows={1}
            ref={inputRef}
            aria-label={item.isDraft ? 'Новый вариант' : `Вариант ${optionNumber}`}
            className="max-h-40 min-h-11 min-w-0 flex-1 field-sizing-content resize-none bg-transparent px-1 py-2.5 text-base leading-6 wrap-anywhere outline-none placeholder:text-muted-foreground"
            enterKeyHint="next"
            maxLength={100}
            value={item.text}
            onChange={(event) => onTextChange(item.key, event.target.value.replace(/[\r\n]+/gu, ' '))}
            onKeyDown={(event) => {
              if (item.isDraft || item.text !== '' || (event.key !== 'Backspace' && event.key !== 'Delete')) return
              event.preventDefault()
              onDelete(item.key)
            }}
            placeholder={item.isDraft ? 'Новый вариант' : `Вариант ${optionNumber}`}
          />
          {!item.isDraft && notificationsEnabled ? <OptionNotificationToggle optionNumber={optionNumber} enabled={item.notificationEnabled} onEnabledChange={(notificationEnabled) => onUpdate(item.key, { notificationEnabled })} /> : null}
          {item.isDraft ? null : <Button type="button" variant="ghost" size="icon" className="size-11 text-muted-foreground hover:text-destructive" aria-label={`Удалить вариант ${optionNumber}`} onClick={() => onDelete(item.key)}><Trash2 /></Button>}
        </div>
      </Field>
    </motion.div>
  </Reorder.Item>
}

function initialOptionItems(initialValues: PollEditorValues | undefined): PollEditorOptionItem[] {
  if (initialValues === undefined) return [option(1, true, false)]
  const items = initialValues.options.map((item) => ({ ...item, isDraft: false, animateEntry: false }))
  return items.length < 12 ? [...items, option(items.length, true, false)] : items
}

export function validatePollEditorValues(values: PollEditorValues): string | undefined {
  const question = values.question.trim()
  if (question.length < 1 || question.length > 300) return 'Введите вопрос длиной до 300 символов.'
  if (values.options.length < 2 || values.options.length > 12) return 'Добавьте от 2 до 12 вариантов ответа.'
  for (const item of values.options) {
    const text = item.text.trim()
    if (text.length < 1 || text.length > 100) return 'Заполните каждый вариант ответа (до 100 символов).'
    if (typeof item.notificationEnabled !== 'boolean') return 'Проверьте настройки оповещений для вариантов.'
  }
  if (values.notificationThreshold !== null) {
    const threshold = Number(values.notificationThreshold)
    if (!Number.isSafeInteger(threshold) || threshold < 1 || threshold > 1_000_000) {
      return 'Количество для оповещения должно быть целым числом от 1 до 1 000 000.'
    }
  }
  return undefined
}

function advanceOnEnter(event: KeyboardEvent<HTMLFormElement>) {
  if (event.key !== 'Enter' || event.nativeEvent.isComposing) return
  const field = event.target
  if (!(field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement)) return
  if (event.shiftKey && field.id === 'poll-question') return
  event.preventDefault()
  const fields = Array.from(event.currentTarget.querySelectorAll('textarea, input[data-slot="input"]:enabled'))
  const next = fields[fields.indexOf(field) + 1]
  if (next instanceof HTMLElement) next.focus()
  else field.blur()
}

interface PollEditorProps {
  readonly initialValues?: PollEditorValues | undefined
  readonly saving: boolean
  readonly templateName?: string
  readonly onSave: (values: PollEditorValues, key: string, name: string) => void
}

export function PollEditor({ initialValues, templateName, onSave, saving }: PollEditorProps) {
  const submissionKey = useSubmissionKey()
  const isTemplate = templateName !== undefined
  const [name, setName] = useState(templateName ?? '')
  const [question, setQuestion] = useState(initialValues?.question ?? '')
  const [options, setOptions] = useState<PollEditorOptionItem[]>(() => initialOptionItems(initialValues))
  const [notificationThreshold, setNotificationThreshold] = useState<string | null>(initialValues === undefined ? '10' : initialValues.notificationThreshold)
  const [allowsMultipleAnswers, setAllowsMultipleAnswers] = useState(initialValues?.allowsMultipleAnswers ?? false)
  const [validation, setValidation] = useState('')
  const nextKeyRef = useRef(initialValues === undefined ? 2 : initialValues.options.length + 1)
  const optionInputRefs = useRef(new Map<string, HTMLTextAreaElement>())
  const pendingFocusKeyRef = useRef<string | null>(null)

  useLayoutEffect(() => {
    const pendingFocusKey = pendingFocusKeyRef.current
    if (pendingFocusKey === null) return
    optionInputRefs.current.get(pendingFocusKey)?.focus()
    pendingFocusKeyRef.current = null
  }, [options])

  const updateOption = (key: string, patch: Partial<PollEditorOptionValues>) => {
    setOptions((current) => current.map((item) => item.key === key ? { ...item, ...patch } : item))
    setValidation('')
  }
  const updateOptionText = (key: string, text: string) => {
    setOptions((current) => {
      const index = current.findIndex((item) => item.key === key)
      if (index < 0) return current

      const currentOption = current[index]
      if (currentOption === undefined) return current
      const createsOption = currentOption.isDraft && text.trim().length > 0
      const updated = current.map((item) => item.key === key ? { ...item, text, isDraft: createsOption ? false : item.isDraft } : item)
      if (createsOption && current.length < 12) {
        return [...updated, option(nextKeyRef.current++, true)]
      }
      return updated
    })
    setValidation('')
  }
  const deleteOption = (key: string) => {
    setOptions((current) => {
      if (current.length <= 1) return current
      const index = current.findIndex((item) => item.key === key)
      if (index < 0) return current
      pendingFocusKeyRef.current = current[index + 1]?.key ?? current[index - 1]?.key ?? null
      const remaining = current.filter((candidate) => candidate.key !== key)
      return remaining.some((candidate) => candidate.isDraft) || remaining.length >= 12 ? remaining : [...remaining, option(nextKeyRef.current++, true)]
    })
    setValidation('')
  }
  const moveOption = (key: string, direction: -1 | 1) => {
    setOptions((current) => {
      const from = current.findIndex((item) => item.key === key)
      const to = from + direction
      if (from < 0 || to < 0 || to >= current.length) return current
      if (current[from]?.isDraft === true || current[to]?.isDraft === true) return current
      const next = [...current]
      const [moved] = next.splice(from, 1)
      if (moved === undefined) return current
      next.splice(to, 0, moved)
      return next
    })
    setValidation('')
  }
  const reorderOptions = (orderedKeys: string[]) => {
    setOptions((current) => {
      const optionsByKey = new Map(current.map((item) => [item.key, item]))
      const ordered = orderedKeys.flatMap((key) => {
        const item = optionsByKey.get(key)
        return item === undefined ? [] : [item]
      })
      return [...ordered.filter((item) => !item.isDraft), ...ordered.filter((item) => item.isDraft)]
    })
    setValidation('')
  }
  const updateThreshold = (threshold: string | null) => {
    setNotificationThreshold(threshold)
    setValidation('')
  }
  const submit = () => {
    if (saving || (isTemplate && !name.trim())) return
    const completedOptions = options
      .filter((item) => !item.isDraft && item.text.trim().length > 0)
      .map(({ key, text, notificationEnabled }) => ({ key, text, notificationEnabled }))
    const values = { question, options: completedOptions, notificationThreshold, allowsMultipleAnswers }
    const error = validatePollEditorValues(values)
    if (error !== undefined) { setValidation(error); return }
    setValidation('')
    onSave(values, submissionKey({ ...pollRequest(values), name: name.trim() }), name.trim())
  }

  const completedOptionsCount = options.filter((item) => !item.isDraft && item.text.trim().length > 0).length

  return <form aria-label={isTemplate ? 'Форма шаблона' : 'Форма создания опроса'} className="flex min-h-0 flex-1 flex-col"
    onKeyDown={advanceOnEnter} onSubmit={(event) => { event.preventDefault(); submit() }}>
    <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4">
      <FieldGroup className="gap-4">
        {isTemplate ? <Field>
          <FieldLabel htmlFor="poll-template-name">Название шаблона</FieldLabel>
          <Input id="poll-template-name" enterKeyHint="next" required maxLength={80} value={name} onChange={(event) => setName(event.target.value)} />
        </Field> : null}
        <Field data-invalid={validation.startsWith('Введите вопрос')}>
          <FieldLabel htmlFor="poll-question">Вопрос</FieldLabel>
          <textarea id="poll-question" rows={1} required maxLength={300} enterKeyHint="next"
            className="max-h-36 min-h-11 w-full field-sizing-content resize-none rounded-lg border border-transparent bg-input/70 px-3 py-2.5 text-base leading-snug outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/20"
            value={question} onChange={(event) => { setQuestion(event.target.value); setValidation('') }} />
        </Field>
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <FieldLabel>Варианты ответа</FieldLabel>
            <span className="text-xs tabular-nums text-muted-foreground">{completedOptionsCount < 2 ? 'Минимум 2' : `${completedOptionsCount} из 12`}</span>
          </div>
          <Reorder.Group axis="y" values={options.map((item) => item.key)} onReorder={reorderOptions} className="flex flex-col gap-2" layoutScroll>
            <AnimatePresence initial={false}>
              {options.map((item, index) => <PollOptionRow key={item.key} item={item} index={index} notificationsEnabled={notificationThreshold !== null} inputRef={(node) => { if (node === null) optionInputRefs.current.delete(item.key); else optionInputRefs.current.set(item.key, node) }} onTextChange={updateOptionText} onUpdate={updateOption} onDelete={deleteOption} onMove={moveOption} />)}
            </AnimatePresence>
          </Reorder.Group>
        </div>
        <FieldSet className="gap-0"><FieldLegend variant="label" className="mb-0">Настройки</FieldLegend>
          <FieldGroup className="mt-1 gap-0 divide-y divide-border/70">
            <NotificationSetting threshold={notificationThreshold} onThresholdChange={updateThreshold} />
            <PollSetting id="poll-multiple-answers" label="Несколько ответов" icon={ListChecks} tone="multiple" checked={allowsMultipleAnswers} onCheckedChange={setAllowsMultipleAnswers} />
            <RevotingCapability />
          </FieldGroup>
        </FieldSet>
        <FieldError>{validation}</FieldError>
      </FieldGroup>
    </div>
    <div className="sheet-actions">
      <Button type="submit" className="w-full" disabled={saving || !question.trim() || completedOptionsCount < 2 || (isTemplate && !name.trim())}>
        {isTemplate ? <><Save data-icon="inline-start" />{saving ? 'Сохранение…' : 'Сохранить шаблон'}</>
          : <><Send data-icon="inline-start" />{saving ? 'Публикация…' : 'Опубликовать опрос'}</>}
      </Button>
    </div>
  </form>
}
