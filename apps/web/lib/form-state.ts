import { describeProblem, type FieldErrors } from '@fgos/contracts';
import type { ApiResult } from './api';

export interface FormState {
  errors: FieldErrors;
  problem?: string;
  /** What was typed, so a refused form does not come back empty. Never holds the password. */
  values: Record<string, string>;
  /** The API said no, so the same question with the same key has no use. */
  answered?: boolean;
}

export type FormAction = (previous: FormState, form: FormData) => Promise<FormState>;

export function readForm(form: FormData): Record<string, string> {
  const texts = [...form].filter((entry): entry is [string, string] => {
    return typeof entry[1] === 'string' && !entry[0].startsWith('$');
  });
  return Object.fromEntries(texts);
}

/** What a form shows when the API refused it, or nothing when it went well. */
export function refused(
  result: ApiResult<unknown>,
  values: Record<string, string>,
  own?: Record<number, string>,
): FormState | undefined {
  if (result.ok) return undefined;
  const answered = result.status !== undefined && result.status < 500;
  return { errors: {}, problem: describeProblem(result.status, own), values, answered };
}
