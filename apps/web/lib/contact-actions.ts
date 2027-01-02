'use server';

import { checkContactForm, contactProblems } from '@fgos/contracts';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { callApi } from './api';
import { type FormState, readForm, refused } from './form-state';

export async function askQuestion(_previous: FormState, form: FormData): Promise<FormState> {
  const values = readForm(form);
  const check = checkContactForm(values);
  if (!check.ok) return { errors: check.errors, values };
  const result = await callApi('/contact', {
    method: 'POST',
    body: check.data,
    forwardedFor: (await headers()).get('x-forwarded-for'),
    schema: z.undefined(),
  });
  return refused(result, values, contactProblems) ?? redirect('/contact?verstuurd=ja');
}
