// Inputs and outputs of the API are checked against the schemas of
// `@huellas/shared`, which the client uses too:
//
//   @Post()
//   @Respond(animalSchema)
//   create(@Body(new ZodPipe(createAnimalSchema)) body: CreateAnimal) {}
import type { FieldError, ErrorCode } from '@huellas/shared';
import { UseInterceptors } from '@nestjs/common';
import type { CallHandler, ExecutionContext, NestInterceptor, PipeTransform } from '@nestjs/common';
import { map } from 'rxjs';
import type { Observable } from 'rxjs';
import type { z } from 'zod';
import { AppError } from './app-error.js';
import { Page } from './page.js';

function fieldErrors(issue: z.core.$ZodIssue): FieldError[] {
  // One entry per unknown field, so that each one is named.
  if (issue.code === 'unrecognized_keys') {
    return issue.keys.map((key) => ({ field: [...issue.path, key].join('.'), code: issue.code }));
  }
  return [{ field: issue.path.join('.'), code: errorCodeOf(issue) ?? issue.code }];
}

/** A rule can ask for a more precise answer than `VALIDATION_ERROR`. */
function errorCodeOf(issue: z.core.$ZodIssue): ErrorCode | undefined {
  return issue.code === 'custom' ? (issue.params?.errorCode as ErrorCode | undefined) : undefined;
}

/** The value as the schema reads it, or the 400 that says what is wrong. */
export function parseInput<Schema extends z.ZodType>(
  schema: Schema,
  value: unknown,
): z.output<Schema> {
  const result = schema.safeParse(value);
  if (result.success) return result.data;

  const { issues } = result.error;
  const code = issues.map(errorCodeOf).find((found) => found !== undefined);
  throw new AppError(code ?? 'VALIDATION_ERROR', 400, issues.flatMap(fieldErrors));
}

/** Validates a body, a query or a parameter against its schema. */
export class ZodPipe<Schema extends z.ZodType> implements PipeTransform<unknown, z.output<Schema>> {
  constructor(private readonly schema: Schema) {}

  transform(value: unknown): z.output<Schema> {
    return parseInput(this.schema, value);
  }
}

class ResponseSchemaInterceptor implements NestInterceptor {
  constructor(private readonly schema: z.ZodType) {}

  intercept(_context: ExecutionContext, next: CallHandler): Observable<unknown> {
    // A response that does not match is a defect: it fails as a 500 instead of
    // sending something the schema does not allow.
    return next.handle().pipe(map((data: unknown) => this.schema.parse(data)));
  }
}

/** Checks what a route answers, before it is wrapped in the envelope. */
export function Respond(schema: z.ZodType): MethodDecorator & ClassDecorator {
  return UseInterceptors(new ResponseSchemaInterceptor(schema));
}

class PageSchemaInterceptor implements NestInterceptor {
  constructor(private readonly item: z.ZodType) {}

  intercept(_context: ExecutionContext, next: CallHandler): Observable<unknown> {
    return next.handle().pipe(
      map(
        (page: Page<unknown>) =>
          new Page(
            page.items.map((item) => this.item.parse(item)),
            page.nextCursor,
          ),
      ),
    );
  }
}

/** Like `Respond`, for a route that answers a page: every item is checked. */
export function RespondPage(item: z.ZodType): MethodDecorator & ClassDecorator {
  return UseInterceptors(new PageSchemaInterceptor(item));
}
