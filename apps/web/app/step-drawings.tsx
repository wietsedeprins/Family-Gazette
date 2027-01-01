// Decorative drawings for the four steps; the text next to them carries the meaning.

export function Phone() {
  return (
    <svg viewBox="0 0 120 90" aria-hidden="true">
      <rect x="34" y="4" width="50" height="84" rx="9" fill="#FFF4DF" />
      <rect x="40" y="14" width="38" height="44" fill="#F7B38D" />
      <circle cx="66" cy="27" r="7" fill="#FFD36B" />
      <path d="M40 58l14-18 10 12 6-6 8 12z" fill="#2F7D6B" />
      <rect x="44" y="66" width="30" height="10" rx="5" fill="#E5322D" />
    </svg>
  );
}

export function Page() {
  return (
    <svg viewBox="0 0 120 90" aria-hidden="true">
      <path d="M6 12h52v72H6z" fill="#FFF" />
      <path d="M58 12h52v72H58z" fill="#FFF4DF" />
      <rect x="13" y="20" width="38" height="28" fill="#F08FA0" />
      <path
        d="M13 56h38M13 65h38M13 74h24M66 42h36M66 51h36M66 60h36M66 69h20"
        stroke="#17355F"
        strokeWidth="4"
      />
      <path d="M66 26h30" stroke="#E5322D" strokeWidth="9" />
    </svg>
  );
}

export function Proof() {
  return (
    <svg viewBox="0 0 120 90" aria-hidden="true">
      <path d="M14 6h64v78H14z" fill="#FFF" />
      <path d="M24 20h44M24 32h44M24 44h28" stroke="#17355F" strokeWidth="4" />
      <circle cx="80" cy="60" r="25" fill="#2F7D6B" />
      <path d="M68 60l9 9 16-18" fill="none" stroke="#FFF" strokeWidth="7" />
    </svg>
  );
}

export function Mailbox() {
  return (
    <svg viewBox="0 0 120 90" aria-hidden="true">
      <path d="M20 86V42a32 32 0 0 1 32-32h46v76z" fill="#A81E22" />
      <path d="M20 86V42a30 30 0 0 1 60 0v44z" fill="#E5322D" />
      <path d="M36 18h28v30H36z" fill="#FFF" />
      <path d="M42 27h16M42 36h16" stroke="#17355F" strokeWidth="4" />
      <rect x="30" y="46" width="40" height="8" fill="#5E0F16" />
    </svg>
  );
}
