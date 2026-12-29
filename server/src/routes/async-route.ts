import type { NextFunction, Request, Response } from 'express'

// Express 4 ignores the promise a handler returns, so a query that fails would leave the request hanging.
// This hands the failure to the error middleware in app.ts, which answers 500.
export function asyncRoute(handler: (req: Request, res: Response) => Promise<void>) {
  return (req: Request, res: Response, next: NextFunction): void => {
    handler(req, res).catch(next)
  }
}
