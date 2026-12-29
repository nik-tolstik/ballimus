import { expect, test, type Page } from '@playwright/test'

const venue = {
  id: '1', name: 'BOX365 Пушкинская', mapUrl: 'https://maps.example.test/box365-pushkin', venueType: 'indoor',
  bookingContacts: [], websiteUrl: null, version: 1,
  createdAt: '2026-08-01T12:00:00.000Z', updatedAt: '2026-08-01T12:00:00.000Z',
}

const match = {
  id: '1', chatId: '-100', scheduledAt: '2026-08-12T17:00:00.000Z',
  schedule: { date: '2026-08-12', time: '20:00', timezone: 'Europe/Minsk' }, durationMinutes: 90, venue,
  fieldPriceRubles: 120, version: 1, creatorTelegramUserId: '1', archivedAt: null, deletionRequestedAt: null,
  createdAt: '2026-08-01T12:00:00.000Z', updatedAt: '2026-08-01T12:00:00.000Z',
  publicCard: { publicationState: 'pending', telegramMessageId: '10', publicationAttemptedAt: '2026-08-01T12:00:01.000Z', lastError: null },
}

const poll = {
  id: '1', question: 'Кто играет в воскресенье?',
  options: [
    { text: 'Буду', notificationEnabled: true, voterCount: 0, notificationQueuedAt: null },
    { text: 'Не буду', notificationEnabled: false, voterCount: 0, notificationQueuedAt: null },
  ],
  notificationThreshold: 10, isAnonymous: false, allowsMultipleAnswers: false, allowsRevoting: true,
  publicationState: 'published', closedAt: null, archivedAt: null, lastError: null,
  createdAt: '2026-08-11T12:00:00.000Z', updatedAt: '2026-08-11T12:00:00.000Z',
}

