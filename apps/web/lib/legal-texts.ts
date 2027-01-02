/**
 * The words of the legal and the privacy page. A draft: a lawyer has to read them before the first
 * customer. They say what the software does, so change them together with docs/PRIVACY.md and
 * docs/BILLING.md.
 */
export interface LegalText {
  id: string;
  title: string;
  /** Each one a paragraph. */
  text: string[];
}

export const legalTexts: LegalText[] = [
  {
    id: 'wie',
    title: 'Wie we zijn',
    text: [
      'Family Gazette maakt van berichten en foto’s een krant voor je familie, op papier en digitaal. Onze naam, ons adres en ons ondernemingsnummer staan op de contactpagina.',
      'Deze regels gelden voor iedereen die de website of de app gebruikt. Veranderen we iets belangrijks, dan laten we dat vooraf weten.',
    ],
  },
  {
    id: 'bestellen',
    title: 'Bestellen en betalen',
    text: [
      'Je ziet de volledige prijs, met btw, voor je betaalt. Betalen doe je op de pagina van ons betaalbedrijf. Je kaart- of rekeningnummer komt nooit bij ons.',
      'Een abonnement loopt door per maand of per jaar, tot je het stopzet. Stopzetten doe je zelf op de pagina van je abonnement. Het loopt dan nog tot het einde van de periode die je betaalde.',
      'Een cadeau betaal je één keer. Het stopt vanzelf.',
    ],
  },
  {
    id: 'bedenktijd',
    title: 'Veertien dagen bedenktijd',
    text: [
      'Kocht je iets als consument? Dan kun je je binnen 14 dagen bedenken, zonder te zeggen waarom. Dat doe je met de knop hieronder, nadat je bent ingelogd. Lukt inloggen niet? Dan kan het met het formulier op papier of via de contactpagina.',
      'Je krijgt het volledige bedrag terug binnen 14 dagen, op de rekening waarmee je betaalde. Ook als er intussen al een krant gedrukt is. Die mag je houden.',
    ],
  },
  {
    id: 'fotos',
    title: 'Van wie zijn de foto’s en verhalen?',
    text: [
      'Van jullie. Wij mogen ze alleen gebruiken om jullie krant te maken, te tonen en te bezorgen.',
      'Stuur alleen foto’s en teksten in die je mag delen. Staat er iemand op die dat niet wil, haal de foto dan weg.',
    ],
  },
  {
    id: 'samen',
    title: 'Hoe we met elkaar omgaan',
    text: [
      'De krant is er voor goed nieuws. Haat, bedreigingen en beelden die strafbaar zijn, horen er niet in. Zie je iets dat niet kan, meld het dan in het gesprek. De beheerder van je familie kijkt ernaar.',
      'Houd je wachtwoord voor jezelf. Denk je dat iemand anders het kent, kies dan een nieuw.',
    ],
  },
  {
    id: 'mis',
    title: 'Als er iets misloopt',
    text: [
      'Kwam je krant niet aan, of is ze slecht gedrukt? Laat het ons weten via de contactpagina, dan zoeken we samen een oplossing. Je houdt altijd de wettelijke rechten van een consument.',
      'Komen we er samen niet uit, dan kun je terecht bij de Consumentenombudsdienst, Koning Albert II-laan 8, 1000 Brussel, consumentenombudsdienst.be.',
      'Het Belgische recht geldt. Woon je in een ander land van de Europese Unie, dan houd je ook de bescherming van de wet daar.',
    ],
  },
];

export const privacyTexts: LegalText[] = [
  {
    id: 'familie',
    title: 'Alleen je familie leest mee',
    text: [
      'Berichten, foto’s en gesprekken zijn voor jullie familie. Er bestaat geen openbare familiepagina.',
      'Laat je een krant drukken, dan krijgt de drukker de pagina’s en het adres voor op de omslag.',
    ],
  },
  {
    id: 'wij',
    title: 'Wij kijken niet in je berichten',
    text: [
      'Helpen we je familie, dan zien we namen, adressen, bestellingen en betalingen. Nooit berichten, foto’s of gesprekken.',
      'De beheerders van je familie krijgen meteen een mail met wie meekijkt, waarom en hoe lang. Dat is hoogstens vier uur.',
    ],
  },
  {
    id: 'reclame',
    title: 'Geen reclame, geen handel',
    text: [
      'We verkopen niets door en tonen geen reclame. Jullie verhalen trainen geen computers.',
      'Bezoekers tellen we alleen na een ja op het koekje.',
    ],
  },
  {
    id: 'jij',
    title: 'Jij beslist',
    text: [
      'Neem je gegevens mee, verbeter ze of laat je account wissen. Dat kan zelf, op de pagina met jouw gegevens.',
      'Wat al in een goedgekeurde krant staat, blijft daar staan, want die krant hoort bij de hele familie.',
      'Vind je dat we iets verkeerd doen? Schrijf ons. Je kunt ook klagen bij de Gegevensbeschermingsautoriteit, Drukpersstraat 35, 1000 Brussel.',
    ],
  },
];

/** What we have, and why we may have it. */
export const privacyReasons: { what: string; why: string }[] = [
  { what: 'Je naam, e-mailadres en wachtwoord', why: 'Zonder kun je geen account hebben.' },
  { what: 'Berichten, foto’s en verjaardagen', why: 'Daarvan maken we jullie krant.' },
  { what: 'Namen en adressen van ontvangers', why: 'Die staan op de omslag.' },
  { what: 'Betalingen en bewijzen', why: 'De boekhoudwet vraagt dat.' },
  { what: 'Wie wat deed in ons systeem', why: 'Zo vinden we misbruik en fouten.' },
  { what: 'Bezoeken aan de website', why: 'Alleen als je ja zei op het koekje.' },
];

/** The periods that a deployment starts with; see `.env.example`. */
export const keptFor: { what: string; period: string }[] = [
  { what: 'Je account', period: '30 dagen na je vraag om te wissen' },
  { what: 'Verwijderde berichten', period: '30 dagen' },
  { what: 'De kopie van je gegevens', period: '7 dagen' },
  { what: 'Een herroeping, als bewijs', period: '2 jaar' },
  { what: 'Bezoekcijfers, na je ja', period: '400 dagen' },
  { what: 'Wie wat deed in ons systeem', period: '2 jaar' },
  { what: 'Je vraag via de contactpagina', period: 'In onze mailbox, niet op de website' },
  { what: 'Betalingen', period: 'Zolang de wet het vraagt' },
];
