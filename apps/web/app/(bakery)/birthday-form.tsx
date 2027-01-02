import { birthdayYearHint, monthOptions } from '@fgos/contracts';
import { PostForm } from '../(post)/post-form';
import type { FormAction } from '../../lib/form-state';

export const BirthdayForm = (props: {
  action: FormAction;
  submit: string;
  initial?: Record<string, string>;
}) => (
  <PostForm
    {...props}
    fields={[
      { name: 'name', label: 'Wie is er jarig?' },
      { name: 'day', label: 'Dag', narrow: true },
      { name: 'month', label: 'Maand', narrow: true, options: monthOptions },
      { name: 'year', label: birthdayYearHint, optional: true },
    ]}
  />
);
