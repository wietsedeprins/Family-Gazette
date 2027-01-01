import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { deleteMessage, saveMessage } from '../../../../../../../lib/content-actions';
import { loadLimits, loadMessage } from '../../../../../../../lib/content-api';
import { Confirm } from '../../../../../../(house)/house-page';
import { ActionButton } from '../../../../../../(street)/action-button';
import street from '../../../../../../(street)/street.module.css';
import { Composer } from '../../../../../composer';
import { LinePage } from '../../../../../line';
import styles from '../../../../../line.module.css';

export const metadata: Metadata = { title: 'Bericht aanpassen | Family Gazette' };

export default async function EditMessagePage(props: {
  params: Promise<{ familyId: string; messageId: string }>;
  searchParams: Promise<{ mislukt?: string | string[] }>;
}) {
  const [{ familyId, messageId }, { mislukt }] = await Promise.all([
    props.params,
    props.searchParams,
  ]);
  const [message, limits] = await Promise.all([
    loadMessage(familyId, messageId),
    loadLimits(familyId),
  ]);
  const { id, updatedAt, status } = message;
  if (!message.canEdit || status === 'archived') notFound();
  const base = `/families/${familyId}/berichten`;
  const draft = status === 'draft';

  return (
    <LinePage
      title={draft ? 'Verder met je klad' : 'Je bericht aanpassen'}
      back={{
        href: draft ? base : `${base}/${id}`,
        label: draft ? 'Terug naar de waslijn' : 'Terug naar het bericht',
      }}
    >
      {mislukt && (
        <div className={styles.after}>
          <p role="alert" className={street.problem}>
            Ophangen lukte nog niet. Je bericht is bewaard als klad, probeer het hier opnieuw.
          </p>
        </div>
      )}
      <Composer
        action={saveMessage.bind(null, familyId, { id, updatedAt, status })}
        familyId={familyId}
        limits={limits}
        message={message}
      />
      {draft && (
        <div className={styles.discard}>
          <Confirm label="Gooi dit klad weg" text="De tekst en de foto’s zijn dan weg.">
            <ActionButton action={deleteMessage.bind(null, familyId, id)} label="Ja, gooi weg" />
          </Confirm>
        </div>
      )}
    </LinePage>
  );
}
