import {
  checkForm,
  createDataRequestSchema,
  dataRequestSchema,
  deletionErrors,
  deletionProblems,
  describeBlocker,
  describeDeletion,
  describeExport,
  describeProblem,
  describeVisit,
  exportProblems,
  nobodyLooked,
  scheduledText,
} from '@fgos/contracts';
import { colors, keyAspectRatio, keyColors, keySvg } from '@fgos/design';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Linking, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SvgXml } from 'react-native-svg';
import { Action } from '../../components/action';
import { Back } from '../../components/platform';
import { PostForm } from '../../components/post-form';
import { type FamilyVisit, type OwnData, readOwnData } from '../../lib/own-data';
import { useSession } from '../../lib/session';
import { useLoaded } from '../../lib/use-loaded';
import { website } from '../../lib/website';

const KEY = 300;
const key = keySvg('clover');

/** The key of this person on its hook, with a tag that says who borrowed it. */
export default function OwnDataScreen() {
  const insets = useSafeAreaInsets();
  const { data: found, problem, load } = useLoaded(readOwnData);
  const looking = found?.visits.some(({ active }) => active);
  return (
    <View style={styles.screen}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
        bounces={false}
        contentContainerStyle={[styles.content, { paddingTop: insets.top + 8 }]}
      >
        <View style={styles.top}>
          <Back color={colors.paper} />
          <View style={styles.flexible}>
            <Text accessibilityRole="header" style={styles.title}>
              Jouw gegevens
            </Text>
            <Text style={styles.onCabinet}>
              {looking
                ? 'Iemand van Family Gazette kijkt nu mee'
                : 'Je sleutel hangt waar hij hoort'}
            </Text>
          </View>
        </View>
        <View style={styles.hanging}>
          <View accessible={false} importantForAccessibility="no-hide-descendants">
            <SvgXml xml={key} width={KEY * keyAspectRatio} height={KEY} />
          </View>
          <View style={styles.tag}>
            <View style={styles.point} />
            <View style={styles.paper}>
              <Text accessibilityRole="header" style={styles.heading}>
                Wie keek mee?
              </Text>
              {found && <Visits visits={found.visits} />}
            </View>
          </View>
        </View>
        <View style={[styles.sheet, { paddingBottom: insets.bottom + 24 }]}>
          <View style={styles.column}>
            {problem && (
              <>
                <Problem text={problem} />
                <Action label="Opnieuw proberen" tone="secondary" onPress={() => void load()} />
              </>
            )}
            {!found && !problem && <ActivityIndicator color={colors.night} size="large" />}
            {found && <Copy data={found.data} load={load} />}
            {found && <Leaving data={found.data} load={load} />}
            <About />
          </View>
        </View>
      </ScrollView>
    </View>
  );
}

const Problem = ({ text }: { text: string }) => (
  <Text accessibilityRole="alert" style={styles.problem}>
    {text}
  </Text>
);

function Visits({ visits }: { visits: FamilyVisit[] }) {
  const [all, setAll] = useState(false);
  if (visits.length === 0) return <Text style={styles.text}>{nobodyLooked}</Text>;
  return (
    <>
      {visits.slice(0, all ? undefined : 1).map((visit) => {
        const { who, when, reason } = describeVisit(visit);
        return (
          <View key={visit.id}>
            <Text style={styles.strong}>{who}</Text>
            <Text style={styles.text}>
              {when}, bij {visit.family}
            </Text>
            <Text style={styles.text}>“{reason}”</Text>
          </View>
        );
      })}
      {!all && visits.length > 1 && (
        <Action label="Eerder" tone="link" onPress={() => setAll(true)} />
      )}
    </>
  );
}

/** These pages are on the website only, so that there is one text to keep right. */
const about = [
  { label: 'Zo gaan we met je gegevens om', path: '/privacy' },
  { label: 'De huisregels', path: '/juridisch' },
  { label: 'Stel ons een vraag', path: '/contact' },
];

function About() {
  const [problem, setProblem] = useState<string>();
  const open = (path: string) =>
    Linking.openURL(website(path)).catch(() => setProblem(describeProblem(undefined)));
  return (
    <>
      <Text accessibilityRole="header" style={styles.heading}>
        Over ons
      </Text>
      {problem && <Problem text={problem} />}
      {about.map(({ label, path }) => (
        <Action key={path} label={label} tone="link" onPress={() => void open(path)} />
      ))}
    </>
  );
}

interface Part {
  data: OwnData['data'];
  load: () => Promise<void>;
}

