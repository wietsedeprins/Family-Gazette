import {
  formatMoney,
  intervalTexts,
  planPerks,
  type PlanList,
  type PlanView,
  priceOfPlan,
  yearLabel,
} from '@fgos/contracts';
import { plantOf, type Plant } from '@fgos/design';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { StreetHeader } from '../(street)/street-page';
import styles from './garden.module.css';

type Back = { href: string; label: string };

export const PlantDrawing = ({ name }: { name: Plant }) => (
  <img
    className={styles.plant}
    src={`/drawings/plant-${name}.svg`}
    width={180}
    height={396}
    alt=""
  />
);

export function Sky(props: { back?: Back; title: string; text?: string; children?: ReactNode }) {
  return (
    <div className={styles.sky}>
      <StreetHeader {...(props.back && { back: props.back })} />
      <div className={styles.top}>
        <h1>{props.title}</h1>
        {props.text && <p>{props.text}</p>}
        {props.children}
      </div>
    </div>
  );
}

/** One plant between the sky and the soil, with everything about it written below. */
export function Bed(props: {
  back: Back;
  title: string;
  text: string;
  plant: Plant;
  notice?: string | false;
  children?: ReactNode;
}) {
  return (
    <div className={styles.page} data-ground="soil">
      <main>
        <Sky back={props.back} title={props.title} text={props.text}>
          {props.notice && (
            <p role="status" className={styles.notice}>
              {props.notice}
            </p>
          )}
        </Sky>
        <div className={styles.bed}>
          <PlantDrawing name={props.plant} />
          <div className={styles.soil}>{props.children}</div>
        </div>
      </main>
    </div>
  );
}

/** The fence, the grass behind it, and a cream card on it. */
export function Lawn(props: { back?: Back; title: string; text?: string; children: ReactNode }) {
  const { back, title, text, children } = props;
  return (
    <div className={styles.page}>
      <main>
        <Sky title={title} {...(back && { back })} {...(text && { text })} />
        <div className={styles.fence} aria-hidden="true" />
        <div className={styles.lawn}>{children}</div>
      </main>
    </div>
  );
}

export const intervalOf = (value: string | string[] | undefined): 'month' | 'year' =>
  value === 'jaar' ? 'year' : 'month';

/** All plans side by side, each as large as what it gives. */
export function Beds(props: {
  back?: Back;
  path: string;
  offer: PlanList;
  interval: 'month' | 'year';
  /** What to do with one plan. */
  children: (plan: PlanView) => ReactNode;
}) {
  const { back, path, offer, interval, children } = props;
  const { plans, currency } = offer;
  const codes = plans.map(({ code }) => code);
  const tabs = [
    { value: 'month', href: path, label: 'Per maand' },
    { value: 'year', href: `${path}?per=jaar`, label: yearLabel(plans) },
  ];
  return (
    <div className={styles.page} data-ground="soil">
      <main>
        <Sky
          {...(back && { back })}
          title="Laat het nieuws groeien"
          text="Klein beginnen mag. Je kunt op elk moment iets groters planten."
        >
          <nav aria-label="Hoe vaak je betaalt" className={styles.tabs}>
            {tabs.map(({ value, href, label }) => (
              <Link
                key={value}
                href={href}
                scroll={false}
                aria-current={value === interval ? 'true' : undefined}
              >
                {label}
              </Link>
            ))}
          </nav>
        </Sky>
        <div className={styles.beds}>
          {plans.map((plan) => (
            <article key={plan.code} aria-labelledby={`plan-${plan.code}`}>
              <PlantDrawing name={plantOf(codes, plan.code)} />
              <h2 id={`plan-${plan.code}`}>{plan.name}</h2>
              <p>{plan.description}</p>
              <p className={styles.price}>
                <span>{formatMoney(priceOfPlan(plan, interval), currency)}</span>{' '}
                {intervalTexts[interval]}
              </p>
              <ul>
                {planPerks(plan.entitlements).map((perk) => (
                  <li key={perk}>{perk}</li>
                ))}
              </ul>
              {children(plan)}
            </article>
          ))}
        </div>
        <div className={styles.small}>
          <p>
            De btw is inbegrepen. Een abonnement loopt door tot je het stopzet, en dat kan altijd.
            Je betaalt bij onze betaalpartner: wij zien je kaartnummer nooit.
          </p>
          <img src="/drawings/worm.svg" width={90} height={30} alt="" />
        </div>
      </main>
    </div>
  );
}
