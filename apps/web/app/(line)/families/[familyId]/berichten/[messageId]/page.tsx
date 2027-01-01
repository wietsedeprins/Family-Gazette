import { messageTitle } from '@fgos/contracts';
import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { deleteMessage, hangBack, takeDown } from '../../../../../../lib/content-actions';
import { loadMessage } from '../../../../../../lib/content-api';
import { Confirm } from '../../../../../(house)/house-page';
import { ActionButton } from '../../../../../(street)/action-button';
import street from '../../../../../(street)/street.module.css';
import { LinePage, Photo, Signature } from '../../../../line';
import styles from '../../../../line.module.css';

export const metadata: Metadata = { title: 'Aan de waslijn | Family Gazette' };

export default async function MessagePage(props: {
  params: Promise<{ familyId: string; messageId: string }>;
}) {
  const { familyId, messageId } = await props.params;
  const message = await loadMessage(familyId, messageId);
  const { id, authorName, media, body, status, canEdit, canArchive, canDelete } = message;
  const base = `/families/${familyId}/berichten`;
  if (status === 'draft') redirect(`${base}/${id}/aanpassen`);
  const archived = status === 'archived';

  return (
    <LinePage
      title={`Van ${authorName}`}
      back={{
        href: archived ? `${base}/archief` : base,
        label: archived ? 'Terug naar wat van de lijn is' : 'Terug naar de waslijn',
      }}
    >
      <div className={styles.line} data-solo>
        <div className={styles.close}>
          <article className={styles.cloth} aria-label={messageTitle(message)}>
            <img className={styles.peg} src="/drawings/peg.svg" width={13} height={36} alt="" />
            <img className={styles.peg} src="/drawings/peg.svg" width={13} height={36} alt="" />
            {media.length > 0 && (
              <div className={styles.album}>
                {media.map((photo, index) => (
                  <Photo
                    key={photo.id}
                    media={photo}
                    sizes="(min-width: 900px) 804px, 92vw"
                    alt={`Foto ${index + 1} van ${media.length}`}
                  />
                ))}
              </div>
            )}
            {body && <p className={styles.story}>{body}</p>}
            <Signature message={message} />
          </article>
        </div>
      </div>
      <div className={styles.after}>
        {archived && <p>Dit bericht is van de lijn gehaald. Het is bewaard.</p>}
        {canEdit && !archived && (
          <Link href={`${base}/${id}/aanpassen`} className={street.button}>
            Aanpassen
          </Link>
        )}
        {canArchive && (
          <ActionButton
            action={(archived ? hangBack : takeDown).bind(null, familyId, id)}
            label={archived ? 'Hang het terug' : 'Haal van de lijn'}
          />
        )}
        {canDelete && (
          <Confirm
            label="Verwijderen"
            text="Het bericht en de foto’s verdwijnen voor iedereen. Dit kun je niet terugdraaien."
          >
            <ActionButton
              action={deleteMessage.bind(null, familyId, id)}
              label="Ja, verwijder dit bericht"
            />
          </Confirm>
        )}
      </div>
    </LinePage>
  );
}
