'use client';

import { formatMoney, monthsText, type PlanView } from '@fgos/contracts';
import { type ReactNode, useActionState, useEffect, useRef, useState } from 'react';
import {
  choosePlan,
  finishMockPayment,
  giveGift,
  openGift,
  redeemGift,
} from '../../lib/billing-actions';
import type { FormState } from '../../lib/form-state';
import styles from './garden.module.css';
import { Packet } from './packet';

const empty: FormState = { errors: {}, values: {} };

const Problem = ({ text, id }: { text: string | undefined; id?: string }) =>
  text && (
    <p role="alert" id={id} className={styles.problem}>
      {text}
    </p>
  );

/**
 * Pressing twice gives one payment, because both times have the same key. After an answer the next
 * time is a new wish. Without an answer nobody knows, and then the key has to stay.
 */
function usePayment(pay: (key: string, form: FormData) => Promise<FormState>, formKey: string) {
  const answers = useRef(0);
  return useActionState(async (_previous: FormState, form: FormData) => {
    const state = await pay(`${formKey}-${answers.current}`, form);
    if (state.answered) answers.current += 1;
    return state;
  }, empty);
}

export function PlanButton(props: {
  choice: { familyId: string; planCode: string; interval: 'month' | 'year' };
  formKey: string;
  label: string;
  strong?: boolean;
}) {
  const { choice, formKey, label, strong = false } = props;
  const [{ problem }, send, pending] = usePayment((key) => choosePlan(choice, key), formKey);
  return (
    <form action={send} className={styles.single}>
      <button type="submit" disabled={pending} className={styles.button} data-strong={strong}>
        {pending ? 'Onderweg…' : label}
      </button>
      <Problem text={problem} />
    </form>
  );
}

/** The packet that somebody fills in, and the form beside it. */
export function GiftForm(props: {
  plans: PlanView[];
  currency: string;
  formKey: string;
  senderName: string;
}) {
  const { plans, currency, formKey } = props;
  const [{ errors, problem, values }, send, pending] = usePayment(giveGift, formKey);
  const [planCode, setPlanCode] = useState(plans[0]?.code ?? '');
  const plan = plans.find(({ code }) => code === planCode);
  const prices = plan?.giftPrices ?? [];
  const [wanted, setMonths] = useState(prices[1]?.months ?? prices[0]?.months);
  const price = prices.find(({ months }) => months === wanted) ?? prices[0];
  const [delivery, setDelivery] = useState<'print' | 'email'>('print');

  const invalid = (name: string) => ({
    'aria-invalid': errors[name] ? true : undefined,
    'aria-describedby': errors[name] ? `${name}-fout` : undefined,
  });
  const field = (name: string, label: string, value: string, type = 'text') => (
    <div className={styles.field}>
      <label htmlFor={name}>{label}</label>
      <input
        id={name}
        name={name}
        type={type}
        maxLength={type === 'email' ? 254 : 80}
        autoComplete="off"
        defaultValue={values[name] ?? value}
        {...invalid(name)}
      />
      <Problem text={errors[name]} id={`${name}-fout`} />
    </div>
  );
  return (
    <div className={styles.giving}>
      <div className={styles.tilted}>
        <Packet text={price ? `${monthsText(price.months)} bloei` : ''} />
      </div>
      <form action={send} className={styles.card} noValidate>
        {field('recipientName', 'Voor wie is het?', '')}
        {plans.length > 1 ? (
          <fieldset>
            <legend>Wat geef je?</legend>
            {plans.map(({ code, name, description }) => (
              <label key={code} className={styles.choice}>
                <input
                  type="radio"
                  name="planCode"
                  value={code}
                  checked={code === planCode}
                  onChange={() => setPlanCode(code)}
                />
                <span>
                  <strong>{name}</strong> {description}
                </span>
              </label>
            ))}
          </fieldset>
        ) : (
          <input type="hidden" name="planCode" value={planCode} />
        )}
        <fieldset>
          <legend>Hoelang geef je?</legend>
          <div className={styles.terms}>
            {prices.map(({ months, amountMinor }) => (
              <label key={months}>
                <span>
                  <input
                    type="radio"
                    name="months"
                    value={months}
                    checked={months === price?.months}
                    onChange={() => setMonths(months)}
                  />
                  {months} {months === 1 ? 'maand' : 'maanden'}
                </span>
                {formatMoney(amountMinor, currency)}
              </label>
            ))}
          </div>
        </fieldset>
        <div className={styles.field}>
          <label htmlFor="message">Jouw woorden erbij, als je wil</label>
          <textarea
            id="message"
            name="message"
            rows={3}
            maxLength={400}
            defaultValue={values.message}
            {...invalid('message')}
          />
          <Problem text={errors.message} id="message-fout" />
        </div>
        {field('senderName', 'Van wie komt het?', props.senderName)}
        <fieldset>
          <legend>Hoe geef je het?</legend>
          {(
            [
              ['print', 'Ik print de bon en geef hem zelf af'],
              ['email', 'Mail hem rechtstreeks'],
            ] as const
          ).map(([value, label]) => (
            <label key={value} className={styles.choice}>
              <input
                type="radio"
                name="delivery"
                value={value}
                checked={delivery === value}
                onChange={() => setDelivery(value)}
              />
              <span>{label}</span>
            </label>
          ))}
        </fieldset>
        {delivery === 'email' && field('recipientEmail', 'Naar welk e-mailadres?', '', 'email')}
        <Problem text={problem} />
        <button type="submit" disabled={pending || !price} className={styles.button} data-pay>
          {pending
            ? 'Onderweg…'
            : `Betaal ${price ? formatMoney(price.amountMinor, currency) : ''}`}
        </button>
      </form>
    </div>
  );
}