async function mockOwnerApp(page: Page, options: { readonly role?: 'owner' | 'admin' | 'guest' | 'legacy'; readonly existingPoll?: boolean; readonly existingPollOptions?: typeof poll.options; readonly failedPoll?: boolean; readonly uncertainPoll?: boolean } = {}): Promise<{ readonly weatherRequests: string[]; readonly pollRequests: unknown[]; readonly notificationSettingsRequests: unknown[]; readonly voteHistoryRequests: string[]; readonly archivePollRequests: string[]; readonly deleteArchivedPollRequests: string[]; readonly deleteVenueRequests: string[]; readonly archiveMatchRequests: string[]; readonly deleteArchivedMatchRequests: string[]; readonly createMatchRequests: unknown[] }> {
  const weatherRequests: string[] = []
  const pollRequests: unknown[] = []
  const notificationSettingsRequests: unknown[] = []
  const voteHistoryRequests: string[] = []
  const archivePollRequests: string[] = []
  const deleteArchivedPollRequests: string[] = []
  const deleteVenueRequests: string[] = []
  let venueDeleted = false
  const archiveMatchRequests: string[] = []
  const deleteArchivedMatchRequests: string[] = []
  const createMatchRequests: unknown[] = []
  const administrators = new Set<string>()
  let pollListRequests = 0
  let pollArchived = false
  let archivedPollDeleted = false
  let activeArchivedPollDeleted = false
  let matchArchived = false
  let archivedMatchDeleted = false
  const archivedMatch = {
    ...match,
    id: '4',
    schedule: { ...match.schedule, date: '2026-08-10', time: '18:30' },
    durationMinutes: 120,
    fieldPriceRubles: 75,
    archivedAt: '2026-08-14T12:00:00.000Z',
    publicCard: { ...match.publicCard, publicationState: 'deleted' },
  }
  const archivedPoll = {
    ...poll,
    id: '4',
    question: 'Архивный опрос?',
    archivedAt: '2026-08-14T12:00:00.000Z',
    publicationState: 'cancelled',
  }
  const existingPoll = { ...poll, options: options.existingPollOptions ?? poll.options }
  let notificationEnabled = existingPoll.options.map((option) => option.notificationEnabled)
  await page.route('https://telegram.org/js/telegram-web-app.js', (route) => route.fulfill({ contentType: 'application/javascript', body: '' }))
  await page.addInitScript(() => {
    Object.defineProperty(window, '__FOOTBALL_API_BASE_URL__', { configurable: true, value: 'http://127.0.0.1:6174' })
    Object.defineProperty(window, 'Telegram', { configurable: true, value: { WebApp: { initData: 'playwright-owner-fixture', colorScheme: 'light', themeParams: {}, safeAreaInset: {}, contentSafeAreaInset: {}, ready: () => undefined, expand: () => undefined } } })
  })
  await page.route(/\/v1(?:\/|$)/, async (route) => {
    const request = route.request()
    const pathname = new URL(request.url()).pathname
    const json = (body: unknown) => route.fulfill({ contentType: 'application/json', body: JSON.stringify(body) })
    if (request.method() === 'GET' && pathname === '/v1/access/session') {
      const role = options.role ?? 'owner'
      if (role === 'legacy') return route.fulfill({ status: 404 })
      return json({ role, telegramUserId: role === 'owner' ? '100' : '5000000002' })
    }
    if (pathname === '/v1/access/admins') return json({ telegramUserIds: [...administrators] })
    if (pathname === '/v1/access/group-members') return json({ members: [
      { telegramUserId: '5000000002', displayName: 'Иван Петров', username: 'player_one' },
      { telegramUserId: '5000000003', displayName: 'Мария Иванова', username: null },
    ] })
    const adminId = /^\/v1\/access\/admins\/(\d+)$/.exec(pathname)?.[1]
    if (adminId !== undefined && request.method() === 'PUT') {
      administrators.add(adminId)
      return route.fulfill({ status: 204 })
    }
    if (adminId !== undefined && request.method() === 'DELETE') {
      administrators.delete(adminId)
      return route.fulfill({ status: 204 })
    }
    if (request.method() === 'GET' && pathname === '/v1/matches') {
      if (new URL(request.url()).searchParams.get('archived') === 'true') return json({ matches: archivedMatchDeleted ? [] : [archivedMatch, ...(matchArchived ? [{ ...match, archivedAt: '2026-08-15T12:00:00.000Z', version: 2, publicCard: { ...match.publicCard, publicationState: 'deleted' } }] : [])] })
      return json({ matches: [
        ...(matchArchived ? [] : [match]),
        { ...match, id: '2', schedule: { ...match.schedule, time: '21:00' }, venue: { ...venue, id: '2', name: 'BOX365 Второй' }, fieldPriceRubles: 121, publicCard: { ...match.publicCard, publicationState: 'published' } },
        { ...match, id: '3', schedule: { ...match.schedule, time: '22:00' }, venue: { ...venue, id: '3', name: 'BOX365 Третий' }, fieldPriceRubles: 122, publicCard: { ...match.publicCard, publicationState: 'failed', lastError: 'Telegram unavailable' } },
      ] })
    }
    if (request.method() === 'GET' && pathname === '/v1/venues') return json({ venues: venueDeleted ? [] : [venue] })
    if (request.method() === 'GET' && pathname === '/v1/polls') {
      pollListRequests += 1
      const notificationPoll = { ...existingPoll, options: existingPoll.options.map((option, index) => ({ ...option, notificationEnabled: notificationEnabled[index] ?? option.notificationEnabled })) }
      const publicationPoll = options.failedPoll === true
        ? { ...notificationPoll, publicationState: 'failed', lastError: 'Telegram rejected the poll' }
        : options.uncertainPoll === true
          ? { ...notificationPoll, publicationState: 'uncertain', lastError: 'Telegram did not confirm the poll' }
          : notificationPoll
      const currentPoll = pollListRequests < 2 || options.failedPoll === true || options.uncertainPoll === true ? publicationPoll : { ...publicationPoll, options: publicationPoll.options.map((option, index) => index === 0 ? { ...option, voterCount: 1 } : option) }
      if (new URL(request.url()).searchParams.get('archived') === 'true') {
        return json({ polls: [
          ...(archivedPollDeleted ? [] : [archivedPoll]),
          ...(pollArchived && !activeArchivedPollDeleted ? [{ ...publicationPoll, archivedAt: '2026-08-15T12:00:00.000Z', publicationState: 'cancelled' }] : []),
        ] })
      }
      return json({ polls: options.existingPoll === true && !pollArchived ? [currentPoll] : [] })
    }
    if (request.method() === 'GET' && pathname === '/v1/polls/1/vote-history') {
      voteHistoryRequests.push(request.url())
      if (new URL(request.url()).searchParams.get('cursor') === '10') {
        return json({
          timezone: 'Europe/Minsk', nextCursor: null,
          events: [{ kind: 'voted', displayName: 'Иван Иванов', username: 'player_one', previousOptionIndexes: [], selectedOptionIndexes: [0], occurredAt: '2026-08-25T10:00:00.000Z' }],
        })
      }
      return json({
        timezone: 'Europe/Minsk', nextCursor: '10',
        events: [
          { kind: 'cancelled', displayName: 'Иван Иванов', username: 'player_one', previousOptionIndexes: [1], selectedOptionIndexes: [], occurredAt: '2026-08-25T12:00:00.000Z' },
          { kind: 'changed', displayName: 'Иван Иванов', username: 'player_one', previousOptionIndexes: [0], selectedOptionIndexes: [1], occurredAt: '2026-08-25T11:00:00.000Z' },
        ],
      })
    }
    if (request.method() === 'GET' && pathname === '/v1/polls/4/vote-history') {
      voteHistoryRequests.push(request.url())
      return json({ timezone: 'Europe/Minsk', nextCursor: null, events: [] })
    }
    if (request.method() === 'POST' && pathname === '/v1/polls') {
      const body = request.postDataJSON() as Record<string, unknown>
      pollRequests.push(body)
      return json({ poll: { id: '1', ...body, publicationState: 'published', closedAt: null, archivedAt: null, lastError: null, createdAt: '2026-08-11T12:00:00.000Z', updatedAt: '2026-08-11T12:00:00.000Z' } })
    }
    if (request.method() === 'PATCH' && pathname === '/v1/polls/1/notification-settings') {
      const body = request.postDataJSON() as { options: { notificationEnabled: boolean }[] }
      notificationSettingsRequests.push(body)
      notificationEnabled = body.options.map((option) => option.notificationEnabled)
      return json({ poll: { ...existingPoll, options: existingPoll.options.map((option, index) => ({ ...option, notificationEnabled: notificationEnabled[index] ?? option.notificationEnabled })) } })
    }
    if (request.method() === 'POST' && pathname === '/v1/polls/1/archive') { archivePollRequests.push(pathname); pollArchived = true; return json({ poll: { ...poll, archivedAt: '2026-08-11T12:30:00.000Z' } }) }
    if (request.method() === 'DELETE' && pathname === '/v1/polls/1/archive') { deleteArchivedPollRequests.push(pathname); activeArchivedPollDeleted = true; return json({ deleted: true, pollId: '1' }) }
    if (request.method() === 'DELETE' && pathname === '/v1/polls/4/archive') { deleteArchivedPollRequests.push(pathname); archivedPollDeleted = true; return json({ deleted: true, pollId: '4' }) }
    if (request.method() === 'POST' && pathname === '/v1/weather/current') { weatherRequests.push(pathname); return json({ sent: true, observedAt: '2026-08-10T12:00' }) }
    if (request.method() === 'DELETE' && pathname === '/v1/venues/1') { deleteVenueRequests.push(pathname); venueDeleted = true; return json({ deleted: true, venueId: '1' }) }
    if (request.method() === 'POST' && pathname === '/v1/matches') { const body = request.postDataJSON(); createMatchRequests.push(body); return json({ match: { ...match, ...body, id: '5', archivedAt: null, schedule: { date: (body as { date: string }).date, time: (body as { time: string }).time, timezone: 'Europe/Minsk' } } }) }
    if (request.method() === 'POST' && pathname === '/v1/matches/1/archive') { archiveMatchRequests.push(pathname); matchArchived = true; return json({ match: { ...match, archivedAt: '2026-08-15T12:00:00.000Z', version: 2, publicCard: { ...match.publicCard, publicationState: 'deleted' } } }) }
    if (request.method() === 'DELETE' && pathname === '/v1/matches/4/archive') { deleteArchivedMatchRequests.push(pathname); archivedMatchDeleted = true; return json({ deleted: true, matchId: '4' }) }
    return route.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ code: 'NOT_FOUND' }) })
  })
  return { weatherRequests, pollRequests, notificationSettingsRequests, voteHistoryRequests, archivePollRequests, deleteArchivedPollRequests, deleteVenueRequests, archiveMatchRequests, deleteArchivedMatchRequests, createMatchRequests }
}

async function faviconCornerAlpha(page: Page): Promise<number> {
  return page.locator('link[rel="icon"]').evaluate(async (element) => {
    const image = new Image()
    image.src = (element as HTMLLinkElement).href
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = image.naturalWidth
    canvas.height = image.naturalHeight
    const context = canvas.getContext('2d')
    if (context === null) throw new Error('Canvas is unavailable')
    context.drawImage(image, 0, 0)
    return context.getImageData(0, 0, 1, 1).data[3]
  })
}

