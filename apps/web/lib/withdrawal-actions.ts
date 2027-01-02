'use server';

import {
  checkWithdrawalForm,
  type Withdrawal,
  withdrawalProblems,
  withdrawalSchema,
} from '@fgos/contracts';
import { headers } from 'next/headers';
import { callApi } from './api';
import { type FormState, readForm, refused } from './form-state';

export interface WithdrawalState extends FormState {
  done?: Withdrawal;
}

/** The answer stays out of the address, because it holds a name of a purchase and an address. */
export async function withdraw(
  _previous: WithdrawalState,
  form: FormData,
): Promise<WithdrawalState> {
  const { name, email, purchase } = readForm(form);
  const values = { name: name ?? '', email: email ?? '', purchase: purchase ?? '' };
  const check = checkWithdrawalForm(values);
  if (!check.ok) return { errors: check.errors, values };
  const result = await callApi('/withdrawals', {
    method: 'POST',
    body: check.data,
    forwardedFor: (await headers()).get('x-forwarded-for'),
    schema: withdrawalSchema,
  });
  if (result.ok) return { errors: {}, values: {}, done: result.data };
  return refused(result, values, withdrawalProblems) ?? { errors: {}, values };
}
