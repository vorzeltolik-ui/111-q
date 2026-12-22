import { useCallback, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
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
  updateDoc,
  where,
} from 'firebase/firestore';
import { CheckCircle2, Mail, Menu, Settings, X } from 'lucide-react';
import {
  ADMIN_EMAIL,
  OperationType,
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  testConnection,
} from './lib/firebase';
import {
  DEFAULT_CHAT_SETTINGS,
  type ChatSettingsData,
  type ResponseLanguagePolicy,
} from './lib/chatSettings';
import {
  isClubMaterialType,
  parseSlidesJson,
  serializeSlidesJson,
  type ClubAttachment,
  type ClubLink,
  type ClubMaterialItem,
  type ClubMembershipData,
  type ClubStatus,
  type SaveClubMaterialPayload,
} from './lib/club';
import {
  type AdminMessageData,
  type MessageAttachment,
  type RegisteredPartnerSummary,
  type SendAdminMessagePayload,
  type SendSupportMessagePayload,
  type SupportMessageData,
} from './lib/messages';
import { PARTNER_RANKS, type KnowledgeArticleItem } from './data/roslynaData';
import { getLocalizedCatalog, UI_STRINGS, type Lang } from './i18n/translations';
import {
  type MetricEntry,
  type NoteEntry,
  type PartnerProfileData,
  type ProgressEntry,
} from './lib/exports';
import { ErrorBoundary } from './components/ErrorBoundary';
import { MentorView, type ChatMessage, type MentorMode } from './components/MentorView';
import { ProductsView } from './components/ProductsView';
import { KnowledgeBaseView, type SaveArticlePayload } from './components/KnowledgeBaseView';
import { ExclusiveClubView } from './components/ExclusiveClubView';
import { PartnerCabinetView } from './components/PartnerCabinetView';
import { PWAInstallBanner } from './components/PWAInstallBanner';
import {
  FONT_FAMILY_DEFAULT,
  FONT_OPTIONS,
  FONT_SCALE_DEFAULT,
  FONT_SCALE_MAX,
  FONT_SCALE_MIN,
  SettingsView,
  type FontFamilyId,
  type ThemeMode,
} from './components/SettingsView';

type AppView = 'mentor' | 'products' | 'knowledge' | 'exclusive' | 'cabinet' | 'settings';

function sanitizeDocId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function readInitialLang(): Lang {
  try {
    const saved = window.localStorage.getItem('rk_lang');
    if (saved === 'ru' || saved === 'uk') return saved;
  } catch {
    // ignore storage access issues
  }
  return 'uk';
}

function readInitialTheme(): ThemeMode {
  try {
    const saved = window.localStorage.getItem('rk_theme');
    if (saved === 'dark' || saved === 'light') return saved;
  } catch {
    // ignore storage access issues
  }
  return 'light';
}

function readInitialFontScale(): number {
  try {
    const raw = window.localStorage.getItem('rk_font_scale');
    const parsed = Number(raw);
    if (Number.isFinite(parsed) && parsed >= FONT_SCALE_MIN && parsed <= FONT_SCALE_MAX) {
      return parsed;
    }
  } catch {
    // ignore storage access issues
  }
  return FONT_SCALE_DEFAULT;
}

function readInitialFontFamily(): FontFamilyId {
  try {
    const saved = window.localStorage.getItem('rk_font');
    if (saved && FONT_OPTIONS.some((opt) => opt.id === saved)) {
      return saved as FontFamilyId;
    }
  } catch {
    // ignore storage access issues
  }
  return FONT_FAMILY_DEFAULT;
}

