import type { Request, Response } from 'express'
import { Router } from 'express'
import { asyncRoute } from './async-route.js'
import { getAllEvents, getEventById, createEvent, updateEvent, deleteEvent, searchEvents } from '../services/events.service.js'
import { isDuplicateKey, sendError } from '../errors.js'
import { acceptsOnly, type BodyFields } from '../request-body.js'
import type { CreateEventInput, UpdateEventInput } from 'shared'

// The fields an event's create and update both write.
const EVENT_FIELDS: BodyFields<Omit<UpdateEventInput, 'updated_at'>> = {
  title: true,
  summary: true,
  details: true,
  date_start: true,
  date_end: true,
  date_precision: true,
  date_display: true,
  is_bce: true,
  type: true,
}

const UPDATE_EVENT_FIELDS: BodyFields<UpdateEventInput> = {
  ...EVENT_FIELDS,
  updated_at: true,
}

const CREATE_EVENT_FIELDS: BodyFields<CreateEventInput> = {
  ...EVENT_FIELDS,
  id: true,
  tags: true,
}

const router = Router()

router.get(
  '/',
  asyncRoute(async (req: Request, res: Response) => {
    const after = req.query.after === undefined ? undefined : parseInt(req.query.after as string, 10)
    const before = req.query.before === undefined ? undefined : parseInt(req.query.before as string, 10)

    if (Number.isNaN(after) || Number.isNaN(before)) {
      sendError(res, 400, 'after and before take a year, negative for BCE')
      return
    }

    const filters = {
      tag: req.query.tag as string | undefined,
      type: req.query.type as string | undefined,
      after,
      before,
    }

    const events = await getAllEvents(filters)
    res.json(events)
  }),
)

router.get(
  '/search',
  asyncRoute(async (req: Request, res: Response) => {
    const query = req.query.q as string

    if (!query) {
      sendError(res, 400, 'Query parameter "q" is required')
      return
    }

    const events = await searchEvents(query, {
      tag: req.query.tag as string | undefined,
      type: req.query.type as string | undefined,
    })
    res.json(events)
  }),
)

router.get(
  '/:id',
  asyncRoute(async (req: Request, res: Response) => {
    const event = await getEventById(req.params.id)

    if (!event) {
      sendError(res, 404, 'Event not found')
      return
    }

    res.json(event)
  }),
)

router.post(
  '/',
  asyncRoute(async (req: Request, res: Response) => {
    const input: unknown = req.body
    if (!acceptsOnly(input, CREATE_EVENT_FIELDS, res)) return

    if (!input.id || !input.title) {
      sendError(res, 400, 'id and title are required')
      return
    }

    try {
      const event = await createEvent(input)
      res.status(201).json(event)
    } catch (error) {
      if (isDuplicateKey(error)) {
        sendError(res, 409, 'Event with this id already exists', 'duplicate')
        return
      }
      throw error
    }
  }),
)

router.put(
  '/:id',
  asyncRoute(async (req: Request, res: Response) => {
    const input: unknown = req.body
    if (!acceptsOnly(input, UPDATE_EVENT_FIELDS, res)) return

    const loadedAt = typeof input.updated_at === 'string' ? new Date(input.updated_at) : null
    if (!loadedAt || Number.isNaN(loadedAt.getTime())) {
      sendError(res, 400, 'updated_at is required, as the event read gave it')
      return
    }

    const result = await updateEvent(req.params.id, input, loadedAt)

    if (result === 'not_found') {
      sendError(res, 404, 'Event not found')
      return
    }
    if (result === 'changed') {
      sendError(res, 409, 'This event changed after you opened it. Reload it, then make your edit again.', 'event_changed')
      return
    }

    res.json(result)
  }),
)

router.delete(
  '/:id',
  asyncRoute(async (req: Request, res: Response) => {
    const deleted = await deleteEvent(req.params.id)

    if (!deleted) {
      sendError(res, 404, 'Event not found')
      return
    }

    res.status(204).send()
  }),
)

export default router
