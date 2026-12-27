import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import {
  AppState,
  Chapter,
  ExamAttempt,
  FeynmanSubmission,
  Flashcard,
  StudyTimeLog,
  Subject,
  TopicMasteryProfile,
  WrongAnswerEntry,
} from '../engine/types';
import { db, handleFirestoreError, OperationType } from './firebase';

export type RecordKind =
  | 'subject'
  | 'chapter'
  | 'flashcard'
  | 'mastery'
  | 'wrong_answer'
  | 'exam_attempt'
  | 'time_log'
  | 'feynman';

function safeId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  return cleaned || `id_${Date.now().toString(36)}`;
}

// Firestore rejects `undefined` values inside nested objects/maps
function stripUndefined<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

export async function saveWorkspaceMeta(uid: string, state: AppState, displayName?: string | null) {
  const path = `users/${uid}`;
  try {
    await setDoc(
      doc(db, 'users', uid),
      stripUndefined({
        ownerId: uid,
        displayName: (displayName ?? 'SSC CGL Learner').slice(0, 120),
        theme: state.theme,
        streakDays: Math.max(0, Math.round(state.streakDays)),
        lastActiveDate: state.lastActiveDate.slice(0, 20),
        lastChapterId: state.lastChapterId ? safeId(state.lastChapterId) : undefined,
        lastStage: state.lastStage ? Math.min(8, Math.max(1, Math.round(state.lastStage))) : undefined,
        learningMinutesTarget: Math.min(720, Math.max(5, Math.round(state.dailyGoals.learningMinutesTarget))),
        revisionCardsTarget: Math.min(500, Math.max(1, Math.round(state.dailyGoals.revisionCardsTarget))),
        questionsTarget: Math.min(500, Math.max(1, Math.round(state.dailyGoals.questionsTarget))),
        updatedAt: serverTimestamp(),
      }),
      { merge: true }
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function upsertUserRecord(
  uid: string,
  subcollection: string,
  docId: string,
  kind: RecordKind,
  payload: unknown
) {
  const cleanId = safeId(docId);
  const path = `users/${uid}/${subcollection}/${cleanId}`;
  try {
    await setDoc(doc(db, 'users', uid, subcollection, cleanId), {
      ownerId: uid,
      kind,
      payload: stripUndefined(payload),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteUserRecord(uid: string, subcollection: string, docId: string) {
  const cleanId = safeId(docId);
  const path = `users/${uid}/${subcollection}/${cleanId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, subcollection, cleanId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

async function listSubcollection<T>(
  uid: string,
  subcollection: string,
  maxDocs = 150
): Promise<T[]> {
  const path = `users/${uid}/${subcollection}`;
  try {
    const q = query(
      collection(db, 'users', uid, subcollection),
      where('ownerId', '==', uid),
      limit(maxDocs)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => (d.data() as { payload: T }).payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function loadUserWorkspace(uid: string): Promise<Partial<AppState> | null> {
  const metaPath = `users/${uid}`;
  try {
    const metaSnap = await getDoc(doc(db, 'users', uid));
    if (!metaSnap.exists()) return null;

    const meta = metaSnap.data() as {
      theme?: 'light' | 'dark';
      streakDays?: number;
      lastActiveDate?: string;
      lastChapterId?: string;
      lastStage?: number;
      learningMinutesTarget?: number;
      revisionCardsTarget?: number;
      questionsTarget?: number;
    };

    const [
      subjects,
      chapters,
      masteryList,
      flashcards,
      wrongAnswers,
      examAttempts,
      timeLogs,
      feynmanList,
    ] = await Promise.all([
      listSubcollection<Subject>(uid, 'subjects', 50),
      listSubcollection<Chapter>(uid, 'chapters', 120),
      listSubcollection<TopicMasteryProfile>(uid, 'mastery', 120),
      listSubcollection<Flashcard>(uid, 'flashcards', 400),
      listSubcollection<WrongAnswerEntry>(uid, 'wrongAnswers', 300),
      listSubcollection<ExamAttempt>(uid, 'examAttempts', 100),
      listSubcollection<StudyTimeLog>(uid, 'timeLogs', 300),
      listSubcollection<FeynmanSubmission>(uid, 'feynman', 120),
    ]);

    const mastery: Record<string, TopicMasteryProfile> = {};
    for (const m of masteryList) mastery[m.chapterId] = m;

    const feynmanSubmissions: Record<string, FeynmanSubmission> = {};
    for (const f of feynmanList) feynmanSubmissions[f.chapterId] = f;

    return {
      theme: meta.theme ?? 'light',
      streakDays: meta.streakDays ?? 0,
      lastActiveDate: meta.lastActiveDate ?? new Date().toISOString().slice(0, 10),
      lastChapterId: meta.lastChapterId,
      lastStage: meta.lastStage,
      dailyGoals: {
        learningMinutesTarget: meta.learningMinutesTarget ?? 45,
        revisionCardsTarget: meta.revisionCardsTarget ?? 15,
        questionsTarget: meta.questionsTarget ?? 20,
      },
      subjects: subjects.length > 0 ? subjects.sort((a, b) => a.order - b.order) : undefined,
      chapters: chapters.length > 0 ? chapters : undefined,
      mastery: masteryList.length > 0 ? mastery : undefined,
      flashcards: flashcards.length > 0 ? flashcards : undefined,
      wrongAnswers,
      examAttempts: examAttempts.sort((a, b) => b.completedAt - a.completedAt),
      timeLogs: timeLogs.sort((a, b) => a.timestamp - b.timestamp),
      feynmanSubmissions,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, metaPath);
  }
}

export async function pushFullWorkspaceToCloud(
  uid: string,
  state: AppState,
  displayName?: string | null
) {
  await saveWorkspaceMeta(uid, state, displayName);
  const ops: Array<Promise<void>> = [];

  for (const s of state.subjects.slice(0, 20)) {
    ops.push(upsertUserRecord(uid, 'subjects', s.id, 'subject', s));
  }
  for (const ch of state.chapters.slice(0, 20)) {
    ops.push(upsertUserRecord(uid, 'chapters', ch.id, 'chapter', ch));
  }
  for (const m of Object.values(state.mastery).slice(0, 20)) {
    ops.push(upsertUserRecord(uid, 'mastery', m.chapterId, 'mastery', m));
  }
  for (const fc of state.flashcards.slice(0, 30)) {
    ops.push(upsertUserRecord(uid, 'flashcards', fc.id, 'flashcard', fc));
  }
  for (const wa of state.wrongAnswers.slice(0, 30)) {
    ops.push(upsertUserRecord(uid, 'wrongAnswers', wa.id, 'wrong_answer', wa));
  }
  await Promise.all(ops);
}