function AppShell() {
  const [lang, setLang] = useState<Lang>(readInitialLang);
  const [theme, setTheme] = useState<ThemeMode>(readInitialTheme);
  const [fontScale, setFontScale] = useState<number>(readInitialFontScale);
  const [fontFamily, setFontFamily] = useState<FontFamilyId>(readInitialFontFamily);
  const [view, setView] = useState<AppView>('mentor');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const t = UI_STRINGS[lang];
  const { articles: baseArticles } = getLocalizedCatalog(lang);

  const baseArticleIds = useMemo(
    () => new Set(baseArticles.map((a) => a.id)),
    [baseArticles],
  );

  const navItems: { id: AppView; label: string }[] = [
    { id: 'mentor', label: t.nav.mentor },
    { id: 'products', label: t.nav.products },
    { id: 'knowledge', label: t.nav.knowledge },
    { id: 'exclusive', label: t.nav.exclusive },
    { id: 'cabinet', label: t.nav.cabinet },
  ];

  // Sync <html lang> and title + persist language choice
  useEffect(() => {
    document.documentElement.lang = lang;
    document.title =
      lang === 'uk'
        ? "Рослина Карпат — Наставник і база знань U'life"
        : "Рослина Карпат — Наставник и база знаний U'life";
    try {
      window.localStorage.setItem('rk_lang', lang);
    } catch {
      // ignore
    }
  }, [lang]);

  // Sync light/dark theme attribute, meta theme-color, and persist choice
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', theme === 'dark' ? '#0E1713' : '#1E4D38');
    }
    try {
      window.localStorage.setItem('rk_theme', theme);
    } catch {
      // ignore
    }
  }, [theme]);

  // Sync adjustable root font scale and persist choice
  useEffect(() => {
    const clamped = Math.max(FONT_SCALE_MIN, Math.min(FONT_SCALE_MAX, fontScale));
    document.documentElement.style.fontSize = `${clamped}%`;
    try {
      window.localStorage.setItem('rk_font_scale', String(clamped));
    } catch {
      // ignore
    }
  }, [fontScale]);

  // Sync selected readable font family and persist choice
  useEffect(() => {
    document.documentElement.dataset.font = fontFamily;
    try {
      window.localStorage.setItem('rk_font', fontFamily);
    } catch {
      // ignore
    }
  }, [fontFamily]);

  // Firebase Auth state
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<PartnerProfileData | null>(null);
  const [progress, setProgress] = useState<Record<string, ProgressEntry>>({});
  const [metrics, setMetrics] = useState<MetricEntry[]>([]);
  const [notes, setNotes] = useState<NoteEntry[]>([]);
  const [sharedArticles, setSharedArticles] = useState<KnowledgeArticleItem[]>([]);
  const [chatSettings, setChatSettings] = useState<ChatSettingsData>(DEFAULT_CHAT_SETTINGS);
  const [clubMembership, setClubMembership] = useState<ClubMembershipData | null>(null);
  const [allClubRequests, setAllClubRequests] = useState<ClubMembershipData[]>([]);
  const [customClubMaterials, setCustomClubMaterials] = useState<ClubMaterialItem[]>([]);
  const [supportMessages, setSupportMessages] = useState<SupportMessageData[]>([]);
  const [adminMessages, setAdminMessages] = useState<AdminMessageData[]>([]);
  const [readAdminMessageIds, setReadAdminMessageIds] = useState<Set<string>>(new Set());
  const [registeredPartners, setRegisteredPartners] = useState<RegisteredPartnerSummary[]>([]);
  const [openMessagesSignal, setOpenMessagesSignal] = useState(0);

  // Chat state lifted so switching tabs preserves conversation
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [mentorMode, setMentorMode] = useState<MentorMode>('business');
  const [pendingPrompt, setPendingPrompt] = useState<string | null>(null);

  const isAdmin = Boolean(
    user?.emailVerified && user.email?.toLowerCase() === ADMIN_EMAIL.toLowerCase(),
  );

  const getUserIdToken = useCallback(async (): Promise<string | null> => {
    if (!user) return null;
    try {
      return await user.getIdToken();
    } catch {
      return null;
    }
  }, [user]);

  const getAdminIdToken = useCallback(async (): Promise<string | null> => {
    if (!user || !isAdmin) return null;
    try {
      return await user.getIdToken();
    } catch {
      return null;
    }
  }, [user, isAdmin]);

  const notifyServerCacheRefresh = useCallback(async () => {
    const idToken = await getAdminIdToken();
    if (!idToken) return;
    await fetch('/api/admin/cache-refresh', {
      method: 'POST',
      headers: { 'X-Admin-Id-Token': idToken },
    }).catch(() => {});
  }, [getAdminIdToken]);

  useEffect(() => {
    void testConnection();
  }, []);

  // Load public AI chat settings authored by admin
  useEffect(() => {
    let active = true;
    const loadSettings = async () => {
      try {
        const snap = await getDoc(doc(db, 'app_settings', 'chat_config'));
        if (!active || !snap.exists()) return;
        const data = snap.data();
        const rawPolicy = String(data.responseLanguagePolicy || 'follow_ui');
        const policy: ResponseLanguagePolicy =
          rawPolicy === 'force_uk' ||
          rawPolicy === 'force_ru' ||
          rawPolicy === 'match_user' ||
          rawPolicy === 'follow_ui'
            ? rawPolicy
            : 'follow_ui';
        setChatSettings({
          systemPrompt: String(data.systemPrompt || ''),
          coreContextOverride: String(data.coreContextOverride || ''),
          modeBusiness: String(data.modeBusiness || ''),
          modeProducts: String(data.modeProducts || ''),
          modeOnboarding: String(data.modeOnboarding || ''),
          modeObjections: String(data.modeObjections || ''),
          disclaimerTextUk: String(data.disclaimerTextUk || ''),
          disclaimerTextRu: String(data.disclaimerTextRu || ''),
          usePublishedKnowledgeBase:
            typeof data.usePublishedKnowledgeBase === 'boolean'
              ? data.usePublishedKnowledgeBase
              : true,
          responseLanguagePolicy: policy,
          updatedBy: typeof data.updatedBy === 'string' ? data.updatedBy : undefined,
        });
      } catch (err) {
        console.warn('Chat settings load skipped:', err);
      }
    };
    void loadSettings();
    return () => {
      active = false;
    };
  }, []);

  // Load corporate Knowledge Base (admin sees both published and drafts)
  useEffect(() => {
    let active = true;
    const loadSharedKB = async () => {
      try {
        const q = isAdmin
          ? query(collection(db, 'knowledge_base'), limit(100))
          : query(
              collection(db, 'knowledge_base'),
              where('isPublished', '==', true),
              limit(50),
            );
        const snap = await getDocs(q);
        if (!active) return;
        const loaded: KnowledgeArticleItem[] = snap.docs.map((d) => {
          const data = d.data();
          const contentText = String(data.content || '');
          return {
            id: d.id,
            title: String(data.title || ''),
            category: String(data.category || (lang === 'uk' ? 'Корпоративна база' : 'Корпоративная база')),
            readTime: `${Math.max(1, Math.round(contentText.length / 900))} ${lang === 'uk' ? 'хв' : 'мин'}`,
            summary: String(data.summary || ''),
            content: contentText,
            source: String(data.source || (lang === 'uk' ? 'Корпоративна база' : 'Корпоративная база')),
            isCustom: true,
            isPublished: data.isPublished !== false,
          };
        });
        setSharedArticles(loaded);
      } catch (err) {
        console.warn('Shared knowledge base load skipped:', err);
      }
    };
    void loadSharedKB();
    return () => {
      active = false;
    };
  }, [isAdmin, lang]);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      setUser(currentUser);
      setAuthReady(true);
      if (!currentUser) {
        setProfile(null);
        setProgress({});
        setMetrics([]);
        setNotes([]);
        setClubMembership(null);
        setAllClubRequests([]);
        setCustomClubMaterials([]);
        setSupportMessages([]);
        setAdminMessages([]);
        setReadAdminMessageIds(new Set());
        setRegisteredPartners([]);
        return;
      }

      const uid = currentUser.uid;
      try {
        const userRef = doc(db, 'users', uid);
        const userSnap = await getDoc(userRef);

        if (userSnap.exists()) {
          const data = userSnap.data();
          setProfile({
            uid,
            displayName: String(data.displayName || currentUser.displayName || 'Партнер'),
            email: String(data.email || currentUser.email || ''),
            city: String(data.city || ''),
            rank: String(data.rank || PARTNER_RANKS[0]),
            personalVolumeGoal: Number(data.personalVolumeGoal ?? 200),
            groupVolumeGoal: Number(data.groupVolumeGoal ?? 1500),
            referralCode: String(data.referralCode || ''),
          });
        } else {
          const freshProfile: PartnerProfileData = {
            uid,
            displayName: (currentUser.displayName || 'Партнер U’life').slice(0, 120),
            email: (currentUser.email || '').slice(0, 180),
            city: '',
            rank: PARTNER_RANKS[0],
            personalVolumeGoal: 200,
            groupVolumeGoal: 1500,
            referralCode: '',
          };
          await setDoc(userRef, {
            ...freshProfile,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          setProfile(freshProfile);
        }

        const [progSnap, metricsSnap, notesSnap] = await Promise.all([
          getDocs(query(collection(db, 'users', uid, 'training_progress'), limit(50))),
          getDocs(query(collection(db, 'users', uid, 'metrics'), limit(60))),
          getDocs(query(collection(db, 'users', uid, 'notes'), limit(50))),
        ]);

        const nextProg: Record<string, ProgressEntry> = {};
        progSnap.docs.forEach((d) => {
          const data = d.data();
          nextProg[d.id] = {
            stepId: d.id,
            completed: Boolean(data.completed),
            note: String(data.note || ''),
          };
        });
        setProgress(nextProg);

        const nextMetrics: MetricEntry[] = metricsSnap.docs.map((d) => {
          const data = d.data();
          return {
            monthKey: String(data.monthKey || d.id),
            personalVolume: Number(data.personalVolume || 0),
            groupVolume: Number(data.groupVolume || 0),
            newClients: Number(data.newClients || 0),
            newPartners: Number(data.newPartners || 0),
            estimatedIncome: Number(data.estimatedIncome || 0),
          };
        });
        setMetrics(nextMetrics);

        const nextNotes: NoteEntry[] = notesSnap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            title: String(data.title || ''),
            category: String(data.category || 'Нотатки'),
            content: String(data.content || ''),
            source: String(data.source || 'Особисті нотатки'),
          };
        });
        setNotes(nextNotes);

        // Load current partner's Club membership request (if any)
        const clubReqSnap = await getDoc(doc(db, 'club_requests', uid));
        if (clubReqSnap.exists()) {
          const d = clubReqSnap.data();
          const rawStatus = String(d.status || 'pending');
          const status: ClubStatus =
            rawStatus === 'approved' || rawStatus === 'rejected' ? rawStatus : 'pending';
          setClubMembership({
            userId: String(d.userId || uid),
            displayName: String(d.displayName || currentUser.displayName || 'Партнер'),
            email: String(d.email || currentUser.email || ''),
            city: String(d.city || ''),
            note: String(d.note || ''),
            status,
            approvedNoticeSeen: Boolean(d.approvedNoticeSeen),
            adminComment: String(d.adminComment || ''),
            requestedAtMs:
              typeof d.requestedAt?.toMillis === 'function' ? d.requestedAt.toMillis() : undefined,
            updatedAtMs:
              typeof d.updatedAt?.toMillis === 'function' ? d.updatedAt.toMillis() : undefined,
          });
        } else {
          setClubMembership(null);
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.GET, `users/${uid}`);
      }
    });

    return () => unsubscribe();
  }, []);

  // Admin: load all Club membership requests
  useEffect(() => {
    if (!user || !isAdmin) {
      setAllClubRequests([]);
      return;
    }
    let active = true;
    const loadAllRequests = async () => {
      try {
        const snap = await getDocs(query(collection(db, 'club_requests'), limit(100)));
        if (!active) return;
        const list: ClubMembershipData[] = snap.docs.map((docSnap) => {
          const d = docSnap.data();
          const rawStatus = String(d.status || 'pending');
          const status: ClubStatus =
            rawStatus === 'approved' || rawStatus === 'rejected' ? rawStatus : 'pending';
          return {
            userId: docSnap.id,
            displayName: String(d.displayName || 'Партнер'),
            email: String(d.email || ''),
            city: String(d.city || ''),
            note: String(d.note || ''),
            status,
            approvedNoticeSeen: Boolean(d.approvedNoticeSeen),
            adminComment: String(d.adminComment || ''),
            requestedAtMs:
              typeof d.requestedAt?.toMillis === 'function' ? d.requestedAt.toMillis() : undefined,
            updatedAtMs:
              typeof d.updatedAt?.toMillis === 'function' ? d.updatedAt.toMillis() : undefined,
          };
        });
        setAllClubRequests(list);
      } catch (err) {
        console.warn('Club requests list load skipped:', err);
      }
    };
    void loadAllRequests();
    return () => {
      active = false;
    };
  }, [user, isAdmin]);

  // Approved members & Admin: load durable Firestore Club materials
  const hasClubAccess = Boolean(user && (isAdmin || clubMembership?.status === 'approved'));
  useEffect(() => {
    if (!hasClubAccess) {
      setCustomClubMaterials([]);
      return;
    }
    let active = true;
    const loadClubMaterials = async () => {
      try {
        const snap = await getDocs(query(collection(db, 'club_materials'), limit(50)));
        if (!active) return;
        const items: ClubMaterialItem[] = snap.docs.map((docSnap) => {
          const d = docSnap.data();
          const rawType = String(d.type || 'article');
          const matType = isClubMaterialType(rawType) ? rawType : 'article';
          const links: ClubLink[] = Array.isArray(d.links)
            ? d.links
                .filter((l): l is { label?: unknown; url?: unknown } => Boolean(l && typeof l === 'object'))
                .map((l) => ({ label: String(l.label || ''), url: String(l.url || '') }))
                .filter((l) => l.url.startsWith('http'))
            : [];
          const attachments: ClubAttachment[] = Array.isArray(d.attachments)
            ? d.attachments
                .filter((a): a is Record<string, unknown> => Boolean(a && typeof a === 'object'))
                .map((a) => ({
                  name: String(a.name || ''),
                  mimeType: String(a.mimeType || ''),
                  size: Number(a.size || 0),
                  assetId: String(a.assetId || ''),
                  dataUrl: String(a.dataUrl || ''),
                }))
                .filter((a) => a.name.length > 0)
            : [];
          return {
            id: docSnap.id,
            title: String(d.title || ''),
            type: matType,
            dateLabel: String(d.dateLabel || ''),
            format: String(d.format || ''),
            speaker: d.speaker ? String(d.speaker) : undefined,
            summary: String(d.summary || ''),
            details: String(d.details || ''),
            coverImage: d.coverImage ? String(d.coverImage) : undefined,
            videoUrl: d.videoUrl ? String(d.videoUrl) : undefined,
            videoAssetId: d.videoAssetId ? String(d.videoAssetId) : undefined,
            links,
            attachments,
            slides: parseSlidesJson(typeof d.slidesJson === 'string' ? d.slidesJson : ''),
            isCustom: true,
          };
        });
        setCustomClubMaterials(items);
      } catch (err) {
        console.warn('Club materials load skipped:', err);
      }
    };
    void loadClubMaterials();
    return () => {
      active = false;
    };
  }, [hasClubAccess]);

  // Load messaging data (support inquiries, admin broadcasts/direct messages, read markers, and admin user directory)
  useEffect(() => {
    if (!user) {
      setSupportMessages([]);
      setAdminMessages([]);
      setReadAdminMessageIds(new Set());
      setRegisteredPartners([]);
      return;
    }
    let active = true;

    const parseAttachments = (raw: unknown): MessageAttachment[] => {
      if (!Array.isArray(raw)) return [];
      return raw
        .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
        .map((a) => ({
          name: String(a.name || 'file'),
          mimeType: String(a.mimeType || 'application/octet-stream'),
          size: Number(a.size || 0),
          dataUrl: String(a.dataUrl || ''),
        }))
        .filter((a) => a.dataUrl.startsWith('data:'));
    };

    const parseLinks = (raw: unknown): string[] => {
      if (!Array.isArray(raw)) return [];
      return raw.filter((u): u is string => typeof u === 'string' && /^https?:\/\//i.test(u));
    };

    const mapSupportDoc = (id: string, d: Record<string, unknown>): SupportMessageData => {
      const createdTs = d.createdAt as { toMillis?: () => number } | undefined;
      const updatedTs = d.updatedAt as { toMillis?: () => number } | undefined;
      return {
        id,
        userId: String(d.userId || ''),
        displayName: String(d.displayName || 'Партнер'),
        email: String(d.email || ''),
        subject: String(d.subject || ''),
        message: String(d.message || ''),
        links: parseLinks(d.links),
        attachments: parseAttachments(d.attachments),
        status: d.status === 'replied' ? 'replied' : 'open',
        adminReply: String(d.adminReply || ''),
        replyReadByUser: Boolean(d.replyReadByUser),
        createdAtMs: typeof createdTs?.toMillis === 'function' ? createdTs.toMillis() : undefined,
        updatedAtMs: typeof updatedTs?.toMillis === 'function' ? updatedTs.toMillis() : undefined,
      };
    };

    const mapAdminDoc = (id: string, d: Record<string, unknown>): AdminMessageData => {
      const createdTs = d.createdAt as { toMillis?: () => number } | undefined;
      return {
        id,
        title: String(d.title || ''),
        body: String(d.body || ''),
        scope: d.scope === 'direct' ? 'direct' : 'all',
        recipientId: String(d.recipientId || 'ALL'),
        recipientName: String(d.recipientName || ''),
        recipientEmail: String(d.recipientEmail || ''),
        links: parseLinks(d.links),
        attachments: parseAttachments(d.attachments),
        senderId: String(d.senderId || ''),
        senderEmail: String(d.senderEmail || ''),
        createdAtMs: typeof createdTs?.toMillis === 'function' ? createdTs.toMillis() : undefined,
      };
    };

    const loadMessaging = async () => {
      try {
        if (isAdmin) {
          const [supSnap, admSnap, usersSnap] = await Promise.all([
            getDocs(query(collection(db, 'support_messages'), limit(100))),
            getDocs(query(collection(db, 'admin_messages'), limit(100))),
            getDocs(query(collection(db, 'users'), limit(200))),
          ]);
          if (!active) return;
          setSupportMessages(supSnap.docs.map((docSnap) => mapSupportDoc(docSnap.id, docSnap.data())));
          setAdminMessages(admSnap.docs.map((docSnap) => mapAdminDoc(docSnap.id, docSnap.data())));
          setRegisteredPartners(
            usersSnap.docs.map((docSnap) => {
              const d = docSnap.data();
              return {
                uid: docSnap.id,
                displayName: String(d.displayName || 'Партнер'),
                email: String(d.email || ''),
                city: String(d.city || ''),
                rank: String(d.rank || PARTNER_RANKS[0]),
              };
            }),
          );
          setReadAdminMessageIds(new Set());
        } else {
          const [supSnap, broadcastSnap, directSnap, readSnap] = await Promise.all([
            getDocs(
              query(
                collection(db, 'support_messages'),
                where('userId', '==', user.uid),
                limit(50),
              ),
            ),
            getDocs(
              query(collection(db, 'admin_messages'), where('scope', '==', 'all'), limit(50)),
            ),
            getDocs(
              query(
                collection(db, 'admin_messages'),
                where('recipientId', '==', user.uid),
                limit(50),
              ),
            ),
            getDocs(query(collection(db, 'users', user.uid, 'read_messages'), limit(100))),
          ]);
          if (!active) return;
          setSupportMessages(supSnap.docs.map((docSnap) => mapSupportDoc(docSnap.id, docSnap.data())));
          const mergedById = new Map<string, AdminMessageData>();
          for (const docSnap of [...broadcastSnap.docs, ...directSnap.docs]) {
            mergedById.set(docSnap.id, mapAdminDoc(docSnap.id, docSnap.data()));
          }
          setAdminMessages(Array.from(mergedById.values()));
          setReadAdminMessageIds(new Set(readSnap.docs.map((d) => d.id)));
          setRegisteredPartners([]);
        }
      } catch (err) {
        console.warn('Messaging data load skipped:', err);
      }
    };
    void loadMessaging();
    return () => {
      active = false;
    };
  }, [user, isAdmin]);

  // Merge Firestore articles with built-in base articles; Firestore edits override matching IDs
  const allArticles = useMemo<KnowledgeArticleItem[]>(() => {
    const overridesById = new Map<string, KnowledgeArticleItem>();
    const customOnly: KnowledgeArticleItem[] = [];
    for (const art of sharedArticles) {
      if (baseArticleIds.has(art.id)) {
        overridesById.set(art.id, art);
      } else {
        customOnly.push(art);
      }
    }
    const mergedBase = baseArticles
      .map((baseArt) => overridesById.get(baseArt.id) || baseArt)
      .filter((art) => isAdmin || art.isPublished !== false);
    const visibleCustom = customOnly.filter((art) => isAdmin || art.isPublished !== false);
    return [...visibleCustom, ...mergedBase];
  }, [sharedArticles, baseArticles, baseArticleIds, isAdmin]);

  const handleSignIn = async () => {
    await signInWithPopup(auth, googleProvider);
  };

  const handleSignOut = async () => {
    await signOut(auth);
  };

  const handleSaveProfile = async (updated: Partial<PartnerProfileData>) => {
    if (!user || !profile) return;
    const next: PartnerProfileData = { ...profile, ...updated };
    const path = `users/${user.uid}`;
    try {
      await updateDoc(doc(db, 'users', user.uid), {
        displayName: next.displayName.slice(0, 120),
        city: next.city.slice(0, 100),
        rank: next.rank,
        personalVolumeGoal: Math.max(0, Math.min(100000, Number(next.personalVolumeGoal) || 0)),
        groupVolumeGoal: Math.max(0, Math.min(1000000, Number(next.groupVolumeGoal) || 0)),
        referralCode: next.referralCode.slice(0, 40),
        updatedAt: serverTimestamp(),
      });
      setProfile(next);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  };

  const handleToggleStep = async (stepId: string, completed: boolean, note: string) => {
    if (!user) return;
    const path = `users/${user.uid}/training_progress/${stepId}`;
    try {
      await setDoc(doc(db, 'users', user.uid, 'training_progress', stepId), {
        userId: user.uid,
        stepId,
        completed,
        note: note.slice(0, 1500),
        updatedAt: serverTimestamp(),
      });
      setProgress((prev) => ({
        ...prev,
        [stepId]: { stepId, completed, note: note.slice(0, 1500) },
      }));
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, path);
    }
  };

  const handleSaveMetric = async (entry: MetricEntry) => {
    if (!user) return;
    const path = `users/${user.uid}/metrics/${entry.monthKey}`;
    try {
      await setDoc(doc(db, 'users', user.uid, 'metrics', entry.monthKey), {
        userId: user.uid,
        monthKey: entry.monthKey,
        personalVolume: entry.personalVolume,
        groupVolume: entry.groupVolume,
        newClients: entry.newClients,
        newPartners: entry.newPartners,
        estimatedIncome: entry.estimatedIncome,
        updatedAt: serverTimestamp(),
      });
      setMetrics((prev) => {
        const rest = prev.filter((m) => m.monthKey !== entry.monthKey);
        return [...rest, entry];
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, path);
    }
  };

  const handleDeleteMetric = async (monthKey: string) => {
    if (!user) return;
    const path = `users/${user.uid}/metrics/${monthKey}`;
    try {
      await deleteDoc(doc(db, 'users', user.uid, 'metrics', monthKey));
      setMetrics((prev) => prev.filter((m) => m.monthKey !== monthKey));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    }
  };

  // Private partner bookmark (saving AI mentor answer to personal cabinet only — never affects KB or chat)
  const handleSaveAnswerAsNote = async (title: string, text: string) => {
    if (!user) return;
    const noteId = sanitizeDocId('note');
    const path = `users/${user.uid}/notes/${noteId}`;
    const category = lang === 'uk' ? 'Відповіді ШІ-наставника' : 'Ответы ИИ-наставника';
    const source = lang === 'uk' ? 'Чат наставника' : 'Чат наставника';
    try {
      await setDoc(doc(db, 'users', user.uid, 'notes', noteId), {
        userId: user.uid,
        title: title.slice(0, 160),
        category: category.slice(0, 60),
        content: text.slice(0, 12000),
        source: source.slice(0, 120),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setNotes((prev) => [{ id: noteId, title, category, content: text, source }, ...prev]);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    }
  };

  // Admin-only: Create or update corporate Knowledge Base article
  const handleSaveSharedArticle = async (payload: SaveArticlePayload) => {
    if (!user || !isAdmin) {
      throw new Error(
        lang === 'uk'
          ? 'Змінювати Базу знань може лише адміністратор.'
          : 'Изменять Базу знаний может только администратор.',
      );
    }
    const targetId = payload.id || sanitizeDocId('kb');
    const existsInFirestore = sharedArticles.some((a) => a.id === targetId);
    const path = `knowledge_base/${targetId}`;
    const cleanTitle = payload.title.trim().slice(0, 160);
    const cleanCategory = payload.category.trim().slice(0, 60);
    const cleanSummary = payload.summary.trim().slice(0, 400);
    const cleanContent = payload.content.trim().slice(0, 20000);
    const cleanSource = payload.source.trim().slice(0, 120);

    try {
      if (existsInFirestore) {
        await updateDoc(doc(db, 'knowledge_base', targetId), {
          title: cleanTitle,
          category: cleanCategory,
          summary: cleanSummary,
          content: cleanContent,
          source: cleanSource,
          isPublished: payload.isPublished,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(doc(db, 'knowledge_base', targetId), {
          title: cleanTitle,
          category: cleanCategory,
          summary: cleanSummary,
          content: cleanContent,
          source: cleanSource,
          authorId: user.uid,
          isPublished: payload.isPublished,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      const savedItem: KnowledgeArticleItem = {
        id: targetId,
        title: cleanTitle,
        category: cleanCategory,
        readTime: `${Math.max(1, Math.round(cleanContent.length / 900))} ${lang === 'uk' ? 'хв' : 'мин'}`,
        summary: cleanSummary,
        content: cleanContent,
        source: cleanSource,
        isCustom: true,
        isPublished: payload.isPublished,
      };
      setSharedArticles((prev) => {
        const rest = prev.filter((a) => a.id !== targetId);
        return [savedItem, ...rest];
      });
      await notifyServerCacheRefresh();
    } catch (err) {
      handleFirestoreError(
        err,
        existsInFirestore ? OperationType.UPDATE : OperationType.CREATE,
        path,
      );
    }
  };

  // Admin-only: Delete corporate Knowledge Base article (or reset overridden base article)
  const handleDeleteSharedArticle = async (id: string) => {
    if (!user || !isAdmin) return;
    const path = `knowledge_base/${id}`;
    try {
      await deleteDoc(doc(db, 'knowledge_base', id));
      setSharedArticles((prev) => prev.filter((a) => a.id !== id));
      await notifyServerCacheRefresh();
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    }
  };

  // Admin-only: Save global AI chat settings & instructions
  const handleSaveChatSettings = async (next: ChatSettingsData) => {
    if (!user || !isAdmin) {
      throw new Error(
        lang === 'uk'
          ? 'Змінювати налаштування чату може лише адміністратор.'
          : 'Изменять настройки чата может только администратор.',
      );
    }
    const sanitized: ChatSettingsData = {
      systemPrompt: next.systemPrompt.trim().slice(0, 6000),
      coreContextOverride: next.coreContextOverride.trim().slice(0, 12000),
      modeBusiness: next.modeBusiness.trim().slice(0, 2000),
      modeProducts: next.modeProducts.trim().slice(0, 2000),
      modeOnboarding: next.modeOnboarding.trim().slice(0, 2000),
      modeObjections: next.modeObjections.trim().slice(0, 2000),
      disclaimerTextUk: next.disclaimerTextUk.trim().slice(0, 400),
      disclaimerTextRu: next.disclaimerTextRu.trim().slice(0, 400),
      usePublishedKnowledgeBase: Boolean(next.usePublishedKnowledgeBase),
      responseLanguagePolicy: next.responseLanguagePolicy,
      updatedBy: user.uid,
    };
    const path = 'app_settings/chat_config';
    try {
      await setDoc(doc(db, 'app_settings', 'chat_config'), {
        ...sanitized,
        updatedAt: serverTimestamp(),
      });
      setChatSettings(sanitized);
      await notifyServerCacheRefresh();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, path);
    }
  };

  // Partner: submit or resubmit request to join «Клуб Здорових і Багатих»
  const handleRequestClubAccess = async (note: string) => {
    if (!user) return;
    const path = `club_requests/${user.uid}`;
    const displayName = (profile?.displayName || user.displayName || 'Партнер U’life')
      .trim()
      .slice(0, 120);
    const email = (user.email || profile?.email || '').trim().slice(0, 180);
    const city = (profile?.city || '').trim().slice(0, 100);
    const cleanNote = note.trim().slice(0, 600);

    try {
      if (clubMembership?.status === 'rejected') {
        await updateDoc(doc(db, 'club_requests', user.uid), {
          displayName,
          city,
          note: cleanNote,
          status: 'pending',
          approvedNoticeSeen: false,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(doc(db, 'club_requests', user.uid), {
          userId: user.uid,
          displayName,
          email,
          city,
          note: cleanNote,
          status: 'pending',
          approvedNoticeSeen: false,
          adminComment: '',
          requestedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      const nextMembership: ClubMembershipData = {
        userId: user.uid,
        displayName,
        email,
        city,
        note: cleanNote,
        status: 'pending',
        approvedNoticeSeen: false,
        adminComment: clubMembership?.status === 'rejected' ? clubMembership.adminComment : '',
        updatedAtMs: Date.now(),
      };
      setClubMembership(nextMembership);
      if (isAdmin) {
        setAllClubRequests((prev) => {
          const rest = prev.filter((r) => r.userId !== user.uid);
          return [nextMembership, ...rest];
        });
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, path);
    }
  };

  // Partner: mark the «Доступ до Клубу надано!» notification banner as read
  const handleMarkClubNoticeSeen = async () => {
    if (!user || !clubMembership || clubMembership.status !== 'approved') return;
    const path = `club_requests/${user.uid}`;
    try {
      await updateDoc(doc(db, 'club_requests', user.uid), {
        approvedNoticeSeen: true,
        updatedAt: serverTimestamp(),
      });
      setClubMembership((prev) => (prev ? { ...prev, approvedNoticeSeen: true } : prev));
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  };

  // Admin-only: approve, reject, revoke, or comment on a partner's Club request
  const handleAdminUpdateClubRequest = async (
    userId: string,
    status: ClubStatus,
    comment: string,
  ) => {
    if (!user || !isAdmin) return;
    const existing = allClubRequests.find((r) => r.userId === userId);
    const cleanComment = comment.trim().slice(0, 400);
    // Reset notice flag when newly approving so partner sees the notification
    const nextNoticeSeen =
      status === 'approved'
        ? existing?.status === 'approved'
          ? Boolean(existing.approvedNoticeSeen)
          : false
        : false;
    const path = `club_requests/${userId}`;
    try {
      await updateDoc(doc(db, 'club_requests', userId), {
        status,
        adminComment: cleanComment,
        approvedNoticeSeen: nextNoticeSeen,
        updatedAt: serverTimestamp(),
      });
      setAllClubRequests((prev) =>
        prev.map((r) =>
          r.userId === userId
            ? {
                ...r,
                status,
                adminComment: cleanComment,
                approvedNoticeSeen: nextNoticeSeen,
                updatedAtMs: Date.now(),
              }
            : r,
        ),
      );
      if (userId === user.uid) {
        setClubMembership((prev) =>
          prev
            ? {
                ...prev,
                status,
                adminComment: cleanComment,
                approvedNoticeSeen: nextNoticeSeen,
                updatedAtMs: Date.now(),
              }
            : prev,
        );
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  };

  // Admin-only: add durable Club material to Firestore
  const handleAdminAddClubMaterial = async (payload: SaveClubMaterialPayload) => {
    if (!user || !isAdmin) return;
    const matId = sanitizeDocId('club');
    const path = `club_materials/${matId}`;
    const cleanTitle = payload.title.trim().slice(0, 160);
    const cleanDate = (payload.dateLabel.trim() || 'Актуально').slice(0, 100);
    const cleanFormat = (payload.format.trim() || 'Клуб').slice(0, 100);
    const cleanSpeaker = payload.speaker.trim().slice(0, 120);
    const cleanSummary = payload.summary.trim().slice(0, 400);
    const cleanDetails = payload.details.trim().slice(0, 20000);
    const cleanCover = payload.coverImage || '';
    const cleanVideoUrl = payload.videoUrl || '';
    const cleanVideoAssetId = payload.videoAssetId || '';
    const cleanLinks = payload.links.slice(0, 6);
    const cleanAttachments = payload.attachments.slice(0, 6);
    const slidesJson = serializeSlidesJson(payload.slides);
    try {
      await setDoc(doc(db, 'club_materials', matId), {
        title: cleanTitle,
        type: payload.type,
        dateLabel: cleanDate,
        format: cleanFormat,
        speaker: cleanSpeaker,
        summary: cleanSummary,
        details: cleanDetails,
        coverImage: cleanCover,
        videoUrl: cleanVideoUrl,
        videoAssetId: cleanVideoAssetId,
        links: cleanLinks,
        attachments: cleanAttachments,
        slidesJson,
        authorId: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      const item: ClubMaterialItem = {
        id: matId,
        title: cleanTitle,
        type: payload.type,
        dateLabel: cleanDate,
        format: cleanFormat,
        speaker: cleanSpeaker || undefined,
        summary: cleanSummary,
        details: cleanDetails,
        coverImage: cleanCover || undefined,
        videoUrl: cleanVideoUrl || undefined,
        videoAssetId: cleanVideoAssetId || undefined,
        links: cleanLinks,
        attachments: cleanAttachments,
        slides: payload.slides,
        isCustom: true,
      };
      setCustomClubMaterials((prev) => [item, ...prev]);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    }
  };

  // Admin-only: update durable Club material in Firestore
  const handleAdminUpdateClubMaterial = async (id: string, payload: SaveClubMaterialPayload) => {
    if (!user || !isAdmin) return;
    const path = `club_materials/${id}`;
    const cleanTitle = payload.title.trim().slice(0, 160);
    const cleanDate = (payload.dateLabel.trim() || 'Актуально').slice(0, 100);
    const cleanFormat = (payload.format.trim() || 'Клуб').slice(0, 100);
    const cleanSpeaker = payload.speaker.trim().slice(0, 120);
    const cleanSummary = payload.summary.trim().slice(0, 400);
    const cleanDetails = payload.details.trim().slice(0, 20000);
    const cleanCover = payload.coverImage || '';
    const cleanVideoUrl = payload.videoUrl || '';
    const cleanVideoAssetId = payload.videoAssetId || '';
    const cleanLinks = payload.links.slice(0, 6);
    const cleanAttachments = payload.attachments.slice(0, 6);
    const slidesJson = serializeSlidesJson(payload.slides);
    try {
      await updateDoc(doc(db, 'club_materials', id), {
        title: cleanTitle,
        type: payload.type,
        dateLabel: cleanDate,
        format: cleanFormat,
        speaker: cleanSpeaker,
        summary: cleanSummary,
        details: cleanDetails,
        coverImage: cleanCover,
        videoUrl: cleanVideoUrl,
        videoAssetId: cleanVideoAssetId,
        links: cleanLinks,
        attachments: cleanAttachments,
        slidesJson,
        updatedAt: serverTimestamp(),
      });
      setCustomClubMaterials((prev) =>
        prev.map((item) =>
          item.id === id
            ? {
                ...item,
                title: cleanTitle,
                type: payload.type,
                dateLabel: cleanDate,
                format: cleanFormat,
                speaker: cleanSpeaker || undefined,
                summary: cleanSummary,
                details: cleanDetails,
                coverImage: cleanCover || undefined,
                videoUrl: cleanVideoUrl || undefined,
                videoAssetId: cleanVideoAssetId || undefined,
                links: cleanLinks,
                attachments: cleanAttachments,
                slides: payload.slides,
              }
            : item,
        ),
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  };

  // Admin-only: delete durable Club material from Firestore (+ best-effort media cleanup)
  const handleAdminDeleteClubMaterial = async (id: string) => {
    if (!user || !isAdmin) return;
    const path = `club_materials/${id}`;
    const existingItem = customClubMaterials.find((item) => item.id === id);
    const assetIds = new Set<string>();
    if (existingItem?.videoAssetId) assetIds.add(existingItem.videoAssetId);
    for (const att of existingItem?.attachments || []) {
      if (att.assetId) assetIds.add(att.assetId);
    }
    try {
      await deleteDoc(doc(db, 'club_materials', id));
      setCustomClubMaterials((prev) => prev.filter((item) => item.id !== id));
      if (assetIds.size > 0) {
        const token = await getUserIdToken();
        if (token) {
          await Promise.allSettled(
            Array.from(assetIds).map((assetId) =>
              fetch(`/api/club/media/${encodeURIComponent(assetId)}`, {
                method: 'DELETE',
                headers: { Authorization: `Bearer ${token}` },
              }),
            ),
          );
        }
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    }
  };

  // Partner: send inquiry to Administrator with optional safe attachments & links
  const handleSendSupportMessage = async (payload: SendSupportMessagePayload) => {
    if (!user) return;
    const msgId = sanitizeDocId('sup');
    const path = `support_messages/${msgId}`;
    const displayName = (profile?.displayName || user.displayName || 'Партнер U’life')
      .trim()
      .slice(0, 120);
    const email = (user.email || profile?.email || '').trim().slice(0, 180);
    const cleanSubject = payload.subject.trim().slice(0, 160);
    const cleanBody = payload.message.trim().slice(0, 4000);
    try {
      await setDoc(doc(db, 'support_messages', msgId), {
        userId: user.uid,
        displayName,
        email,
        subject: cleanSubject,
        message: cleanBody,
        links: payload.links,
        attachments: payload.attachments,
        status: 'open',
        adminReply: '',
        replyReadByUser: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      const created: SupportMessageData = {
        id: msgId,
        userId: user.uid,
        displayName,
        email,
        subject: cleanSubject,
        message: cleanBody,
        links: payload.links,
        attachments: payload.attachments,
        status: 'open',
        adminReply: '',
        replyReadByUser: true,
        createdAtMs: Date.now(),
        updatedAtMs: Date.now(),
      };
      setSupportMessages((prev) => [created, ...prev]);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    }
  };

  const handleDeleteSupportMessage = async (id: string) => {
    if (!user) return;
    const path = `support_messages/${id}`;
    try {
      await deleteDoc(doc(db, 'support_messages', id));
      setSupportMessages((prev) => prev.filter((item) => item.id !== id));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    }
  };

  const handleMarkSupportReplyRead = async (id: string) => {
    if (!user) return;
    const path = `support_messages/${id}`;
    try {
      await updateDoc(doc(db, 'support_messages', id), {
        replyReadByUser: true,
        updatedAt: serverTimestamp(),
      });
      setSupportMessages((prev) =>
        prev.map((item) => (item.id === id ? { ...item, replyReadByUser: true } : item)),
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  };

  const handleAdminReplySupportMessage = async (id: string, reply: string) => {
    if (!user || !isAdmin) return;
    const cleanReply = reply.trim().slice(0, 4000);
    const path = `support_messages/${id}`;
    try {
      await updateDoc(doc(db, 'support_messages', id), {
        status: 'replied',
        adminReply: cleanReply,
        replyReadByUser: false,
        updatedAt: serverTimestamp(),
      });
      setSupportMessages((prev) =>
        prev.map((item) =>
          item.id === id
            ? {
                ...item,
                status: 'replied',
                adminReply: cleanReply,
                replyReadByUser: false,
                updatedAtMs: Date.now(),
              }
            : item,
        ),
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  };

  // Admin-only: send broadcast to ALL registered partners or separate direct messages to selected partners
  const handleSendAdminMessage = async (payload: SendAdminMessagePayload): Promise<number> => {
    if (!user || !isAdmin) return 0;
    const cleanTitle = payload.title.trim().slice(0, 160);
    const cleanBody = payload.body.trim().slice(0, 4000);
    const senderEmail = (user.email || ADMIN_EMAIL).trim().slice(0, 180);
    const createdItems: AdminMessageData[] = [];

    if (payload.mode === 'all') {
      const msgId = sanitizeDocId('adm');
      const path = `admin_messages/${msgId}`;
      try {
        await setDoc(doc(db, 'admin_messages', msgId), {
          title: cleanTitle,
          body: cleanBody,
          scope: 'all',
          recipientId: 'ALL',
          recipientName:
            lang === 'uk' ? 'Усі зареєстровані партнери' : 'Все зарегистрированные партнёры',
          recipientEmail: '',
          links: payload.links,
          attachments: payload.attachments,
          senderId: user.uid,
          senderEmail,
          createdAt: serverTimestamp(),
        });
        createdItems.push({
          id: msgId,
          title: cleanTitle,
          body: cleanBody,
          scope: 'all',
          recipientId: 'ALL',
          recipientName:
            lang === 'uk' ? 'Усі зареєстровані партнери' : 'Все зарегистрированные партнёры',
          recipientEmail: '',
          links: payload.links,
          attachments: payload.attachments,
          senderId: user.uid,
          senderEmail,
          createdAtMs: Date.now(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, path);
      }
    } else {
      for (const recipient of payload.recipients) {
        const msgId = sanitizeDocId('dir');
        const path = `admin_messages/${msgId}`;
        const recipientName = (recipient.displayName || 'Партнер').trim().slice(0, 120);
        const recipientEmail = (recipient.email || '').trim().slice(0, 180);
        try {
          await setDoc(doc(db, 'admin_messages', msgId), {
            title: cleanTitle,
            body: cleanBody,
            scope: 'direct',
            recipientId: recipient.uid,
            recipientName,
            recipientEmail,
            links: payload.links,
            attachments: payload.attachments,
            senderId: user.uid,
            senderEmail,
            createdAt: serverTimestamp(),
          });
          createdItems.push({
            id: msgId,
            title: cleanTitle,
            body: cleanBody,
            scope: 'direct',
            recipientId: recipient.uid,
            recipientName,
            recipientEmail,
            links: payload.links,
            attachments: payload.attachments,
            senderId: user.uid,
            senderEmail,
            createdAtMs: Date.now(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, path);
        }
      }
    }

    if (createdItems.length > 0) {
      setAdminMessages((prev) => [...createdItems, ...prev]);
    }
    return createdItems.length;
  };

  const handleDeleteAdminMessage = async (id: string) => {
    if (!user || !isAdmin) return;
    const path = `admin_messages/${id}`;
    try {
      await deleteDoc(doc(db, 'admin_messages', id));
      setAdminMessages((prev) => prev.filter((item) => item.id !== id));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    }
  };

  const handleMarkAdminMessageRead = async (messageId: string) => {
    if (!user || isAdmin || readAdminMessageIds.has(messageId)) return;
    const path = `users/${user.uid}/read_messages/${messageId}`;
    try {
      await setDoc(doc(db, 'users', user.uid, 'read_messages', messageId), {
        userId: user.uid,
        messageId,
        readAt: serverTimestamp(),
      });
      setReadAdminMessageIds((prev) => {
        const next = new Set(prev);
        next.add(messageId);
        return next;
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    }
  };

  const handleMarkAllAdminMessagesRead = async () => {
    if (!user || isAdmin) return;
    const unread = adminMessages.filter((m) => !readAdminMessageIds.has(m.id));
    for (const msg of unread) {
      await handleMarkAdminMessageRead(msg.id);
    }
  };

  const handleAskMentorFromAnyView = (prompt: string, mode: MentorMode = 'business') => {
    setMentorMode(mode);
    setPendingPrompt(prompt);
    setView('mentor');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleNavigate = (target: AppView) => {
    setView(target);
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const toggleLanguage = () => {
    setLang((prev) => (prev === 'uk' ? 'ru' : 'uk'));
  };

  const firstName = profile?.displayName?.split(' ')[0] || user?.displayName?.split(' ')[0] || '';

  const unreadMessagesBadge = useMemo(() => {
    if (!user) return 0;
    if (isAdmin) {
      return supportMessages.filter((m) => m.status === 'open').length;
    }
    const unreadAdmin = adminMessages.filter((m) => !readAdminMessageIds.has(m.id)).length;
    const unreadReplies = supportMessages.filter(
      (m) => m.status === 'replied' && !m.replyReadByUser,
    ).length;
    return unreadAdmin + unreadReplies;
  }, [user, isAdmin, supportMessages, adminMessages, readAdminMessageIds]);

  const handleOpenCabinetMessages = () => {
    setOpenMessagesSignal((n) => n + 1);
    handleNavigate('cabinet');
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F7F9F7] text-[#15241D]">
      {/* 3-zone Top Bar */}
      <header className="sticky top-0 z-40 bg-[#F7F9F7]/95 backdrop-blur-sm border-b border-[#DCE6DE]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single text wordmark */}
          <button
            type="button"
            onClick={() => handleNavigate('mentor')}
            className="font-display text-2xl font-bold tracking-tight text-[#1E4D38] whitespace-nowrap shrink-0 cursor-pointer"
          >
            {t.brand}
          </button>

          {/* Zone 2: 5 concise single-line nav links */}
          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-[#4A6054]">
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavigate(item.id)}
                className={`whitespace-nowrap shrink-0 transition-colors pb-0.5 ${
                  view === item.id
                    ? 'text-[#15241D] border-b border-[#1E4D38]'
                    : 'hover:text-[#15241D]'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          {/* Zone 3: Language switch + 1 primary action */}
          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={toggleLanguage}
              aria-label={lang === 'uk' ? 'Перемкнути мову на російську' : 'Переключить язык на украинский'}
              className="px-2.5 py-1.5 text-xs font-mono font-medium text-[#1E4D38] border border-[#CFE0D4] rounded-lg hover:bg-[#EDF3EE] transition-colors whitespace-nowrap shrink-0"
            >
              {lang === 'uk' ? 'UA / RU' : 'RU / UA'}
            </button>
            <button
              type="button"
              onClick={() => handleNavigate('settings')}
              aria-label={lang === 'uk' ? 'Налаштування' : 'Настройки'}
              title={lang === 'uk' ? 'Налаштування' : 'Настройки'}
              className={`p-1.5 border rounded-lg transition-colors shrink-0 ${
                view === 'settings'
                  ? 'bg-[#EDF3EE] border-[#1E4D38] text-[#1E4D38]'
                  : 'border-[#CFE0D4] text-[#1E4D38] hover:bg-[#EDF3EE]'
              }`}
            >
              <Settings className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => handleNavigate('cabinet')}
              className="hidden sm:inline-flex items-center px-4 py-2 text-xs sm:text-sm font-medium text-white bg-[#1E4D38] rounded-lg hover:bg-[#163B2B] transition-colors whitespace-nowrap shrink-0"
            >
              {user && firstName ? firstName : t.signInBtn}
            </button>
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label={mobileMenuOpen ? t.closeMenu : t.openMenu}
              className="md:hidden p-2 text-[#15241D] rounded-lg hover:bg-[#E7EFE9]"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {mobileMenuOpen && (
          <nav className="md:hidden border-t border-[#DCE6DE] bg-white px-4 py-3 flex flex-col gap-1">
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavigate(item.id)}
                className={`w-full text-left px-3 py-2.5 text-sm font-medium rounded-lg ${
                  view === item.id
                    ? 'bg-[#EDF3EE] text-[#1E4D38]'
                    : 'text-[#3F5449] hover:bg-[#F4F7F4]'
                }`}
              >
                {item.label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => handleNavigate('settings')}
              className={`w-full text-left px-3 py-2.5 text-sm font-medium rounded-lg inline-flex items-center gap-2 ${
                view === 'settings'
                  ? 'bg-[#EDF3EE] text-[#1E4D38]'
                  : 'text-[#3F5449] hover:bg-[#F4F7F4]'
              }`}
            >
              <Settings className="w-4 h-4 shrink-0" />
              {lang === 'uk' ? 'Налаштування' : 'Настройки'}
            </button>
          </nav>
        )}
      </header>

      {/* Global congratulatory notification when admin grants Club access */}
      {user &&
        !isAdmin &&
        clubMembership?.status === 'approved' &&
        !clubMembership.approvedNoticeSeen && (
          <div className="bg-[#ECF6EF] border-b border-[#BBD8C5]">
            <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-3 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 text-sm text-[#15241D]">
                <CheckCircle2 className="w-4 h-4 text-[#1E4D38] shrink-0" />
                <span className="font-medium">
                  {lang === 'uk'
                    ? 'Доступ до Клубу Здорових і Багатих надано!'
                    : 'Доступ в Клуб Здоровых и Богатых выдан!'}
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => handleNavigate('exclusive')}
                  className="px-3.5 py-1.5 text-xs font-medium text-white bg-[#1E4D38] rounded-lg hover:bg-[#163B2B] transition-colors whitespace-nowrap"
                >
                  {lang === 'uk' ? 'Перейти до Клубу' : 'Перейти в Клуб'}
                </button>
                <button
                  type="button"
                  onClick={() => void handleMarkClubNoticeSeen()}
                  aria-label={lang === 'uk' ? 'Закрити сповіщення' : 'Закрыть уведомление'}
                  className="p-1.5 text-[#3F5449] hover:text-[#15241D] rounded-lg"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        )}

      {/* Unread messages notification banner (partners & admin) */}
      {user && unreadMessagesBadge > 0 && (
        <div className="bg-[#F2F7F4] border-b border-[#CFE0D4]">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-2.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs sm:text-sm text-[#15241D]">
              <Mail className="w-4 h-4 text-[#1E4D38] shrink-0" />
              <span>
                {isAdmin
                  ? lang === 'uk'
                    ? `Нові звернення від партнерів: ${unreadMessagesBadge}`
                    : `Новые обращения от партнёров: ${unreadMessagesBadge}`
                  : lang === 'uk'
                    ? `У вас є нові повідомлення від адміністратора: ${unreadMessagesBadge}`
                    : `У вас есть новые сообщения от администратора: ${unreadMessagesBadge}`}
              </span>
            </div>
            <button
              type="button"
              onClick={handleOpenCabinetMessages}
              className="px-3 py-1.5 text-xs font-medium text-[#1E4D38] bg-white border border-[#BBD8C5] rounded-lg hover:bg-[#E7F3EB] transition-colors whitespace-nowrap"
            >
              {lang === 'uk' ? 'Відкрити повідомлення' : 'Открыть сообщения'}
            </button>
          </div>
        </div>
      )}

      <main className="flex-1">
        {view === 'mentor' && (
          <MentorView
            lang={lang}
            messages={chatMessages}
            setMessages={setChatMessages}
            mode={mentorMode}
            setMode={setMentorMode}
            chatSettings={chatSettings}
            isAdmin={isAdmin}
            onSaveChatSettings={handleSaveChatSettings}
            pendingPrompt={pendingPrompt}
            onConsumePendingPrompt={() => setPendingPrompt(null)}
            isSignedIn={Boolean(user)}
            onOpenCabinet={() => handleNavigate('cabinet')}
            onOpenKnowledgeBase={() => handleNavigate('knowledge')}
            onSaveAnswerAsNote={user ? handleSaveAnswerAsNote : undefined}
          />
        )}

        {view === 'products' && (
          <ProductsView
            lang={lang}
            onAskMentor={(prompt, mode) => handleAskMentorFromAnyView(prompt, mode)}
          />
        )}

        {view === 'knowledge' && (
          <KnowledgeBaseView
            lang={lang}
            articles={allArticles}
            baseArticleIds={baseArticleIds}
            isAdmin={isAdmin}
            onSaveArticle={handleSaveSharedArticle}
            onDeleteArticle={handleDeleteSharedArticle}
            onAskMentor={(prompt) => handleAskMentorFromAnyView(prompt, 'business')}
          />
        )}

        {view === 'exclusive' && (
          <ExclusiveClubView
            lang={lang}
            isSignedIn={Boolean(user)}
            isAdmin={isAdmin}
            authLoading={!authReady}
            membership={clubMembership}
            clubMaterials={customClubMaterials}
            allRequests={allClubRequests}
            getUserIdToken={getUserIdToken}
            onSignIn={handleSignIn}
            onRequestAccess={handleRequestClubAccess}
            onMarkNoticeSeen={handleMarkClubNoticeSeen}
            onAdminUpdateRequest={handleAdminUpdateClubRequest}
            onAdminAddMaterial={handleAdminAddClubMaterial}
            onAdminUpdateMaterial={handleAdminUpdateClubMaterial}
            onAdminDeleteMaterial={handleAdminDeleteClubMaterial}
            onOpenCabinet={() => handleNavigate('cabinet')}
            onAskMentor={(prompt) => handleAskMentorFromAnyView(prompt, 'business')}
          />
        )}

        {view === 'cabinet' && (
          <PartnerCabinetView
            lang={lang}
            isSignedIn={Boolean(user)}
            isAdmin={isAdmin}
            authLoading={!authReady}
            profile={profile}
            progress={progress}
            metrics={metrics}
            notes={notes}
            clubMembership={clubMembership}
            pendingClubRequestsCount={allClubRequests.filter((r) => r.status === 'pending').length}
            supportMessages={supportMessages}
            adminMessages={adminMessages}
            readAdminMessageIds={readAdminMessageIds}
            registeredPartners={registeredPartners}
            unreadMessagesBadge={unreadMessagesBadge}
            openMessagesSignal={openMessagesSignal}
            onSignIn={handleSignIn}
            onSignOut={handleSignOut}
            onSaveProfile={handleSaveProfile}
            onToggleStep={handleToggleStep}
            onSaveMetric={handleSaveMetric}
            onDeleteMetric={handleDeleteMetric}
            onRequestClubAccess={handleRequestClubAccess}
            onMarkClubNoticeSeen={handleMarkClubNoticeSeen}
            onSendSupportMessage={handleSendSupportMessage}
            onDeleteSupportMessage={handleDeleteSupportMessage}
            onMarkSupportReplyRead={handleMarkSupportReplyRead}
            onAdminReplySupportMessage={handleAdminReplySupportMessage}
            onSendAdminMessage={handleSendAdminMessage}
            onDeleteAdminMessage={handleDeleteAdminMessage}
            onMarkAdminMessageRead={handleMarkAdminMessageRead}
            onMarkAllAdminMessagesRead={handleMarkAllAdminMessagesRead}
            onOpenClub={() => handleNavigate('exclusive')}
            onAskMentor={(prompt, mode) => handleAskMentorFromAnyView(prompt, mode || 'onboarding')}
          />
        )}

        {view === 'settings' && (
          <SettingsView
            lang={lang}
            theme={theme}
            fontScale={fontScale}
            fontFamily={fontFamily}
            onChangeLang={setLang}
            onChangeTheme={setTheme}
            onChangeFontScale={setFontScale}
            onChangeFontFamily={setFontFamily}
          />
        )}
      </main>

      <footer className="border-t border-[#DCE6DE] bg-[#F2F6F3] mt-auto">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 text-xs text-[#4E6358]">
          <div>
            <p className="font-display text-lg font-semibold text-[#1E4D38]">{t.brand}</p>
            <p className="mt-1 max-w-md">{t.footerDesc}</p>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavigate(item.id)}
                className="hover:text-[#15241D] transition-colors whitespace-nowrap"
              >
                {item.label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => handleNavigate('settings')}
              className="hover:text-[#15241D] transition-colors whitespace-nowrap"
            >
              {lang === 'uk' ? 'Налаштування' : 'Настройки'}
            </button>
          </div>
        </div>
      </footer>

      <PWAInstallBanner lang={lang} />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppShell />
    </ErrorBoundary>
  );
}
