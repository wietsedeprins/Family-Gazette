import { windowState } from '@fgos/design';
import type { ReactNode } from 'react';
import { StreetHeader } from '../(street)/street-page';
import street from '../(street)/street.module.css';
import styles from './house.module.css';

/** A window of the building. What it says is always written beside it too. */
export function Pane(props: { families?: number; waiting?: boolean; className?: string }) {
  const state = windowState(props.families ?? 0, props.waiting ?? false);
  const className = props.className ? `${styles.pane} ${props.className}` : styles.pane;
  return (
    <img
      className={className}
      src={`/drawings/window-${state}.svg`}
      width={180}
      height={124}
      alt=""
    />
  );
}

/** A page about one window of the building: a resident, or a form. */
export function HousePage(props: {
  title: string;
  text?: string | undefined;
  back: { href: string; label: string };
  window: ReactNode;
  children: ReactNode;
}) {
  return (
    <main className={street.page}>
      <div className={styles.front}>
        <StreetHeader back={props.back} />
        <div className={styles.view}>
          <div className={styles.viewText}>
            <h1>{props.title}</h1>
            {props.text && <p>{props.text}</p>}
          </div>
          {props.window}
        </div>
      </div>
      <div className={street.sheet}>
        <div className={street.column}>{props.children}</div>
      </div>
    </main>
  );
}

/** Asks once more before something stops. Works without JavaScript. */
export function Confirm(props: { label: string; text: string; children: ReactNode }) {
  return (
    <details className={styles.confirm}>
      <summary>{props.label}</summary>
      <p>{props.text}</p>
      {props.children}
    </details>
  );
}

const notices: Record<string, string> = {
  verstuurd: 'De uitnodiging is onderweg.',
  mislukt: 'De uitnodiging staat klaar, maar de e-mail vertrok niet. Stuur ze straks opnieuw.',
  ingetrokken: 'De uitnodiging is ingetrokken. De link in de e-mail werkt niet meer.',
  gestopt: 'De koppeling is gestopt. Deze familie kan hier meteen niets meer doen.',
};

export function Notice({ post }: { post: string | string[] | undefined }) {
  const notice = typeof post === 'string' ? notices[post] : undefined;
  return (
    notice && (
      <p role="status" className={street.notice}>
        {notice}
      </p>
    )
  );
}
