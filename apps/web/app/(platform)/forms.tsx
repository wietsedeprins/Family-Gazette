'use client';

import { addressLine, type PrintOptions, type ProductionOrder } from '@fgos/contracts';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useActionState, useOptimistic, useState, useTransition } from 'react';
import { orderPrint, reportProgress, setPrintNews } from '../../lib/print-actions';
import styles from './platform.module.css';

const Problem = ({ text }: { text: string | undefined }) =>
  text && (
    <p role="alert" className={styles.problem}>
      {text}
    </p>
  );

/** In one order. The plan of the family can have fewer left. */
const MOST = 20;

/** The yellow stub of the ticket: for whom, and how many. */
export function TicketForm(props: {
  familyId: string;
  editionId: string;
  /** Of the first time that this form was shown, and it stays so until there is an order. */
  formKey: string;
  /** Who it was made for, when nothing stands in the way. */
  chosen: string;
  recipients: PrintOptions['recipients'];
  /** How many copies the plan still has this month. */
  left: number;
}) {
  const { familyId, editionId, recipients, left } = props;
  const most = Math.min(MOST, left);
  const [key] = useState(props.formKey);
  const [copies, setCopies] = useState(1);
  const [{ values, problem }, send, pending] = useActionState(
    orderPrint.bind(null, { familyId, id: editionId, key }),
    { errors: {}, values: {} },
  );
  const chosen = values.recipientId ?? props.chosen;
  const step = (by: 1 | -1) => setCopies((now) => Math.min(most, Math.max(1, now + by)));
  return (
    <form action={send} className={styles.form}>
      <fieldset>
        <legend>Voor wie is de afdruk?</legend>
        {recipients.map(({ id, displayName, address, openOrderId }) => {
          const ready = address !== null && openOrderId === null;
          return (
            <div key={id} className={styles.who}>
              <label>
                <input
                  type="radio"
                  name="recipientId"
                  value={id}
                  required
                  disabled={!ready}
                  defaultChecked={ready && id === chosen}
                />
                <span>
                  <strong>{displayName}</strong>
                  {address && <span>{addressLine(address)}</span>}
                </span>
              </label>
              {openOrderId && (
                <Link
                  href={`/families/${familyId}/kiosk/${editionId}?bestelling=${openOrderId}`}
                  aria-label={`Al besteld voor ${displayName}, volg de bestelling`}
                >
                  Al besteld, volg ze
                </Link>
              )}
              {!address && (
                <Link href={`/families/${familyId}/adressen/${id}`}>Vul eerst het adres aan</Link>
              )}
            </div>
          );
        })}
      </fieldset>
      <div className={styles.amount}>
        <label htmlFor="exemplaren">Hoeveel exemplaren?</label>
        <div>
          <button type="button" aria-label="Eén minder" onClick={() => step(-1)}>
            −
          </button>
          <input
            id="exemplaren"
            name="copies"
            inputMode="numeric"
            pattern="[0-9]{1,2}"
            maxLength={2}
            required
            value={copies || ''}
            onChange={({ target }) =>
              setCopies(Math.min(most, Number(target.value.replace(/\D/g, ''))))
            }
            onBlur={() => setCopies((now) => Math.max(1, now))}
          />
          <button type="button" aria-label="Eén meer" onClick={() => step(1)}>
            +
          </button>
        </div>
      </div>
      <p className={styles.small}>
        {left === 1
          ? 'In jullie abonnement zit deze maand nog één exemplaar.'
          : `In jullie abonnement zitten deze maand nog ${left} exemplaren.`}
      </p>
      <label className={styles.check}>
        <input type="checkbox" name="notify" defaultChecked />
        Mail me als ze vertrekt en aankomt
      </label>
      <Problem text={problem} />
      <button type="submit" disabled={pending} className={styles.solid}>
        {pending ? 'Onderweg…' : 'Bestel de afdruk'}
      </button>
      <p className={styles.small}>
        Dit adres ligt vast voor deze bestelling, ook als het later verandert.
      </p>
    </form>
  );
}

/** Saves at once. */
export function NewsSwitch({ id, on }: { id: string; on: boolean }) {
  const [{ problem }, send] = useActionState(setPrintNews.bind(null, id), {
    errors: {},
    values: {},
  });
  const [shown, show] = useOptimistic(on);
  const [, start] = useTransition();
  return (
    <div>
      <label className={styles.check}>
        <input
          type="checkbox"
          checked={shown}
          onChange={({ target: { checked } }) =>
            start(() => {
              const form = new FormData();
              if (checked) form.set('notify', 'on');
              show(checked);
              send(form);
            })
          }
        />
        Laat me weten wanneer er iets verandert
      </label>
      <Problem text={problem} />
    </div>
  );
}

/** Goes to the orders of one printer as soon as it is picked. */
export function PrinterPicker(props: {
  value: string;
  options: readonly { value: string; label: string; href: string }[];
}) {
  const router = useRouter();
  return (
    <div className={styles.picker}>
      <label htmlFor="drukker">Drukker</label>
      <select
        id="drukker"
        value={props.value}
        onChange={({ target }) => {
          const option = props.options.find(({ value }) => value === target.value);
          if (option) router.push(option.href, { scroll: false });
        }}
      >
        {props.options.map(({ value, label }) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </select>
    </div>
  );
}

/** A parcel that leaves, with the code to follow it when there is one. */
export function ShippedForm({ id, number }: Pick<ProductionOrder, 'id' | 'number'>) {
  const [{ values, problem }, send, pending] = useActionState(
    reportProgress.bind(null, { id, status: 'shipped' }),
    { errors: {}, values: {} },
  );
  const field = (name: string, label: string, max: number, type = 'text') => (
    <label>
      {label}
      <input
        name={name}
        type={type}
        maxLength={max}
        defaultValue={values[name]}
        autoComplete="off"
      />
    </label>
  );
  return (
    <details className={styles.sent}>
      <summary aria-label={`Bestelling ${number} is verstuurd`}>Is verstuurd</summary>
      <form action={send}>
        {field('carrier', 'Vervoerder, als je wil', 60)}
        {field('trackingCode', 'Code om te volgen', 100)}
        {field('trackingUrl', 'Link om te volgen', 500, 'url')}
        <Problem text={problem} />
        <button type="submit" disabled={pending} className={styles.step}>
          {pending ? 'Onderweg…' : 'Meld het vertrek'}
        </button>
      </form>
    </details>
  );
}
