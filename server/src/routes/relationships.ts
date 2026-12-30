import type { Request, Response } from 'express'
import { Router } from 'express'
import { asyncRoute } from './async-route.js'
import {
  getRelationshipsByEventId,
  createRelationship,
  deleteRelationship,
  getRelationshipById,
} from '../services/relationships.service.js'
import { InvalidRelationshipTypeError, isDuplicateKey, NotFoundError, SelfRelationshipError, sendError } from '../errors.js'
import { acceptsOnly, type BodyFields } from '../request-body.js'
import type { CreateRelationshipInput } from 'shared'

const CREATE_RELATIONSHIP_FIELDS: BodyFields<CreateRelationshipInput> = {
  source_id: true,
  target_id: true,
  type: true,
  notes: true,
}

const router = Router()

router.get(
  '/events/:eventId/relationships',
  asyncRoute(async (req: Request, res: Response) => {
    const relationships = await getRelationshipsByEventId(req.params.eventId)
    res.json(relationships)
  }),
)

router.post(
  '/',
  asyncRoute(async (req: Request, res: Response) => {
    const input: unknown = req.body
    if (!acceptsOnly(input, CREATE_RELATIONSHIP_FIELDS, res)) return

    if (!input.source_id || !input.target_id || !input.type) {
      sendError(res, 400, 'source_id, target_id, and type are required')
      return
    }

    try {
      const relationship = await createRelationship(input)
      res.status(201).json(relationship)
    } catch (error) {
      if (error instanceof NotFoundError) {
        sendError(res, 404, error.message, error.code)
        return
      }
      if (error instanceof InvalidRelationshipTypeError || error instanceof SelfRelationshipError) {
        sendError(res, 400, error.message, error.code)
        return
      }
      if (isDuplicateKey(error)) {
        sendError(res, 409, 'This relationship already exists', 'duplicate')
        return
      }
      throw error
    }
  }),
)

router.get(
  '/:id',
  asyncRoute(async (req: Request, res: Response) => {
    const id = parseInt(req.params.id, 10)

    if (isNaN(id)) {
      sendError(res, 400, 'Invalid relationship id')
      return
    }

    const relationship = await getRelationshipById(id)

    if (!relationship) {
      sendError(res, 404, 'Relationship not found')
      return
    }

    res.json(relationship)
  }),
)

router.delete(
  '/:id',
  asyncRoute(async (req: Request, res: Response) => {
    const id = parseInt(req.params.id, 10)

    if (isNaN(id)) {
      sendError(res, 400, 'Invalid relationship id')
      return
    }

    const deleted = await deleteRelationship(id)

    if (!deleted) {
      sendError(res, 404, 'Relationship not found')
      return
    }

    res.status(204).send()
  }),
)

export default router
