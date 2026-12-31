import { STATUS_CODES } from 'node:http'
import type { Response } from 'express'
import pg from 'pg'

// Each failure a route answers differently gets its own class and a stable `code`.
// Routes branch on the class, and the response carries the code beside the message,
// so a client or test decides on the code and the wording stays free to change.

export type ErrorCode =
  | 'not_found'
  | 'invalid_relationship_type'
  | 'self_relationship'
  | 'duplicate'
  | 'event_changed'
  | 'unknown_field'
  | 'database_unavailable'

export class NotFoundError extends Error {
  readonly code = 'not_found' satisfies ErrorCode
}

export class InvalidRelationshipTypeError extends Error {
  readonly code = 'invalid_relationship_type' satisfies ErrorCode
}

export class SelfRelationshipError extends Error {
  readonly code = 'self_relationship' satisfies ErrorCode
}

// Postgres's unique_violation, which a repeated event id raises on the primary key and a
// repeated relationship on its unique index.
const UNIQUE_VIOLATION = '23505'

// drizzle wraps the driver's error in its own, with the driver's as the cause.
function driverErrorOf(error: unknown): unknown {
  return error instanceof Error && error.cause instanceof Error ? error.cause : error
}

export function isDuplicateKey(error: unknown): boolean {
  const driverError = driverErrorOf(error)
  return driverError instanceof pg.DatabaseError && driverError.code === UNIQUE_VIOLATION
}

// Postgres's classes for a lost connection (08), too few resources (53) and an operator's or a timeout's
// cancel (57).
const UNAVAILABLE_SQLSTATE_CLASSES = ['08', '53', '57']
const UNAVAILABLE_SOCKET_CODES = new Set([
  'ECONNREFUSED',
  'ECONNRESET',
  'ETIMEDOUT',
  'EHOSTUNREACH',
  'ENETUNREACH',
  'ENOTFOUND',
  'EAI_AGAIN',
  'EPIPE',
])
// node-postgres raises these with no code when a connection, or a query on one, runs out of time or ends.
const UNAVAILABLE_DRIVER_MESSAGES = [/^timeout exceeded when trying to connect$/, /^Connection terminated/, /^Query read timeout$/]

// True when the database could not answer, as opposed to refusing what was asked.
export function isDatabaseUnavailable(error: unknown): boolean {
  const driverError = driverErrorOf(error)
  if (driverError instanceof pg.DatabaseError) {
    return UNAVAILABLE_SQLSTATE_CLASSES.some((sqlClass) => driverError.code?.startsWith(sqlClass))
  }
  if (!(driverError instanceof Error)) return false
  const code = (driverError as NodeJS.ErrnoException).code
  return (
    (code !== undefined && UNAVAILABLE_SOCKET_CODES.has(code)) ||
    UNAVAILABLE_DRIVER_MESSAGES.some((message) => message.test(driverError.message))
  )
}

// The one error body every answer carries: the status text, a sentence a person reads,
// and the code a client branches on where the failure has one. A refused body field
// is named in `field`.
export function sendError(res: Response, status: number, message: string, code?: ErrorCode, field?: string): void {
  res.status(status).json({
    error: STATUS_CODES[status] ?? 'Error',
    message,
    ...(code && { code }),
    ...(field !== undefined && { field }),
  })
}
