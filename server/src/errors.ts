import { STATUS_CODES } from 'node:http'
import type { Response } from 'express'
import pg from 'pg'

// Each failure a route answers differently gets its own class and a stable `code`.
// Routes branch on the class, and the response carries the code beside the message,
// so a client or test decides on the code and the wording stays free to change.

export type ErrorCode = 'not_found' | 'invalid_relationship_type' | 'self_relationship' | 'duplicate' | 'unknown_field'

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
export function isDuplicateKey(error: unknown): boolean {
  const driverError = error instanceof Error && error.cause instanceof pg.DatabaseError ? error.cause : error
  return driverError instanceof pg.DatabaseError && driverError.code === UNIQUE_VIOLATION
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
