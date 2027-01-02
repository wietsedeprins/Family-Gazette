import {
  copiesText,
  editionName,
  printerNames,
  printFailureTexts,
  printProviderSchema,
  productionGroupNames,
  productionGroupOf,
  productionGroups,
  productionGroupSchema,
  type ProductionOrder,
  progressLabels,
} from '@fgos/contracts';
import type { Metadata } from 'next';
import Link from 'next/link';
import { movePrint, reportProgress, retryPrint } from '../../../lib/print-actions';
import { loadProduction } from '../../../lib/print-api';
import { Waiting } from '../../(signs)/waiting';
import { ActionButton } from '../../(street)/action-button';
import { StreetHeader } from '../../(street)/street-page';
import { PrinterPicker, ShippedForm } from '../forms';
import styles from '../platform.module.css';

export const metadata: Metadata = { title: 'Vertrekbord | Family Gazette' };

const printers = printProviderSchema.options;
const one = (value: string | string[] | undefined) =>
  typeof value === 'string' && value !== '' ? value : undefined;

/** What the people of the printing house have to do. Others see that nothing is there. */
export default async function DepartureBoard(props: {
  searchParams: Promise<Partial<Record<'stand' | 'drukker' | 'na', string | string[]>>>;
}) {
  const query = await props.searchParams;
  const group = productionGroupSchema.safeParse(query.stand).data;
  const provider = printProviderSchema.safeParse(query.drukker).data;
  const cursor = one(query.na);
  const { items, nextCursor, counts } = await loadProduction({ group, provider, cursor });
  const link = (change: Partial<Record<'stand' | 'drukker' | 'na', string | undefined>>) => {
    const entries = Object.entries({ stand: group, drukker: provider, ...change });
    const found = entries.filter((entry): entry is [string, string] => entry[1] !== undefined);
    return `/drukkerij?${new URLSearchParams(found)}`;
  };
  const all = productionGroups.reduce((total, name) => total + counts[name], 0);
  const filters = [
    { label: 'Alles', count: all, value: undefined },
    ...productionGroups.map((value) => ({
      label: productionGroupNames[value],
      count: counts[value],
      value,
    })),
  ];

  return (
    <div className={styles.page}>
      <StreetHeader back={{ href: '/families', label: 'Naar je brievenbussen' }} />
      {items.some(({ status }) => status === 'queued') && <Waiting />}
      <main>
        <div className={styles.top}>
          <h1 data-wide>Vertrekbord van de drukkerij</h1>
          <div className={styles.filters}>
            <nav aria-label="Stand">
              {filters.map(({ label, count, value }) => (
                <Link
                  key={label}
                  href={link({ stand: value })}
                  scroll={false}
                  aria-current={value === group ? 'true' : undefined}
                >
                  {label} {count}
                </Link>
              ))}
            </nav>
            <PrinterPicker
              value={provider ?? ''}
              options={[
                { value: '', label: 'Alle drukkers', href: link({ drukker: undefined }) },
                ...printers.map((value) => ({
                  value,
                  label: printerNames[value],
                  href: link({ drukker: value }),
                })),
              ]}
            />
          </div>
        </div>
        <div className={styles.board}>
          {items.length === 0 ? (
            <p>Hier staat nu niets op het bord.</p>
          ) : (
            <table>
              <thead>
                <tr>
                  {['Bestelling', 'Wat', 'Naar', 'Drukker', 'Stand', 'Volgende stap'].map(
                    (name) => (
                      <th key={name} scope="col">
                        {name}
                      </th>
                    ),
                  )}
                </tr>
              </thead>
              <tbody>
                {items.map((order) => (
                  <Departure key={order.id} order={order} />
                ))}
              </tbody>
            </table>
          )}
          {(cursor || nextCursor) && (
            <p className={styles.more}>
              {cursor && <Link href={link({})}>Naar de nieuwste</Link>}
              {nextCursor && <Link href={link({ na: nextCursor })}>Oudere bestellingen</Link>}
            </p>
          )}
        </div>
        <div className={styles.siding} aria-hidden="true">
          <img src="/drawings/train-long.svg" width={718} height={99} alt="" />
        </div>
      </main>
    </div>
  );
}

function Departure({ order }: { order: ProductionOrder }) {
  const { id, number, city, countryCode, pageCount, copies, provider, status, failure } = order;
  const group = productionGroupOf(status);
  const [next] = order.nextSteps;
  return (
    <tr>
      <th scope="row">{number}</th>
      <td data-name="Wat">
        <b>{editionName(order)}</b>
        <small>
          {pageCount} bladzijden, {copiesText(copies)}
        </small>
      </td>
      <td data-name="Naar">
        <b data-lit>
          {city}
          {countryCode !== 'BE' && ` (${countryCode})`}
        </b>
      </td>
      <td data-name="Drukker">{printerNames[provider]}</td>
      <td data-name="Stand">
        <span className={styles.state} data-group={group}>
          {group ? productionGroupNames[group] : 'Geannuleerd'}
        </span>
        {failure && <small>{printFailureTexts[failure]}</small>}
        {order.tracking?.code && (
          <small>
            {order.tracking.carrier} {order.tracking.code}
          </small>
        )}
      </td>
      <td data-name="Volgende stap">
        <div className={styles.steps}>
          {next === 'shipped' ? (
            <ShippedForm id={id} number={number} />
          ) : (
            next && (
              <ActionButton
                action={reportProgress.bind(null, { id, status: next })}
                label={progressLabels[next]}
                description={`${progressLabels[next]}, bestelling ${number}`}
                solid
              />
            )
          )}
          {order.canRetry && (
            <div data-urgent>
              <ActionButton
                action={retryPrint.bind(null, id)}
                label="Probeer opnieuw"
                description={`Probeer opnieuw, bestelling ${number}`}
                solid
              />
            </div>
          )}
          {order.hasPackage && (
            <a
              href={`/drukkerij/${id}/pakket`}
              aria-label={`Drukpakket van bestelling ${number}`}
              rel="noreferrer"
            >
              Drukpakket
            </a>
          )}
          {order.canMoveTo.length > 0 && (
            <details>
              <summary aria-label={`Andere drukker voor bestelling ${number}`}>
                Andere drukker
              </summary>
              {order.canMoveTo.map((other) => (
                <ActionButton
                  key={other}
                  action={movePrint.bind(null, { id, provider: other })}
                  label={`Geef aan: ${printerNames[other]}`}
                />
              ))}
            </details>
          )}
        </div>
      </td>
    </tr>
  );
}