test('shows static information cards without roster or voting controls', async ({ page }) => {
  const mocked = await mockOwnerApp(page)
  await page.goto('/')

  await expect(page).toHaveTitle('Ballimus Dev')
  await expect(page.locator('link[rel="icon"]')).toHaveAttribute('href', /^data:image\/png;base64,/u)
  await expect.poll(() => faviconCornerAlpha(page)).toBe(0)
  await expect(page.getByRole('heading', { name: 'Опросы', exact: true })).toBeVisible()
  await expect(page.locator('nav[aria-label="Основная навигация"] > button')).toHaveText(['Опросы', 'Матчи', 'Места', 'Действия'])
  await page.getByRole('button', { name: 'Матчи', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Матчи', exact: true })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Среда, 12 августа', exact: true })).toBeVisible()
  await expect(page.getByRole('heading', { name: '20:00–21:30', exact: true })).toBeVisible()
  const mapLink = page.getByRole('link', { name: 'На карте — BOX365 Пушкинская', exact: true })
  await expect(mapLink).toHaveAttribute('href', venue.mapUrl)
  await page.context().route(`${venue.mapUrl}**`, (route) => route.fulfill({ contentType: 'text/html', body: '<title>Map</title>' }))
  const mapPage = page.waitForEvent('popup')
  await mapLink.click()
  await expect(await mapPage).toHaveURL(venue.mapUrl)
  await expect(page.getByText('120 руб.', { exact: true })).toBeVisible()
  await expect(page.getByText('Публикуется', { exact: true })).toHaveAttribute('data-variant', 'info')
  await expect(page.getByText('Опубликована', { exact: true })).toHaveAttribute('data-variant', 'success')
  await expect(page.getByText('Ошибка публикации', { exact: true })).toHaveAttribute('data-variant', 'destructive')
  await expect(page.getByRole('status', { name: 'Публикация карточки' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Карта', exact: true })).toHaveCount(0)
  await expect(page.getByRole('button', { name: /Редактировать матч/u })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Удалить', exact: true })).toHaveCount(0)
  await page.getByRole('button', { name: 'Открыть матч Среда, 12 августа · 20:00-21:30', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Редактировать матч', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Сохранить', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Удалить', exact: true })).toHaveCount(0)
  await page.getByRole('button', { name: 'Действия матча', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Действия с матчем', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'В архив', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Переопубликовать матч', exact: true })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Удалить', exact: true })).toHaveCount(0)
  await expect(page.getByText(/Игроки|Голосования|Состав/u)).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Игроки', exact: true })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'История', exact: true })).toHaveCount(0)
})

test('switches and remembers the theme on the Actions tab without a top banner', async ({ page }) => {
  await mockOwnerApp(page)
  await page.emulateMedia({ colorScheme: 'light' })
  await page.goto('/')
  await page.getByRole('button', { name: 'Действия', exact: true }).click()
  await expect(page.getByRole('banner')).toHaveCount(0)
  await page.getByRole('radio', { name: 'Тёмная' }).click()
  await expect(page.locator('html')).toHaveClass(/dark/)
  await page.reload()
  await page.getByRole('button', { name: 'Действия', exact: true }).click()
  await expect(page.getByRole('radio', { name: 'Тёмная' })).toBeChecked()
  await page.getByRole('radio', { name: 'Светлая' }).click()
  await expect(page.locator('html')).toHaveClass(/light/)
  await page.getByRole('radio', { name: 'Авто' }).click()
  await page.emulateMedia({ colorScheme: 'dark' })
  await expect(page.locator('html')).toHaveClass(/dark/)
})

test('lets the owner confirm access by Telegram ID without a directory', async ({ page }) => {
  await mockOwnerApp(page)
  await page.route('**/v1/access/group-members', (route) => route.fulfill({ json: { members: [] } }))
  await page.goto('/')
  await page.getByRole('button', { name: 'Действия', exact: true }).click()
  await page.getByRole('button', { name: 'Администраторы', exact: true }).click()
  const field = page.getByLabel('Telegram ID участника')
  await field.fill('0')
  const add = page.getByRole('button', { name: 'Добавить', exact: true })
  await expect(add).toBeDisabled()
  await field.fill('5000000002')
  await add.click()
  await page.getByRole('button', { name: 'Отмена', exact: true }).click()
  await expect(page.getByText('Администраторов пока нет')).toBeVisible()
  await add.click()
  await page.getByRole('button', { name: 'Назначить', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Отозвать доступ у 5000000002' })).toBeVisible()
})

test('lets the owner select a group member and revoke their Mini App access', async ({ page }) => {
  await mockOwnerApp(page)
  await page.goto('/')
  await page.getByRole('button', { name: 'Действия', exact: true }).click()
  await page.getByRole('button', { name: 'Администраторы', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Администраторы' })).toBeVisible()
  const select = page.getByRole('combobox', { name: 'Участник группы' })
  await select.click()
  await page.getByRole('option', { name: 'Иван Петров · @player_one' }).click()
  await page.getByRole('button', { name: 'Добавить', exact: true }).click()
  const revoke = page.getByRole('button', { name: 'Отозвать доступ у Иван Петров · @player_one' })
  await expect(revoke).toBeVisible()
  await select.click()
  await expect(page.getByRole('option', { name: 'Мария Иванова' })).toBeVisible()
  await expect(page.getByRole('option', { name: 'Иван Петров · @player_one' })).toHaveCount(0)
  await page.keyboard.press('Escape')
  await revoke.click()
  const confirmation = page.getByRole('dialog', { name: 'Отозвать доступ?' })
  await confirmation.getByRole('button', { name: 'Отмена', exact: true }).click()
  await expect(revoke).toBeVisible()
  await revoke.click()
  await confirmation.getByRole('button', { name: 'Отозвать', exact: true }).click()
  await expect(page.getByText('Администраторов пока нет')).toBeVisible()
})

test('shows operational tabs to an administrator without access management', async ({ page }) => {
  await mockOwnerApp(page, { role: 'admin' })
  await page.goto('/')
  await expect(page.locator('nav[aria-label="Основная навигация"] > button')).toHaveText(['Опросы', 'Матчи', 'Места', 'Действия'])
  await expect(page.getByRole('button', { name: 'Новый опрос', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Матчи', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Новый матч', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Места', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Добавить', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Действия', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Тема', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Администраторы' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Отправить погоду' })).toHaveCount(0)
})

test('directs a group member who needs access to the owner', async ({ page }) => {
  await mockOwnerApp(page, { role: 'guest' })
  await page.goto('/')
  await expect(page.getByText('Нужен доступ администратора')).toBeVisible()
  await expect(page.getByText('5000000002')).toBeVisible()
  await expect(page.getByText('Попросите владельца Ballimus назначить вас администратором.')).toBeVisible()
  await expect(page.getByRole('navigation', { name: 'Основная навигация' })).toHaveCount(0)
})

test('preserves match edits after a failed save', async ({ page }) => {
  await mockOwnerApp(page)
  await page.route('**/v1/matches/1', (route) => route.fulfill({ status: 503, json: {} }))
  await page.goto('/')
  await page.getByRole('button', { name: 'Матчи', exact: true }).click()
  await page.getByRole('button', { name: 'Открыть матч Среда, 12 августа · 20:00-21:30' }).click()
  await expect(page.getByRole('heading', { name: 'Редактировать матч' })).toBeFocused()
  const duration = page.getByLabel('Длительность матча в минутах')
  await duration.fill('120')
  await page.getByRole('button', { name: 'Сохранить', exact: true }).click()
  await expect(page.getByText('Не удалось выполнить запрос. Попробуйте ещё раз.')).toBeVisible()
  await expect(duration).toHaveValue('120')
})

test('archives a match, repeats it, and permanently deletes an archived record', async ({ page }) => {
  const mocked = await mockOwnerApp(page)
  await page.goto('/')

  await page.getByRole('button', { name: 'Матчи', exact: true }).click()
  await page.getByRole('button', { name: 'Открыть матч Среда, 12 августа · 20:00-21:30', exact: true }).click()
  await page.getByRole('button', { name: 'Действия матча', exact: true }).click()
  await expect(page.getByRole('button', { name: 'В архив', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'В архив', exact: true }).click()
  await expect.poll(() => mocked.archiveMatchRequests).toEqual(['/v1/matches/1/archive'])
  await expect(page.getByRole('button', { name: 'Открыть матч Среда, 12 августа · 20:00-21:30', exact: true })).toHaveCount(0)

  await page.getByRole('button', { name: 'Архив матчей', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Архив матчей', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Открыть архивный матч Понедельник, 10 августа · 18:30-20:30', exact: true }).click({ position: { x: 16, y: 16 } })
  await expect(page.getByRole('heading', { name: 'Архивный матч', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Повторить', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Удалить', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Переопубликовать матч', exact: true })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'В архив', exact: true })).toHaveCount(0)

  await page.getByRole('button', { name: 'Повторить', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Новый матч', exact: true })).toBeVisible()
  await expect(page.locator('input[type="date"]')).toHaveValue('2026-08-10')
  await expect(page.getByLabel('Время матча', { exact: true })).toHaveValue('18:30')
  await expect(page.getByLabel('Длительность матча в минутах', { exact: true })).toHaveValue('120')
  await expect(page.getByRole('combobox', { name: 'Выбор места', exact: true })).toContainText('BOX365 Пушкинская')
  await expect(page.getByLabel('Стоимость поля в белорусских рублях', { exact: true })).toHaveValue('75')
  await page.getByRole('button', { name: 'Опубликовать матч', exact: true }).click()
  await expect.poll(() => mocked.createMatchRequests).toEqual([{ date: '2026-08-10', time: '18:30', durationMinutes: 120, venueId: '1', fieldPriceRubles: 75 }])

  await page.getByRole('button', { name: 'Архив матчей', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Открыть архивный матч Понедельник, 10 августа · 18:30-20:30', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Открыть архивный матч Понедельник, 10 августа · 18:30-20:30', exact: true }).click({ position: { x: 16, y: 16 } })
  await page.getByRole('button', { name: 'Удалить', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Удалить матч навсегда?', exact: true })).toBeVisible()
  await expect(page.getByText('Действие нельзя отменить.', { exact: false })).toBeVisible()
  await page.getByRole('button', { name: 'Удалить', exact: true }).click()
  await expect.poll(() => mocked.deleteArchivedMatchRequests).toEqual(['/v1/matches/4/archive'])
  await expect(page.getByRole('button', { name: 'Открыть архивный матч Понедельник, 10 августа · 18:30-20:30', exact: true })).toHaveCount(0)
})

test('does not send current weather when its confirmation is cancelled', async ({ page }) => {
  const mocked = await mockOwnerApp(page, { role: 'legacy' })
  await page.goto('/')

  await page.getByRole('button', { name: 'Действия', exact: true }).click()
  await page.getByRole('button', { name: 'Отправить погоду', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Отправить погоду?', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Отмена', exact: true }).click()

  await expect(page.getByRole('heading', { name: 'Отправить погоду?', exact: true })).toHaveCount(0)
  await expect.poll(() => mocked.weatherRequests).toEqual([])
})

test('sends current weather after its confirmation and keeps the venue catalog available', async ({ page }) => {
  const mocked = await mockOwnerApp(page)
  await page.goto('/')

  await page.getByRole('button', { name: 'Действия', exact: true }).click()
  await page.getByRole('button', { name: 'Отправить погоду', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Отправить погоду?', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Отправить', exact: true }).click()
  await expect.poll(() => mocked.weatherRequests).toEqual(['/v1/weather/current'])
  await page.getByRole('button', { name: 'Места', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Места', exact: true })).toBeVisible()
  await expect(page.getByText('BOX365 Пушкинская', { exact: true })).toBeVisible()
  const mapLink = page.getByRole('link', { name: 'На карте — BOX365 Пушкинская', exact: true })
  await expect(mapLink).toHaveAttribute('href', venue.mapUrl)
  await page.context().route(`${venue.mapUrl}**`, (route) => route.fulfill({ contentType: 'text/html', body: '<title>Map</title>' }))
  const mapPage = page.waitForEvent('popup')
  await mapLink.click()
  await expect(await mapPage).toHaveURL(venue.mapUrl)
  await expect(page.getByRole('heading', { name: 'Места', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Карта', exact: true })).toHaveCount(0)
  await expect(page.getByRole('button', { name: /Редактировать BOX365/u })).toHaveCount(0)
  await expect(page.getByRole('button', { name: /Удалить навсегда/u })).toHaveCount(0)
  await page.getByRole('button', { name: 'Открыть место BOX365 Пушкинская', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Редактировать место', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Сохранить', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'В архив', exact: true })).toHaveCount(0)
  await page.getByRole('button', { name: 'Действия места', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Действия с местом', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Удалить навсегда', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Удалить навсегда', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Удалить место навсегда?', exact: true })).toBeVisible()
  await expect(page.getByText('«BOX365 Пушкинская» больше нельзя будет выбрать для новых матчей.', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Удалить', exact: true }).click()
  await expect.poll(() => mocked.deleteVenueRequests).toEqual(['/v1/venues/1'])
  await expect(page.getByRole('heading', { name: 'Действия с местом', exact: true })).toHaveCount(0)
  await expect(page.getByText('Площадка удалена.', { exact: true })).toBeVisible()
})

test('creates a native poll with an option threshold notification', async ({ page }) => {
  const mocked = await mockOwnerApp(page)
  await page.goto('/')

  await page.getByRole('button', { name: 'Опросы', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Опросы', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Новый опрос', exact: true }).click()
  const publishPoll = page.getByRole('button', { name: 'Опубликовать опрос', exact: true })
  const newOption = page.getByLabel('Новый вариант', { exact: true })
  await expect(newOption).toBeVisible()
  await expect(newOption).toHaveAttribute('placeholder', 'Новый вариант')
  await expect(page.getByLabel('Вариант 1', { exact: true })).toHaveCount(0)
  await expect(page.getByRole('button', { name: /Переместить вариант/u })).toHaveCount(0)
  await expect(page.getByRole('button', { name: /Оповещение для варианта/u })).toHaveCount(0)
  await expect(page.getByRole('button', { name: /Удалить вариант/u })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Добавить вариант', exact: true })).toHaveCount(0)
  await expect(publishPoll).toBeDisabled()
  await page.getByLabel('Вопрос', { exact: true }).fill('Кто играет в воскресенье?')
  await page.waitForTimeout(250)
  const draftTopBeforeCreation = await newOption.evaluate((input) => {
    const row = input.closest('li')
    if (row === null) throw new Error('New poll option row is unavailable')
    return row.getBoundingClientRect().top
  })
  await newOption.fill('Буду')
  const creationAnimation = await page.evaluate(async () => {
    const samples: { createdTop: number; draftTop: number; draftHeight: number }[] = []
    for (let frame = 0; frame < 10; frame += 1) {
      const createdRow = document.querySelector('[aria-label="Вариант 1"]')?.closest('li')
      const draftRow = document.querySelector('[aria-label="Новый вариант"]')?.closest('li')
      if (createdRow === null || createdRow === undefined || draftRow === null || draftRow === undefined) throw new Error('Poll option animation rows are unavailable')
      const createdRect = createdRow.getBoundingClientRect()
      const draftRect = draftRow.getBoundingClientRect()
      samples.push({ createdTop: createdRect.top, draftTop: draftRect.top, draftHeight: draftRect.height })
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
    }
    return samples
  })
  const createdTops = creationAnimation.map((sample) => sample.createdTop)
  const draftTops = creationAnimation.map((sample) => sample.draftTop)
  const draftHeights = creationAnimation.map((sample) => sample.draftHeight)
  expect(Math.max(...createdTops) - Math.min(...createdTops)).toBeLessThan(1)
  expect(Math.abs(createdTops[0]! - draftTopBeforeCreation)).toBeLessThan(1)
  expect(Math.max(...draftTops) - Math.min(...draftTops)).toBeLessThan(1)
  expect(draftHeights.at(-1)).toBeGreaterThan(draftHeights[0] ?? 0)
  expect(draftHeights.every((height, index) => index === 0 || height >= draftHeights[index - 1]!)).toBe(true)
  await expect(page.getByLabel('Вариант 1', { exact: true })).toHaveValue('Буду')
  await expect(newOption).toBeVisible()
  await expect(publishPoll).toBeDisabled()
  await newOption.fill('Не буду')
  await expect(page.getByLabel('Вариант 2', { exact: true })).toHaveValue('Не буду')
  await expect(newOption).toBeVisible()
  await expect(page.getByRole('button', { name: 'Удалить вариант 1', exact: true })).toBeEnabled()
  await expect(page.getByRole('button', { name: 'Удалить вариант 2', exact: true })).toBeEnabled()
  await expect(publishPoll).toBeEnabled()
  const notification = page.getByRole('switch', { name: 'Оповестить о количестве', exact: true })
  await expect(notification).toBeChecked()
  await expect(page.getByLabel('Количество для оповещения', { exact: true })).toHaveValue('10')
  const secondOptionNotification = page.getByRole('button', { name: 'Оповещение для варианта 2', exact: true })
  await expect(secondOptionNotification).toHaveAttribute('aria-pressed', 'true')
  await secondOptionNotification.click()
  await expect(secondOptionNotification).toHaveAttribute('aria-pressed', 'false')
  await notification.click()
  await expect(notification).not.toBeChecked()
  await expect(page.getByRole('button', { name: /Оповещение для варианта/u })).toHaveCount(0)
  await notification.click()
  await expect(notification).toBeChecked()
  await expect(secondOptionNotification).toHaveAttribute('aria-pressed', 'false')
  await newOption.fill('Временно')
  await expect(page.getByLabel('Вариант 3', { exact: true })).toHaveValue('Временно')
  await expect(newOption).toBeVisible()
  await page.getByLabel('Вариант 3', { exact: true }).fill('')
  await expect(page.getByLabel('Вариант 3', { exact: true })).toBeFocused()
  await expect(page.getByLabel('Вариант 3', { exact: true })).toHaveValue('')
  await expect(page.getByRole('button', { name: 'Удалить вариант 3', exact: true })).toBeVisible()
  await page.getByLabel('Вариант 3', { exact: true }).press('Backspace')
  const deletionAnimation = await page.evaluate(async () => {
    const samples: { groupHeight: number; deletedHeight: number | null; maxOverflow: number }[] = []
    for (let frame = 0; frame < 16; frame += 1) {
      const group = document.querySelector('[aria-label="Новый вариант"]')?.closest('ul')
      if (group === null || group === undefined) throw new Error('Poll option group is unavailable during deletion')
      const groupRect = group.getBoundingClientRect()
      const rows = [...group.querySelectorAll(':scope > li')]
      const deletedRow = group.querySelector('[aria-label="Вариант 3"]')?.closest('li')
      const overflow = rows.flatMap((row) => {
        const rect = row.getBoundingClientRect()
        return [rect.bottom - groupRect.bottom, groupRect.top - rect.top]
      })
      samples.push({
        groupHeight: groupRect.height,
        deletedHeight: deletedRow?.getBoundingClientRect().height ?? null,
        maxOverflow: Math.max(0, ...overflow),
      })
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
    }
    return samples
  })
  const deletionGroupHeights = deletionAnimation.map((sample) => sample.groupHeight)
  const deletedOptionHeights = deletionAnimation.flatMap((sample) => sample.deletedHeight === null ? [] : [sample.deletedHeight])
  const deletionGroupHeightIncreases = deletionGroupHeights.slice(1).map((height, index) => height - deletionGroupHeights[index]!)
  expect(deletionAnimation.every((sample) => sample.maxOverflow < 1)).toBe(true)
  expect(Math.max(0, ...deletionGroupHeightIncreases)).toBeLessThan(1)
  expect(deletedOptionHeights.at(-1)).toBeLessThan(deletedOptionHeights[0] ?? 0)
  await expect(page.getByLabel('Вариант 3', { exact: true })).toHaveCount(0)
  await expect(newOption).toBeFocused()
  await newOption.fill('Возможно')
  await expect(page.getByLabel('Вариант 3', { exact: true })).toHaveValue('Возможно')
  await expect(newOption).toBeVisible()
  await expect(page.getByRole('button', { name: 'Удалить вариант 3', exact: true })).toBeEnabled()
  await page.getByRole('button', { name: 'Переместить вариант 3', exact: true }).press('ArrowUp')
  await expect(page.getByLabel('Вариант 2', { exact: true })).toHaveValue('Возможно')
  await expect(page.getByLabel('Вариант 3', { exact: true })).toHaveValue('Не буду')
  await expect(page.getByText('Голос можно отменять', { exact: true })).toBeVisible()
  await expect(page.getByLabel('Анонимное голосование', { exact: true })).toHaveCount(0)
  const multipleAnswers = page.getByRole('switch', { name: 'Несколько ответов', exact: true })
  await expect(multipleAnswers).not.toBeChecked()
  await multipleAnswers.click()
  await expect(multipleAnswers).toBeChecked()
  await publishPoll.click()

  await expect.poll(() => mocked.pollRequests).toEqual([{
    question: 'Кто играет в воскресенье?',
    options: [
      { text: 'Буду', notificationEnabled: true },
      { text: 'Возможно', notificationEnabled: true },
      { text: 'Не буду', notificationEnabled: false },
    ],
    notificationThreshold: 10,
    allowsMultipleAnswers: true,
  }])
  await expect(page.getByText('Опрос отправлен в Telegram.', { exact: true })).toBeVisible()
})

test('uses save and options to archive an active poll', async ({ page }) => {
  const mocked = await mockOwnerApp(page, { existingPoll: true })
  await page.goto('/')

  await page.getByRole('button', { name: 'Опросы', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Опросы', exact: true })).toBeVisible()
  await page.getByRole('button', { name: `Открыть опрос ${poll.question}`, exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Опрос', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Сохранить', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Действия опроса', exact: true })).toBeVisible()
  await expect(page.getByText('Неанонимное голосование', { exact: true })).toBeVisible()
  await expect(page.getByText('Голос можно отменять', { exact: true })).toBeVisible()
  await expect(page.getByText('Оповестить о количестве', { exact: true })).toBeVisible()
  await expect(page.getByLabel('1 голосов', { exact: true })).toBeVisible({ timeout: 5_000 })
  await page.getByRole('button', { name: 'Действия опроса', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Действия с опросом', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Удалить', exact: true })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Переопубликовать', exact: true })).toHaveCount(0)
  await page.getByRole('button', { name: 'В архив', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Переместить опрос в архив?', exact: true })).toBeVisible()
  await expect(page.getByText(`«${poll.question}» будет удалён из Telegram.`, { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'В архив', exact: true }).click()
  await expect.poll(() => mocked.archivePollRequests).toEqual(['/v1/polls/1/archive'])
  await expect(page.getByRole('heading', { name: 'Опрос', exact: true })).toHaveCount(0)
  await expect(page.getByRole('button', { name: `Открыть опрос ${poll.question}`, exact: true })).toHaveCount(0)
  await expect(page.getByText('Опрос перемещён в архив.', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Архив опросов', exact: true }).click()
  await expect(page.getByRole('button', { name: `Открыть архивный опрос ${poll.question}`, exact: true })).toBeVisible()
  await page.getByRole('button', { name: `Открыть архивный опрос ${poll.question}`, exact: true }).click()
  await page.getByRole('button', { name: 'Удалить', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Удалить опрос навсегда?', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Удалить', exact: true }).click()
  await expect.poll(() => mocked.deleteArchivedPollRequests).toEqual(['/v1/polls/1/archive'])
  await expect(page.getByRole('heading', { name: 'Архивный опрос', exact: true })).toHaveCount(0)
  await expect(page.getByRole('button', { name: `Открыть архивный опрос ${poll.question}`, exact: true })).toHaveCount(0)
  await expect(page.getByText('Архивный опрос удалён.', { exact: true })).toBeVisible()
})

test('manages shared templates and only publishes an editable copy on explicit submit', async ({ page }) => {
  const mocked = await mockOwnerApp(page, { role: 'admin' })
  const writes: unknown[] = []
  let template: Record<string, unknown> | undefined
  await page.route(/\/v1\/poll-templates(?:\/7)?$/, async (route) => {
    const request = route.request()
    if (request.method() === 'GET') return route.fulfill({ json: { templates: template ? [template] : [] } })
    writes.push({ method: request.method(), version: request.headers()['if-match'] })
    if (request.method() === 'DELETE') {
      template = undefined
      return route.fulfill({ json: { deleted: true } })
    }
    template = { ...request.postDataJSON(), id: '7', version: request.method() === 'POST' ? 1 : 2 }
    return route.fulfill({ json: { template } })
  })
  await page.goto('/')
  const library = page.getByRole('button', { name: 'Шаблоны', exact: true })
  await library.click()
  await page.getByRole('button', { name: 'Новый шаблон' }).click()
  const save = page.getByRole('button', { name: 'Сохранить шаблон' })
  await page.getByLabel('Название шаблона').fill('Матч')
  await page.getByLabel('Вопрос', { exact: true }).fill('Кто играет?')
  const draft = page.getByLabel('Новый вариант', { exact: true })
  await draft.fill('Играю')
  await expect(save).toBeDisabled()
  await draft.fill('Запас')
  await page.getByRole('button', { name: 'Оповещение для варианта 2' }).click()
  await page.getByLabel('Количество для оповещения').fill('12')
  await page.getByRole('switch', { name: 'Несколько ответов' }).click()
  await save.click()
  await page.getByRole('button', { name: 'Редактировать шаблон «Матч»' }).click()
  await page.getByLabel('Название шаблона').fill('Воскресенье')
  await page.getByLabel('Вариант 2', { exact: true }).fill('В резерве')
  await save.click()
  await page.getByRole('button', { name: 'Создать опрос из шаблона «Воскресенье»' }).click()
  await expect(page.getByLabel('Вопрос', { exact: true })).toHaveValue('Кто играет?')
  await expect(page.getByLabel('Вариант 2', { exact: true })).toHaveValue('В резерве')
  await expect(page.getByLabel('Количество для оповещения')).toHaveValue('12')
  await expect(page.getByRole('switch', { name: 'Несколько ответов' })).toBeChecked()
  await expect(page.getByRole('button', { name: 'Оповещение для варианта 2' })).toHaveAttribute('aria-pressed', 'false')
  expect(mocked.pollRequests).toEqual([])
  await page.getByLabel('Вопрос', { exact: true }).fill('Кто играет завтра?')
  await page.getByRole('button', { name: 'Опубликовать опрос' }).click()
  await expect.poll(() => mocked.pollRequests).toEqual([{
    question: 'Кто играет завтра?',
    options: [{ text: 'Играю', notificationEnabled: true }, { text: 'В резерве', notificationEnabled: false }],
    notificationThreshold: 12, allowsMultipleAnswers: true,
  }])
  await library.click()
  await expect(page.getByText('Кто играет?', { exact: true })).toBeVisible()
  const remove = page.getByRole('button', { name: 'Удалить шаблон «Воскресенье»' })
  await remove.click()
  await page.getByRole('button', { name: 'Отмена', exact: true }).click()
  await remove.click()
  await page.getByRole('button', { name: 'Удалить', exact: true }).click()
  await expect(page.getByText('Шаблонов пока нет')).toBeVisible()
  expect(writes).toEqual([{ method: 'POST', version: undefined }, { method: 'PATCH', version: '1' }, { method: 'DELETE', version: '2' }])
})

test('keeps the editor open if saving a live poll as a template fails', async ({ page }) => {
  const mocked = await mockOwnerApp(page, { existingPoll: true })
  await page.route('**/v1/poll-templates', (route) => route.request().method() === 'GET'
    ? route.fulfill({ json: { templates: [] } })
    : route.fulfill({ status: 503, json: { code: 'DATABASE_UNAVAILABLE' } }))
  await page.goto('/')
  await page.getByRole('button', { name: `Открыть опрос ${poll.question}` }).click()
  await page.getByRole('button', { name: 'Действия опроса' }).click()
  await page.getByRole('button', { name: 'Сохранить как шаблон' }).click()
  await expect(page.getByRole('textbox', { name: 'Вопрос', exact: true })).toHaveValue(poll.question)
  await page.getByLabel('Название шаблона').fill('С выходными')
  await page.getByRole('button', { name: 'Сохранить шаблон' }).click()
  await expect(page.getByText('Не удалось выполнить запрос. Попробуйте ещё раз.')).toBeVisible()
  await expect(page.getByLabel('Название шаблона')).toHaveValue('С выходными')
  expect(mocked.pollRequests).toEqual([])
  expect(mocked.notificationSettingsRequests).toEqual([])
})

test('opens shortcuts from a poll card and keeps the draft after a failed request', async ({ page }) => {
  const mocked = await mockOwnerApp(page, { existingPoll: true })
  const keys: string[] = []
  await page.route('**/v1/polls', (route) => {
    if (route.request().method() !== 'POST') return route.fallback()
    keys.push(route.request().headers()['idempotency-key'] ?? '')
    return keys.length === 1 ? route.fulfill({ status: 503, json: {} }) : route.fallback()
  })
  await page.goto('/')
  await page.getByRole('button', { name: `История голосов — ${poll.question}` }).click()
  await expect(page.getByRole('heading', { name: 'История голосов' })).toBeVisible()
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: `Повторить опрос — ${poll.question}` }).click()
  await expect(page.getByRole('heading', { name: 'Новый опрос' })).toBeFocused()
  const question = page.getByLabel('Вопрос', { exact: true })
  await expect(question).toHaveValue(poll.question)
  await question.fill('Кто играет завтра?')
  await question.press('Enter')
  const firstOption = page.getByLabel('Вариант 1', { exact: true })
  await expect(firstOption).toBeFocused()
  await firstOption.press('Enter')
  await expect(page.getByLabel('Вариант 2', { exact: true })).toBeFocused()
  expect(keys).toEqual([])

  const threshold = page.getByLabel('Количество для оповещения')
  await threshold.fill('14')
  const notifications = page.getByRole('switch', { name: 'Оповестить о количестве' })
  await notifications.click()
  await notifications.click()
  await expect(threshold).toHaveValue('14')

  const publish = page.getByRole('button', { name: 'Опубликовать опрос' })
  await publish.click()
  await expect(page.getByText('Не удалось выполнить запрос. Попробуйте ещё раз.')).toBeVisible()
  await expect(question).toHaveValue('Кто играет завтра?')
  await publish.click()
  await expect(question).toHaveCount(0)
  expect(keys[0]).toBeTruthy()
  expect(keys).toEqual([keys[0], keys[0]])
  expect(mocked.pollRequests).toHaveLength(1)
})

test('repeats an active poll and an archived poll into the creation form', async ({ page }) => {
  const mocked = await mockOwnerApp(page, { existingPoll: true })
  await page.goto('/')

  await page.getByRole('button', { name: 'Опросы', exact: true }).click()
  await page.getByRole('button', { name: `Открыть опрос ${poll.question}`, exact: true }).click()
  await page.getByRole('button', { name: 'Действия опроса', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Действия с опросом', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Повторить', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Новый опрос', exact: true })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Действия с опросом', exact: true })).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'Опрос', exact: true })).toHaveCount(0)
  const creationForm = page.getByRole('form', { name: 'Форма создания опроса', exact: true })
  await expect(creationForm.getByLabel('Вопрос', { exact: true })).toHaveValue(poll.question)
  await expect(creationForm.getByLabel('Вариант 1', { exact: true })).toHaveValue('Буду')
  await expect(creationForm.getByLabel('Вариант 2', { exact: true })).toHaveValue('Не буду')
  await expect(creationForm.getByLabel('Новый вариант', { exact: true })).toBeVisible()
  await expect(creationForm.getByRole('switch', { name: 'Оповестить о количестве', exact: true })).toBeChecked()
  await expect(creationForm.getByLabel('Количество для оповещения', { exact: true })).toHaveValue('10')
  await expect(creationForm.getByRole('button', { name: 'Оповещение для варианта 1', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await expect(creationForm.getByRole('button', { name: 'Оповещение для варианта 2', exact: true })).toHaveAttribute('aria-pressed', 'false')
  await expect(creationForm.getByRole('switch', { name: 'Несколько ответов', exact: true })).not.toBeChecked()
  await page.getByRole('button', { name: 'Опубликовать опрос', exact: true }).click()
  await expect.poll(() => mocked.pollRequests).toEqual([{
    question: poll.question,
    options: [
      { text: 'Буду', notificationEnabled: true },
      { text: 'Не буду', notificationEnabled: false },
    ],
    notificationThreshold: 10,
    allowsMultipleAnswers: false,
  }])
  await expect(page.getByText('Опрос отправлен в Telegram.', { exact: true })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Новый опрос', exact: true })).toHaveCount(0)

  await page.getByRole('button', { name: 'Архив опросов', exact: true }).click()
  await page.getByRole('button', { name: 'Открыть архивный опрос Архивный опрос?', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Архивный опрос', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Повторить', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Новый опрос', exact: true })).toBeVisible()
  await expect(creationForm.getByLabel('Вопрос', { exact: true })).toHaveValue('Архивный опрос?')
  await expect(creationForm.getByLabel('Вариант 1', { exact: true })).toHaveValue('Буду')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('heading', { name: 'Новый опрос', exact: true })).toHaveCount(0)

  await page.getByRole('button', { name: 'Новый опрос', exact: true }).click()
  await expect(creationForm.getByLabel('Вопрос', { exact: true })).toHaveValue('')
  await expect(creationForm.getByLabel('Вариант 1', { exact: true })).toHaveCount(0)
  await expect(creationForm.getByLabel('Новый вариант', { exact: true })).toBeVisible()
})

test('copies the current usernames for the selected poll option as Telegram mentions', async ({ page, context }) => {
  await mockOwnerApp(page, { existingPoll: true })
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.route(/\/v1\/polls\/1\/options\/[01]\/voters$/, async (route) => {
    const path = new URL(route.request().url()).pathname
    if (path.endsWith('/1/voters')) {
      await route.fulfill({ json: { usernames: ['player_one', 'player_two'], withoutUsernameCount: 1, unidentifiedVoteCount: 1 } })
    } else {
      await route.fulfill({ json: { usernames: [], withoutUsernameCount: 0, unidentifiedVoteCount: 0 } })
    }
  })
  await page.goto('/')
  await page.getByRole('button', { name: `Открыть опрос ${poll.question}` }).click()
  await page.getByRole('button', { name: 'Кто выбрал «Не буду»' }).click()
  const mentions = page.getByRole('dialog', { name: 'Кто выбрал вариант' })
  await expect(mentions.getByRole('textbox', { name: 'Упоминания' })).toHaveValue('@player_one @player_two')
  await expect(mentions.getByText('Участники без @username — 1')).toBeVisible()
  await expect(mentions.getByText('Голоса без данных об участнике — 1')).toBeVisible()
  await mentions.getByRole('button', { name: 'Скопировать упоминания' }).click()
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe('@player_one @player_two')

  await page.evaluate(() => {
    Object.defineProperty(navigator.clipboard, 'writeText', {
      value: () => Promise.reject(new DOMException('Clipboard blocked', 'NotAllowedError')),
    })
  })
  await mentions.getByRole('button', { name: 'Скопировать упоминания' }).click()
  await expect(mentions.getByText('Скопируйте выделенный текст вручную.')).toBeVisible()
  const selectedText = await mentions.locator('textarea').evaluate((input) =>
    input.value.slice(input.selectionStart, input.selectionEnd),
  )
  expect(selectedText).toBe('@player_one @player_two')

  await mentions.getByRole('button', { name: 'Закрыть' }).click()
  await page.getByRole('button', { name: 'Кто выбрал «Буду»' }).click()
  await expect(mentions.getByText('Нет упоминаний для копирования.')).toBeVisible()
  await expect(mentions.getByRole('button', { name: 'Скопировать упоминания' })).toHaveCount(0)
})

test('shows paginated vote history for active polls and an empty archive history', async ({ page }) => {
  const mocked = await mockOwnerApp(page, { existingPoll: true })
  await page.goto('/')

  await page.getByRole('button', { name: 'Опросы', exact: true }).click()
  await page.getByRole('button', { name: `Открыть опрос ${poll.question}`, exact: true }).click()
  const firstBell = page.getByRole('button', { name: 'Оповещение для варианта 1', exact: true })
  await firstBell.click()
  await page.getByRole('button', { name: 'История голосов', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'История голосов', exact: true })).toBeVisible()
  await expect(page.getByText('Иван Иванов @player_one', { exact: true })).toHaveCount(2)
  await expect(page.getByText('Отменил голос: Не буду', { exact: true })).toBeVisible()
  await expect(page.getByText('Изменил голос: Буду → Не буду', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Показать ещё', exact: true }).click()
  await expect(page.getByText('Проголосовал: Буду', { exact: true })).toBeVisible()
  await expect.poll(() => mocked.voteHistoryRequests.map((url) => new URL(url).searchParams.get('cursor'))).toEqual([null, '10'])

  await page.keyboard.press('Escape')
  await expect(firstBell).toHaveAttribute('aria-pressed', 'false')
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Архив опросов', exact: true }).click()
  await page.getByRole('button', { name: 'Открыть архивный опрос Архивный опрос?', exact: true }).click()
  await page.getByRole('button', { name: 'История голосов', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'История голосов', exact: true })).toBeVisible()
  await expect(page.getByText('История пуста', { exact: true })).toBeVisible()
})

test('edits only existing poll option notification toggles', async ({ page }) => {
  const mocked = await mockOwnerApp(page, { existingPoll: true })
  await page.goto('/')

  await page.getByRole('button', { name: 'Опросы', exact: true }).click()
  await page.getByRole('button', { name: `Открыть опрос ${poll.question}`, exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Опрос', exact: true })).toBeVisible()
  const firstBell = page.getByRole('button', { name: 'Оповещение для варианта 1', exact: true })
  const secondBell = page.getByRole('button', { name: 'Оповещение для варианта 2', exact: true })
  await expect(firstBell).toHaveAttribute('aria-pressed', 'true')
  await expect(secondBell).toHaveAttribute('aria-pressed', 'false')
  const notificationSheet = page.getByRole('heading', { name: 'Опрос', exact: true }).locator('xpath=ancestor::div[@data-slot="sheet-content"]')
  await expect(notificationSheet.getByRole('textbox')).toHaveCount(0)
  await firstBell.click()
  await secondBell.click()
  await page.getByRole('button', { name: 'Сохранить', exact: true }).click()

  await expect.poll(() => mocked.notificationSettingsRequests).toEqual([{
    options: [{ notificationEnabled: false }, { notificationEnabled: true }],
  }])
  await expect(page.getByText('Оповещения обновлены.', { exact: true })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Опрос', exact: true })).toHaveCount(0)
})

test('keeps poll notification editing visible above long poll details', async ({ page }) => {
  await mockOwnerApp(page, {
    existingPoll: true,
    existingPollOptions: Array.from({ length: 12 }, (_, index) => ({
      text: `Вариант ${String(index + 1)}`,
      notificationEnabled: index === 0,
      voterCount: index,
      notificationQueuedAt: null,
    })),
  })
  await page.goto('/')

  await page.getByRole('button', { name: 'Опросы', exact: true }).click()
  await page.getByRole('button', { name: `Открыть опрос ${poll.question}`, exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Опрос', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Оповещение для варианта 12', exact: true })).toBeVisible()
})

test('dismisses poll notification editing without saving', async ({ page }) => {
  const mocked = await mockOwnerApp(page, { existingPoll: true })
  await page.goto('/')

  await page.getByRole('button', { name: 'Опросы', exact: true }).click()
  await page.getByRole('button', { name: `Открыть опрос ${poll.question}`, exact: true }).click()
  const firstBell = page.getByRole('button', { name: 'Оповещение для варианта 1', exact: true })
  await firstBell.click()
  await expect(firstBell).toHaveAttribute('aria-pressed', 'false')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('heading', { name: 'Опрос', exact: true })).toHaveCount(0)
  await expect.poll(() => mocked.notificationSettingsRequests).toEqual([])

  await page.getByRole('button', { name: `Открыть опрос ${poll.question}`, exact: true }).click()
  await expect(page.getByRole('button', { name: 'Оповещение для варианта 1', exact: true })).toHaveAttribute('aria-pressed', 'true')
})

test('does not offer republishing for failed or uncertain polls', async ({ page }) => {
  await mockOwnerApp(page, { existingPoll: true, failedPoll: true })
  await page.goto('/')

  await page.getByRole('button', { name: 'Опросы', exact: true }).click()
  await expect(page.getByText('Не опубликован', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: `Открыть опрос ${poll.question}`, exact: true }).click()
  await expect(page.getByText('Опрос не опубликован', { exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Переопубликовать', exact: true })).toHaveCount(0)
  await page.getByRole('button', { name: 'Действия опроса', exact: true }).click()
  await expect(page.getByRole('button', { name: 'В архив', exact: true })).toBeVisible()
})

test('shows uncertain poll status without a republish action', async ({ page }) => {
  await mockOwnerApp(page, { existingPoll: true, uncertainPoll: true })
  await page.goto('/')

  await page.getByRole('button', { name: 'Опросы', exact: true }).click()
  await page.getByRole('button', { name: `Открыть опрос ${poll.question}`, exact: true }).click()
  await expect(page.getByText('Проверьте опрос в General', { exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Переопубликовать', exact: true })).toHaveCount(0)
  await page.getByRole('button', { name: 'Действия опроса', exact: true }).click()
  await expect(page.getByRole('button', { name: 'В архив', exact: true })).toBeVisible()
})

test('shows archived polls and permanently deletes them only from the archive', async ({ page }) => {
  const mocked = await mockOwnerApp(page, { existingPoll: true })
  await page.goto('/')

  await page.getByRole('button', { name: 'Опросы', exact: true }).click()
  await page.getByRole('button', { name: 'Архив опросов', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Архив опросов', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Открыть архивный опрос Архивный опрос?', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Архивный опрос', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Удалить', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Удалить', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Удалить опрос навсегда?', exact: true })).toBeVisible()
  await expect(page.getByText('«Архивный опрос?». Действие нельзя отменить.', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Удалить', exact: true }).click()
  await expect.poll(() => mocked.deleteArchivedPollRequests).toEqual(['/v1/polls/4/archive'])
  await expect(page.getByRole('heading', { name: 'Архивный опрос', exact: true })).toHaveCount(0)
  await expect(page.getByText('Архивный опрос удалён.', { exact: true })).toBeVisible()
})

test('reserves space above the bottom navigation for a long poll card on Pixel 5', async ({ page }) => {
  await mockOwnerApp(page, {
    existingPoll: true,
    existingPollOptions: Array.from({ length: 12 }, (_, index) => ({
      text: `Вариант ${String(index + 1)}`,
      notificationEnabled: false,
      voterCount: index,
      notificationQueuedAt: null,
    })),
  })
  await page.goto('/')

  await page.getByRole('button', { name: 'Опросы', exact: true }).click()
  await page.locator('main').evaluate((element) => { element.scrollTop = element.scrollHeight })
  const cardBottom = await page.getByRole('button', { name: `Открыть опрос ${poll.question}`, exact: true }).evaluate((element) => element.getBoundingClientRect().bottom)
  const navigationTop = await page.locator('nav[aria-label="Основная навигация"]').evaluate((element) => element.getBoundingClientRect().top)
  expect(cardBottom).toBeLessThanOrEqual(navigationTop)
})
