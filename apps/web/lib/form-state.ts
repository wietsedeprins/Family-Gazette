import type { FieldErrors } from '@fgos/contracts';

export interface FormState {
  errors: FieldErrors;
  problem?: string;
  /** What was typed, so a refused form does not come back empty. Never holds the password. */
  values: Record<string, string>;
}

export type FormAction = (previous: FormState, form: FormData) => Promise<FormState>;

export function readForm(form: FormData): Record<string, string> {
  const texts = [...form].filter((entry): entry is [string, string] => {
    return typeof entry[1] === 'string' && !entry[0].startsWith('$');
  });
  return Object.fromEntries(texts);
}
