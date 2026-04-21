/**
 * Zod-based request body validation middleware.
 *
 * Usage:
 *   router.post('/', validateBody(CreateXSchema), async (req, res) => {
 *     const body = req.body as z.infer<typeof CreateXSchema>; // safely typed
 *   });
 *
 * On validation failure returns 400 with a compact list of issues.
 */
import type { Request, Response, NextFunction } from 'express';
import type { ZodSchema } from 'zod';

export function validateBody<T>(schema: ZodSchema<T>) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const result = schema.safeParse(req.body);
    if (!result.success) {
      res.status(400).json({
        error: 'Invalid request body',
        issues: result.error.issues.map(i => ({
          path: i.path.join('.'),
          message: i.message,
        })),
      });
      return;
    }
    // Replace body with the parsed (stripped / defaulted) value.
    req.body = result.data as typeof req.body;
    next();
  };
}
