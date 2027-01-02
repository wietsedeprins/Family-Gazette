import type { Metadata } from 'next';
import Link from 'next/link';
import { CodeForm } from '../forms';
import { Lawn } from '../garden';
import styles from '../garden.module.css';
import { Packet } from '../packet';

export const metadata: Metadata = { title: 'Pak je cadeau uit | Family Gazette' };

export default function OpenGift() {
  return (
    <Lawn
      title="Je kreeg een zakje nieuws"
      text="Vul de code in die op de bon of in de e-mail staat. Ze werkt één keer."
    >
      <div className={styles.giving}>
        <div className={styles.tilted}>
          <Packet text="wat zou erin zitten?" />
        </div>
        <div>
          <CodeForm />
          <p className={styles.after}>
            <Link href="/cadeau/geven">Liever zelf een zakje geven?</Link>
          </p>
        </div>
      </div>
    </Lawn>
  );
}
