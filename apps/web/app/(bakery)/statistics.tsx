import {
  countLabel,
  dayMonth,
  describeAnswers,
  describeJourney,
  describePages,
  describeSources,
  describeTotals,
  type Statistics,
  weekBars,
} from '@fgos/contracts';
import { Loaves, Rolls } from './bakery';
import styles from './bakery.module.css';

/** Everything that was counted, for the screen and for the sheet of a month. */
export function Visitors({ statistics }: { statistics: Statistics }) {
  const { totals, previous, from, to } = statistics;
  const bars = weekBars(statistics);
  return (
    <section aria-labelledby="bezoek" className={styles.visitors}>
      <h2 id="bezoek">Bezoekers per week</h2>
      <p>
        {countLabel(totals.visitors)} van {dayMonth(from)} tot {dayMonth(to)}, en{' '}
        {countLabel(previous.visitors)} in de periode ervoor.
      </p>
      <Loaves bars={bars} label="Bezoekers per week" />
      <p className={styles.axis}>
        <span>{dayMonth(statistics.weeks[0]?.from ?? from)}</span>
        <span>{dayMonth(to)}</span>
      </p>
    </section>
  );
}

export function Journey({ statistics }: { statistics: Statistics }) {
  return (
    <section aria-labelledby="weg" className={styles.journey}>
      <h2 id="weg">Van eerste bezoek tot eerste krant</h2>
      {describeJourney(statistics).map(({ title, steps }) => (
        <div key={title}>
          <h3>{title}</h3>
          <Rolls bars={steps} tone="red" />
        </div>
      ))}
    </section>
  );
}

export function Sources({ statistics }: { statistics: Statistics }) {
  return (
    <section aria-labelledby="bron" className={styles.sources}>
      <h2 id="bron">Hoe ze ons vonden</h2>
      <Rolls bars={describeSources(statistics)} tone="green" />
      <p>{describeAnswers(statistics)}</p>
    </section>
  );
}

export function Counter({ statistics }: { statistics: Statistics }) {
  return (
    <section aria-labelledby="toonbank" className={styles.counter}>
      <h2 id="toonbank">In de toonbank</h2>
      <dl className={styles.tags}>
        {describeTotals(statistics).map(({ label, value, before, wrong }) => (
          <div key={label} data-wrong={wrong || undefined}>
            <dt>{label}</dt>
            <dd>
              <b>{value}</b>
              <span>eerder {before}</span>
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

export function Doors({ statistics }: { statistics: Statistics }) {
  const pages = describePages(statistics);
  const { serverErrors } = statistics;
  return (
    <section aria-labelledby="deur" className={styles.doors}>
      <h2 id="deur">Zo snel gaat de winkeldeur open</h2>
      <p>
        Bij drie op de vier bezoeken stond de pagina er binnen deze tijd.{' '}
        {serverErrors === 0
          ? 'Onze server gaf geen enkele fout.'
          : `Onze server gaf ${countLabel(serverErrors)} keer een fout.`}
      </p>
      {pages.length > 0 && (
        <table>
          <thead>
            <tr>
              <th scope="col">Pagina</th>
              <th scope="col">Bekeken</th>
              <th scope="col">Tijd</th>
              <th scope="col">Fouten</th>
            </tr>
          </thead>
          <tbody>
            {pages.map(({ name, views, speed, slow, errors, broken }) => (
              <tr key={name}>
                <th scope="row">{name}</th>
                <td>{views}</td>
                <td data-wrong={slow || undefined}>{slow ? `${speed}, traag` : speed}</td>
                <td data-wrong={broken || undefined}>{errors}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