/** The link in the mail has the code behind the `#`, which a browser keeps to itself. */
export function CodeForm() {
  const [{ problem, values }, send, pending] = useActionState(openGift, empty);
  const form = useRef<HTMLFormElement>(null);
  const code = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const given = decodeURIComponent(window.location.hash.slice(1));
    if (!given || !code.current) return;
    code.current.value = given;
    window.history.replaceState(null, '', window.location.pathname);
    form.current?.requestSubmit();
  }, []);
  return (
    <form ref={form} action={send} className={styles.card}>
      <div className={styles.field}>
        <label htmlFor="code">De code op het zakje</label>
        <input
          ref={code}
          id="code"
          name="code"
          required
          maxLength={40}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          placeholder="7KQ4-M2XP-R9DT-H3WC"
          defaultValue={values.code}
          className={styles.code}
        />
      </div>
      <Problem text={problem} />
      <button type="submit" disabled={pending} className={styles.button} data-pay>
        {pending ? 'Onderweg…' : 'Kijk wat erin zit'}
      </button>
    </form>
  );
}

export function UnpackForm({ families }: { families: readonly { id: string; name: string }[] }) {
  const [{ problem, values }, send, pending] = useActionState(redeemGift, empty);
  return (
    <form action={send} className={styles.fields}>
      <div className={styles.field}>
        <label htmlFor="familyId">Voor welke straat?</label>
        <select key={values.familyId} id="familyId" name="familyId" defaultValue={values.familyId}>
          {families.map(({ id, name }) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </select>
      </div>
      <Problem text={problem} />
      <button type="submit" disabled={pending} className={styles.button} data-pay>
        {pending ? 'Onderweg…' : 'Pak het cadeau uit'}
      </button>
    </form>
  );
}

const outcomes = [
  ['paid', 'Betaal'],
  ['failed', 'Laat de betaling mislukken'],
  ['cancelled', 'Annuleer'],
] as const;

export function MockPaymentForm({ id, recurring }: { id: string; recurring: boolean }) {
  const [{ problem }, send, pending] = useActionState(finishMockPayment.bind(null, id), empty);
  const button = (outcome: string, label: string) => (
    <button
      key={outcome}
      type="submit"
      name="outcome"
      value={outcome}
      disabled={pending}
      className={styles.button}
      data-pay={outcome === 'paid' || undefined}
    >
      {label}
    </button>
  );
  return (
    <form action={send} className={styles.fields}>
      <Problem text={problem} />
      {outcomes.map(([outcome, label]) => button(outcome, label))}
      {recurring && button('paid_once', 'Betaal nu, maar laat de volgende mislukken')}
    </form>
  );
}

export function PrintButton({ children }: { children: ReactNode }) {
  return (
    <button type="button" className={styles.button} data-strong onClick={() => window.print()}>
      {children}
    </button>
  );
}
