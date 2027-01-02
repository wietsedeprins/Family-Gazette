import styles from './garden.module.css';

/** A packet of seeds with the words of one present on it. */
export const Packet = ({ text }: { text: string }) => (
  <div className={styles.packet}>
    <img src="/drawings/packet.svg" width={260} height={350} alt="" />
    <p>
      <span>Familienieuws</span>
      <strong>{text}</strong>
    </p>
  </div>
);
