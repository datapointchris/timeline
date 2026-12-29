import type { Request, Response } from 'express'
import { Router } from 'express'
import { asyncRoute } from './async-route.js'
import { getAllTags, getTagsForEvent, addTagToEvent, removeTagFromEvent } from '../services/tags.service.js'
import { NotFoundError, sendError } from '../errors.js'
import { acceptsOnly, type BodyFields } from '../request-body.js'

interface AddTagInput {
  name: string
}

const ADD_TAG_FIELDS: BodyFields<AddTagInput> = { name: true }

const router = Router()

router.get(
  '/',
  asyncRoute(async (_req: Request, res: Response) => {
    const tags = await getAllTags()
    res.json(tags)
  }),
)

router.get(
  '/events/:eventId/tags',
  asyncRoute(async (req: Request, res: Response) => {
    const tags = await getTagsForEvent(req.params.eventId)
    res.json(tags)
  }),
)

router.post(
  '/events/:eventId/tags',
  asyncRoute(async (req: Request, res: Response) => {
    const input: unknown = req.body
    if (!acceptsOnly(input, ADD_TAG_FIELDS, res)) return

    const { name }: { name: unknown } = input

    if (!name || typeof name !== 'string') {
      sendError(res, 400, 'Tag name is required')
      return
    }

    try {
      const tag = await addTagToEvent(req.params.eventId, name)
      res.status(201).json(tag)
    } catch (error) {
      if (error instanceof NotFoundError) {
        sendError(res, 404, error.message, error.code)
        return
      }
      throw error
    }
  }),
)

router.delete(
  '/events/:eventId/tags/:tagId',
  asyncRoute(async (req: Request, res: Response) => {
    const tagId = parseInt(req.params.tagId, 10)

    if (isNaN(tagId)) {
      sendError(res, 400, 'Invalid tag id')
      return
    }

    const removed = await removeTagFromEvent(req.params.eventId, tagId)

    if (!removed) {
      sendError(res, 404, 'Tag not found on this event')
      return
    }

    res.status(204).send()
  }),
)

export default router