function Copy({ data, load }: Part) {
  const { client } = useSession();
  const [problem, setProblem] = useState<string>();
  const [asking, setAsking] = useState(false);
  const { text, busy, file } = describeExport(data.export);

  // Looks again until the worker is done. A new answer starts the wait once more.
  useEffect(() => {
    if (!busy) return;
    const timer = setTimeout(() => void load(), 5_000);
    return () => clearTimeout(timer);
  }, [busy, load, data]);

  const ask = async () => {
    setAsking(true);
    const result = await client.request('/me/data-requests', {
      method: 'POST',
      body: { kind: 'export' },
      schema: dataRequestSchema,
    });
    setProblem(result.ok ? undefined : describeProblem(result.status, exportProblems));
    if (result.ok) await load();
    setAsking(false);
  };
  // A ZIP belongs on a computer or in a browser, and there the person signs in once more.
  const fetchFile = () =>
    Linking.openURL(website('/gegevens')).catch(() => setProblem(describeProblem(undefined)));

  return (
    <>
      <Text accessibilityRole="header" style={styles.heading}>
        Neem alles mee
      </Text>
      <Text style={styles.text}>{text}</Text>
      {problem && <Problem text={problem} />}
      {file && (
        <Action
          label="Haal het op via de website"
          tone="primary"
          onPress={() => void fetchFile()}
        />
      )}
      {!busy && (
        <Action
          label={file ? 'Maak een nieuw bestand' : 'Vraag mijn gegevens'}
          tone={file ? 'link' : 'primary'}
          busy={asking}
          onPress={() => void ask()}
        />
      )}
    </>
  );
}

function Leaving({ data, load }: Part) {
  const { client } = useSession();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();
  const { deletion, blockers } = data;

  if (deletion?.status === 'scheduled') {
    const keep = async () => {
      setBusy(true);
      const result = await client.request(`/me/data-requests/${deletion.id}/cancel`, {
        method: 'POST',
        schema: dataRequestSchema,
      });
      setProblem(result.ok ? undefined : describeProblem(result.status, deletionProblems));
      if (result.ok) setOpen(false);
      await load();
      setBusy(false);
    };
    return (
      <>
        <Text style={styles.strong}>{scheduledText(deletion)}</Text>
        {problem && <Problem text={problem} />}
        <Action label="Ik blijf toch" tone="night" busy={busy} onPress={() => void keep()} />
      </>
    );
  }
  if (!open) {
    return <Action label="Verwijder mijn account" tone="link" onPress={() => setOpen(true)} />;
  }
  return (
    <>
      <Text accessibilityRole="header" style={styles.heading}>
        Verwijder mijn account
      </Text>
      {(blockers.length > 0 ? blockers.map(describeBlocker) : describeDeletion(data)).map(
        (line) => (
          <Text key={line} style={styles.text}>
            {line}
          </Text>
        ),
      )}
      {blockers.length === 0 && (
        <PostForm
          submit="Ja, verwijder mijn account"
          fields={[
            {
              name: 'password',
              label: 'Je wachtwoord',
              secret: true,
              autoComplete: 'current-password',
              textContentType: 'password',
            },
          ]}
          check={({ password }) =>
            checkForm(createDataRequestSchema, { kind: 'deletion', password }, deletionErrors)
          }
          send={async (body) => {
            const result = await client.request('/me/data-requests', {
              method: 'POST',
              body,
              schema: dataRequestSchema,
            });
            if (!result.ok) return describeProblem(result.status, deletionProblems);
            await load();
            return undefined;
          }}
        />
      )}
      <Action label="Laat zo" tone="link" onPress={() => setOpen(false)} />
    </>
  );
}

const body = { fontFamily: 'NunitoSans_500Medium', fontSize: 17, lineHeight: 24 } as const;
const POINT = 26;
const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: keyColors.cabinet },
  flexible: { flex: 1 },
  content: { flexGrow: 1 },
  top: { flexDirection: 'row', gap: 6, paddingLeft: 8, paddingRight: 20 },
  title: {
    color: colors.paper,
    fontFamily: 'Caprasimo_400Regular',
    fontSize: 31,
    lineHeight: 37,
  },
  onCabinet: { ...body, color: colors.paper },
  hanging: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 24,
    paddingHorizontal: 12,
  },
  tag: { flex: 1, flexDirection: 'row', alignItems: 'stretch' },
  // The side of the tag that the string goes through.
  point: {
    width: 0,
    height: 0,
    alignSelf: 'center',
    borderTopWidth: 70,
    borderBottomWidth: 70,
    borderRightWidth: POINT,
    borderTopColor: 'transparent',
    borderBottomColor: 'transparent',
    borderRightColor: keyColors.tag,
  },
  paper: {
    flex: 1,
    minHeight: 190,
    justifyContent: 'center',
    gap: 8,
    padding: 16,
    backgroundColor: keyColors.tag,
  },
  heading: {
    color: colors.night,
    fontFamily: 'Caprasimo_400Regular',
    fontSize: 25,
    lineHeight: 30,
  },
  text: { ...body, color: colors.night },
  strong: { ...body, color: colors.night, fontFamily: 'NunitoSans_800ExtraBold' },
  problem: {
    ...body,
    padding: 12,
    backgroundColor: colors.mailbox,
    color: colors.paper,
    fontFamily: 'NunitoSans_800ExtraBold',
  },
  sheet: {
    flexGrow: 1,
    paddingHorizontal: 20,
    paddingTop: 22,
    backgroundColor: colors.dawn,
  },
  column: { width: '100%', maxWidth: 600, alignSelf: 'center', gap: 12 },
});
