import { NextFunction, Request, RequestHandler, Response } from "express";

// Express 4 does not catch rejected promises; without this they crash the process.
export function asyncHandler(
  fn: (req: Request, res: Response, next: NextFunction) => unknown,
): RequestHandler {
  return (req, res, next) => {
    Promise.resolve()
      .then(() => fn(req, res, next))
      .catch(next);
  };
}
