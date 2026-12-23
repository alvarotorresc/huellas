// An installed app must keep working when the API starts to send a field it does
// not know yet. The shared schemas refuse unknown keys, so those are left out.
import type { z } from 'zod';

type Issue = z.core.$ZodIssue;
interface Unknown {
  path: PropertyKey[];
  keys: string[];
}

/** The unknown keys behind some issues, or `null` if anything else is wrong. */
function unknownKeys(issues: Issue[], base: PropertyKey[] = []): Unknown[] | null {
  const found: Unknown[] = [];
  for (const issue of issues) {
    const path = [...base, ...issue.path];
    if (issue.code === 'unrecognized_keys') {
      found.push({ path, keys: issue.keys });
    } else if (issue.code === 'invalid_union') {
      // The shape that was meant is the one with nothing wrong but extra keys.
      const branch = issue.errors.map((errors) => unknownKeys(errors, path)).find(Boolean);
      if (!branch) return null;
      found.push(...branch);
    } else {
      return null;
    }
  }
  return found;
}

export function parseTolerant<Schema extends z.ZodType>(
  schema: Schema,
  value: unknown,
): z.ZodSafeParseResult<z.output<Schema>> {
  const result = schema.safeParse(value);
  if (result.success) return result;
  const extra = unknownKeys(result.error.issues);
  if (!extra) return result;

  const copy = structuredClone(value);
  for (const { path, keys } of extra) {
    const target = path.reduce<unknown>(
      (node, key) => (node as Record<PropertyKey, unknown>)[key],
      copy,
    ) as Record<string, unknown>;
    for (const key of keys) delete target[key];
  }
  return schema.safeParse(copy);
}
