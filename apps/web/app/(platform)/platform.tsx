import { addressLine, isTravelling, type PrintOrder, printStops } from '@fgos/contracts';
import { houseIndex } from '@fgos/design';
import { cancelPrint } from '../../lib/print-actions';
import { Waiting } from '../(signs)/waiting';
import { ActionButton } from '../(street)/action-button';
import { NewsSwitch } from './forms';
import styles from './platform.module.css';

/** The train on its way to the house of whoever gets the gazette. */
export function Journey({ order }: { order: PrintOrder }) {
  const stops = printStops(order);
  const { status, recipient, address, tracking, notify, canCancel } = order;
  const here = stops.findLastIndex(({ state }) => state !== 'ahead');
  return (
    <section aria-label={`Waar bestelling ${order.number} is`}>
      {isTravelling(order) && <Waiting />}
      {stops.length > 0 && (
        <>
          <div className={styles.scene} aria-hidden="true">
            <div className={styles.line} data-at={here}>
              <img
                className={styles.house}
                src={`/drawings/house-${houseIndex(recipient.id)}.svg`}
                width={170}
                height={262}
                alt=""
              />
              {stops.map(({ label, state }) => (
                <img
                  key={label}
                  className={styles.pole}
                  src={`/drawings/pole-${state}.svg`}
                  width={62}
                  height={167}
                  alt=""
                />
              ))}
              <img
                className={styles.train}
                src="/drawings/train.svg"
                width={542}
                height={99}
                alt=""
              />
            </div>
          </div>
          <div className={styles.ground}>
            <ol className={styles.stops}>
              {stops.map(({ label, when, state }) => (
                <li
                  key={label}
                  data-state={state}
                  aria-current={state === 'here' ? 'step' : undefined}
                >
                  <strong>{label}</strong>
                  <span>{when}</span>
                </li>
              ))}
            </ol>
          </div>
        </>
      )}
      <div className={styles.ground}>
        <div className={styles.facts}>
          {status === 'failed' && (
            <p role="status">
              De drukkerij kijkt wat er misliep. Aan de krant zelf is niets veranderd.
            </p>
          )}
          {status === 'cancelled' && (
            <p role="status">Deze bestelling is geannuleerd. Er wordt niets gedrukt.</p>
          )}
          {address && (
            <p>
              <strong>{address.name}</strong>
              <br />
              {addressLine(address)}
            </p>
          )}
          {tracking && (
            <p>
              <strong>{tracking.carrier ?? 'Het pakje'}</strong>
              <br />
              {tracking.url ? (
                <a href={tracking.url} target="_blank" rel="noreferrer">
                  Volg het pakje{tracking.code && ` met code ${tracking.code}`}
                </a>
              ) : (
                `Code ${tracking.code ?? 'onbekend'}`
              )}
            </p>
          )}
          {notify !== null && isTravelling(order) && <NewsSwitch id={order.id} on={notify} />}
          {canCancel && (
            <details className={styles.ask}>
              <summary>Bestelling annuleren</summary>
              <p>Dan wordt er niets gedrukt. Je kunt later opnieuw bestellen.</p>
              <ActionButton action={cancelPrint.bind(null, order.id)} label="Ja, annuleer" />
            </details>
          )}
        </div>
      </div>
    </section>
  );
}
