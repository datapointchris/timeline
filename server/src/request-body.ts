import type { Response } from 'express'
import { sendError } from './errors.js'

// The fields a write route reads, keyed by its request type. Typing the set as
// Record<keyof T, true> makes the compiler reject a set that misses a field of T or
// names one T lacks, so the runtime list cannot drift from the type.
export type BodyFields<T> = Record<keyof T, true>

// A server that drops a field it does not read answers a half-applied write with a
// success, and the client's change is lost without a word. So a write body naming any
// other field is refused with 422 `unknown_field` before anything is written.
// Answers and returns false where the body is refused. The check reads keys only, so
// the route still checks each value it needs.
export function acceptsOnly<T>(body: unknown, fields: BodyFields<T>, res: Response): body is T {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    sendError(res, 400, 'The request body must be a JSON object')
    return false
  }
  const unknown = Object.keys(body).find((key) => !Object.hasOwn(fields, key))
  if (unknown !== undefined) {
    sendError(res, 422, `This route does not read the field "${unknown}"`, 'unknown_field', unknown)
    return false
  }
  return true
}
