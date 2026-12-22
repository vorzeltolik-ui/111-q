import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  FileText,
  Film,
  Image as ImageIcon,
  Link2,
  Loader2,
  Lock,
  Pencil,
  Plus,
  Presentation,
  Search,
  Sparkles,
  Trash2,
  Upload,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import { UI_STRINGS, type Lang } from '../i18n/translations';
import {
  CLUB_IMAGE_ACCEPT_ATTR,
  CLUB_LIMITS,
  CLUB_UPLOAD_ACCEPT_ATTR,
  CLUB_VIDEO_ACCEPT_ATTR,
  buildMaterialCopyText,
  compressImageFileToDataUrl,
  formatClubFileSize,
  normalizeSafeClubUrl,
  uploadClubMediaToServer,
  type ClubAttachment,
  type ClubLink,
  type ClubMaterialItem,
  type ClubMaterialType,
  type ClubMembershipData,
  type ClubSlide,
  type ClubStatus,
  type SaveClubMaterialPayload,
} from '../lib/club';
import { ClubAIAssistant, type GeneratedArticleDraft } from './ClubAIAssistant';
import { ClubMaterialReaderModal } from './ClubMaterialReaderModal';

interface ExclusiveClubViewProps {
  lang: Lang;
  isSignedIn: boolean;
  isAdmin: boolean;
  authLoading: boolean;
  membership: ClubMembershipData | null;
  clubMaterials: ClubMaterialItem[];
  allRequests: ClubMembershipData[];
  getUserIdToken: () => Promise<string | null>;
  onSignIn: () => Promise<void>;
  onRequestAccess: (note: string) => Promise<void>;
  onMarkNoticeSeen: () => Promise<void>;
  onAdminUpdateRequest: (
    userId: string,
    status: ClubStatus,
    comment: string,
  ) => Promise<void>;
  onAdminAddMaterial: (payload: SaveClubMaterialPayload) => Promise<void>;
  onAdminUpdateMaterial: (id: string, payload: SaveClubMaterialPayload) => Promise<void>;
  onAdminDeleteMaterial: (id: string) => Promise<void>;
  onOpenCabinet: () => void;
  onAskMentor: (prompt: string) => void;
}

type RequestFilter = 'all' | ClubStatus;
type LibraryFilter = 'all' | ClubMaterialType;

export function ExclusiveClubView({
  lang,
  isSignedIn,
  isAdmin,
  authLoading,
  membership,
  clubMaterials,
  allRequests,
  getUserIdToken,
  onSignIn,
  onRequestAccess,
  onMarkNoticeSeen,
  onAdminUpdateRequest,
  onAdminAddMaterial,
  onAdminUpdateMaterial,
  onAdminDeleteMaterial,
  onOpenCabinet,
  onAskMentor,
}: ExclusiveClubViewProps) {
  const t = UI_STRINGS[lang].exclusive;
  const isUk = lang === 'uk';

  const hasAccess = isAdmin || membership?.status === 'approved';

  const [starterMaterials, setStarterMaterials] = useState<ClubMaterialItem[]>([]);
  const [deletedStarterCount, setDeletedStarterCount] = useState(0);
  const [materialsLoading, setMaterialsLoading] = useState(false);
  const [materialsError, setMaterialsError] = useState<string | null>(null);
  const [signedUrls, setSignedUrls] = useState<Record<string, string>>({});

  // Library UI filters, selection (admin-only), & reader modal
  const [libraryFilter, setLibraryFilter] = useState<LibraryFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [activeReaderItem, setActiveReaderItem] = useState<ClubMaterialItem | null>(null);
  const [copiedCardId, setCopiedCardId] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [confirmDeleteItems, setConfirmDeleteItems] = useState<ClubMaterialItem[] | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [noteDraft, setNoteDraft] = useState(membership?.note || '');
  const [requestBusy, setRequestBusy] = useState(false);
  const [requestError, setRequestError] = useState<string | null>(null);
  const [requestSavedMsg, setRequestSavedMsg] = useState<string | null>(null);

  // Admin: request review panel
  const [requestFilter, setRequestFilter] = useState<RequestFilter>('all');
  const [commentDrafts, setCommentDrafts] = useState<Record<string, string>>({});
  const [rowBusyId, setRowBusyId] = useState<string | null>(null);
  const [adminNotice, setAdminNotice] = useState<string | null>(null);
  const [adminError, setAdminError] = useState<string | null>(null);

  // Admin: AI Studio & Create/Edit Material form
  const [showAIStudio, setShowAIStudio] = useState(false);
  const [showAddForm, setShowAddForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [matTitle, setMatTitle] = useState('');
  const [matType, setMatType] = useState<ClubMaterialType>('article');
  const [matDate, setMatDate] = useState('');
  const [matFormat, setMatFormat] = useState('');
  const [matSpeaker, setMatSpeaker] = useState('');
  const [matSummary, setMatSummary] = useState('');
  const [matDetails, setMatDetails] = useState('');
  const [matCoverImage, setMatCoverImage] = useState('');
  const [matCoverUrlInput, setMatCoverUrlInput] = useState('');
  const [matVideoUrl, setMatVideoUrl] = useState('');
  const [matVideoAssetId, setMatVideoAssetId] = useState('');
  const [matLinks, setMatLinks] = useState<ClubLink[]>([]);
  const [newLinkLabel, setNewLinkLabel] = useState('');
  const [newLinkUrl, setNewLinkUrl] = useState('');
  const [matAttachments, setMatAttachments] = useState<ClubAttachment[]>([]);
  const [matSlides, setMatSlides] = useState<ClubSlide[]>([]);
  const [uploadBusy, setUploadBusy] = useState<string | null>(null);
  const [matSaving, setMatSaving] = useState(false);

  useEffect(() => {
    setNoteDraft(membership?.note || '');
  }, [membership?.note]);

  // Fetch server-gated starter Club materials whenever access is verified
  useEffect(() => {
    if (!hasAccess || !isSignedIn) {
      setStarterMaterials([]);
      return;
    }
    let active = true;
    const loadStarter = async () => {
      setMaterialsLoading(true);
      setMaterialsError(null);
      try {
        const token = await getUserIdToken();
        if (!token) {
          throw new Error(
            isUk
              ? 'Не вдалося підтвердити сесію входу.'
              : 'Не удалось подтвердить сессию входа.',
          );
        }
        const resp = await fetch(`/api/club/materials?lang=${lang}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const data = (await resp.json()) as {
          materials?: ClubMaterialItem[];
          deletedStarterCount?: number;
          error?: string;
        };
        if (!resp.ok) {
          throw new Error(
            data.error ||
              (isUk
                ? 'Не вдалося завантажити матеріали Клубу.'
                : 'Не удалось загрузить материалы Клуба.'),
          );
        }
        if (active) {
          setStarterMaterials(Array.isArray(data.materials) ? data.materials : []);
          setDeletedStarterCount(
            typeof data.deletedStarterCount === 'number' ? data.deletedStarterCount : 0,
          );
        }
      } catch (err: unknown) {
        if (active) {
          setMaterialsError(
            err instanceof Error
              ? err.message
              : isUk
                ? 'Помилка завантаження матеріалів.'
                : 'Ошибка загрузки материалов.',
          );
        }
      } finally {
        if (active) setMaterialsLoading(false);
      }
    };
    void loadStarter();
    return () => {
      active = false;
    };
  }, [hasAccess, isSignedIn, lang, getUserIdToken, isUk]);

  const combinedMaterials = useMemo<ClubMaterialItem[]>(() => {
    return [...clubMaterials, ...starterMaterials];
  }, [clubMaterials, starterMaterials]);

  // Sign URLs for any server-stored videos/files referenced across Club materials
  useEffect(() => {
    if (!hasAccess || !isSignedIn) return;
    const missingIds = new Set<string>();
    for (const item of combinedMaterials) {
      if (item.videoAssetId && !signedUrls[item.videoAssetId]) {
        missingIds.add(item.videoAssetId);
      }
      for (const att of item.attachments || []) {
        if (att.assetId && !signedUrls[att.assetId]) {
          missingIds.add(att.assetId);
        }
      }
    }
    if (matVideoAssetId && !signedUrls[matVideoAssetId]) {
      missingIds.add(matVideoAssetId);
    }
    if (missingIds.size === 0) return;

    let active = true;
    const signMissing = async () => {
      try {
        const token = await getUserIdToken();
        if (!token) return;
        const resp = await fetch('/api/club/media/sign', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ assetIds: Array.from(missingIds) }),
        });
        if (!resp.ok) return;
        const data = (await resp.json()) as { urls?: Record<string, string> };
        if (active && data.urls) {
          setSignedUrls((prev) => ({ ...prev, ...data.urls }));
        }
      } catch {
        // ignore transient signing error
      }
    };
    void signMissing();
    return () => {
      active = false;
    };
  }, [combinedMaterials, hasAccess, isSignedIn, getUserIdToken, signedUrls, matVideoAssetId]);

  const filteredMaterials = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return combinedMaterials.filter((item) => {
      if (libraryFilter !== 'all' && item.type !== libraryFilter) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.summary.toLowerCase().includes(q) ||
        item.details.toLowerCase().includes(q) ||
        (item.speaker || '').toLowerCase().includes(q)
      );
    });
  }, [combinedMaterials, libraryFilter, searchQuery]);

  const requestCounts = useMemo(() => {
    const counts = { all: allRequests.length, pending: 0, approved: 0, rejected: 0 };
    for (const r of allRequests) {
      if (r.status === 'pending') counts.pending += 1;
      else if (r.status === 'approved') counts.approved += 1;
      else if (r.status === 'rejected') counts.rejected += 1;
    }
    return counts;
  }, [allRequests]);

  const filteredRequests = useMemo(() => {
    const sorted = [...allRequests].sort((a, b) => {
      const order: Record<ClubStatus, number> = { pending: 0, approved: 1, rejected: 2 };
      if (order[a.status] !== order[b.status]) return order[a.status] - order[b.status];
      return (b.updatedAtMs || 0) - (a.updatedAtMs || 0);
    });
    if (requestFilter === 'all') return sorted;
    return sorted.filter((r) => r.status === requestFilter);
  }, [allRequests, requestFilter]);

  const showNotice = (msg: string) => {
    setAdminNotice(msg);
    setTimeout(() => setAdminNotice(null), 3500);
  };

  const resetMaterialForm = () => {
    setEditingId(null);
    setMatTitle('');
    setMatType('article');
    setMatDate('');
    setMatFormat('');
    setMatSpeaker('');
    setMatSummary('');
    setMatDetails('');
    setMatCoverImage('');
    setMatCoverUrlInput('');
    setMatVideoUrl('');
    setMatVideoAssetId('');
    setMatLinks([]);
    setNewLinkLabel('');
    setNewLinkUrl('');
    setMatAttachments([]);
    setMatSlides([]);
  };

  const openEditMaterial = (item: ClubMaterialItem) => {
    setActiveReaderItem(null);
    setEditingId(item.id);
    setMatTitle(item.title);
    setMatType(item.type);
    setMatDate(item.dateLabel);
    setMatFormat(item.format);
    setMatSpeaker(item.speaker || '');
    setMatSummary(item.summary);
    setMatDetails(item.details);
    setMatCoverImage(item.coverImage || '');
    setMatCoverUrlInput(item.coverImage?.startsWith('http') ? item.coverImage : '');
    setMatVideoUrl(item.videoUrl || '');
    setMatVideoAssetId(item.videoAssetId || '');
    setMatLinks(item.links ? [...item.links] : []);
    setMatAttachments(item.attachments ? [...item.attachments] : []);
    setMatSlides(item.slides ? [...item.slides] : []);
    setShowAddForm(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleGoogleSignIn = async () => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      await onSignIn();
    } catch (err: unknown) {
      setAuthError(
        err instanceof Error
          ? err.message
          : isUk
            ? 'Не вдалося увійти через Google.'
            : 'Не удалось войти через Google.',
      );
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSubmitRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setRequestBusy(true);
    setRequestError(null);
    setRequestSavedMsg(null);
    try {
      await onRequestAccess(noteDraft.trim());
      setRequestSavedMsg(
        isUk
          ? 'Запит на вступ надіслано адміністратору. Щойно доступ буде надано, ви отримаєте сповіщення в кабінеті.'
          : 'Запрос на вступление отправлен администратору. Как только доступ будет выдан, вы получите уведомление в кабинете.',
      );
    } catch (err: unknown) {
      setRequestError(
        err instanceof Error
          ? err.message
          : isUk
            ? 'Не вдалося надіслати запит. Спробуйте ще раз.'
            : 'Не удалось отправить запрос. Попробуйте ещё раз.',
      );
    } finally {
      setRequestBusy(false);
    }
  };

  const handleAdminAction = async (
    reqItem: ClubMembershipData,
    nextStatus: ClubStatus,
  ) => {
    setRowBusyId(reqItem.userId);
    setAdminError(null);
    setAdminNotice(null);
    const comment =
      commentDrafts[reqItem.userId] !== undefined
        ? commentDrafts[reqItem.userId]
        : reqItem.adminComment;
    try {
      await onAdminUpdateRequest(reqItem.userId, nextStatus, comment.trim());
      showNotice(
        nextStatus === 'approved'
          ? isUk
            ? `Доступ до Клубу надано для ${reqItem.displayName}.`
            : `Доступ в Клуб выдан для ${reqItem.displayName}.`
          : nextStatus === 'rejected'
            ? isUk
              ? `Запит від ${reqItem.displayName} відхилено / доступ закрито.`
              : `Запрос от ${reqItem.displayName} отклонён / доступ закрыт.`
            : isUk
              ? `Статус для ${reqItem.displayName} оновлено.`
              : `Статус для ${reqItem.displayName} обновлён.`,
      );
    } catch (err: unknown) {
      setAdminError(
        err instanceof Error
          ? err.message
          : isUk
            ? 'Помилка оновлення заявки.'
            : 'Ошибка обновления заявки.',
      );
    } finally {
      setRowBusyId(null);
    }
  };

  const handleAddLink = () => {
    const safeUrl = normalizeSafeClubUrl(newLinkUrl);
    if (!safeUrl) {
      setAdminError(
        isUk
          ? 'Введіть коректне посилання (https://…).'
          : 'Введите корректную ссылку (https://…).',
      );
      return;
    }
    if (matLinks.length >= CLUB_LIMITS.maxLinks) {
      setAdminError(
        isUk ? `Можна додати максимум ${CLUB_LIMITS.maxLinks} посилань.` : `Можно добавить максимум ${CLUB_LIMITS.maxLinks} ссылок.`,
      );
      return;
    }
    setAdminError(null);
    setMatLinks((prev) => [
      ...prev,
      { label: (newLinkLabel.trim() || safeUrl).slice(0, 120), url: safeUrl },
    ]);
    setNewLinkLabel('');
    setNewLinkUrl('');
  };

  const handleCoverUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadBusy('cover');
    setAdminError(null);
    try {
      const compressed = await compressImageFileToDataUrl(file);
      setMatCoverImage(compressed);
      setMatCoverUrlInput('');
    } catch (err) {
      setAdminError(err instanceof Error ? err.message : 'Помилка завантаження зображення.');
    } finally {
      setUploadBusy(null);
    }
  };

  const handleVideoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadBusy('video');
    setAdminError(null);
    try {
      const uploaded = await uploadClubMediaToServer(file, getUserIdToken);
      setMatVideoAssetId(uploaded.assetId);
      setSignedUrls((prev) => ({ ...prev, [uploaded.assetId]: uploaded.signedUrl }));
      setMatType((prev) => (prev === 'article' ? 'video' : prev));
      showNotice(isUk ? 'Відео завантажено до бібліотеки.' : 'Видео загружено в библиотеку.');
    } catch (err) {
      setAdminError(err instanceof Error ? err.message : 'Помилка завантаження відео.');
    } finally {
      setUploadBusy(null);
    }
  };

  const handleAttachmentsUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;
    if (matAttachments.length + files.length > CLUB_LIMITS.maxAttachments) {
      setAdminError(
        isUk
          ? `Максимум ${CLUB_LIMITS.maxAttachments} файлів на один матеріал.`
          : `Максимум ${CLUB_LIMITS.maxAttachments} файлов на один материал.`,
      );
      return;
    }
    setUploadBusy('files');
    setAdminError(null);
    try {
      for (const file of files) {
        const uploaded = await uploadClubMediaToServer(file, getUserIdToken);
        setMatAttachments((prev) => [
          ...prev,
          {
            name: uploaded.name,
            mimeType: uploaded.mimeType,
            size: uploaded.size,
            assetId: uploaded.assetId,
            dataUrl: '',
          },
        ]);
        setSignedUrls((prev) => ({ ...prev, [uploaded.assetId]: uploaded.signedUrl }));
      }
      showNotice(isUk ? 'Файли завантажено.' : 'Файлы загружены.');
    } catch (err) {
      setAdminError(err instanceof Error ? err.message : 'Помилка завантаження файлу.');
    } finally {
      setUploadBusy(null);
    }
  };

  const handleSaveMaterialSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!matTitle.trim() || !matSummary.trim() || !matDetails.trim()) return;

    const cleanVideoUrl = matVideoUrl.trim() ? normalizeSafeClubUrl(matVideoUrl) : '';
    if (matVideoUrl.trim() && !cleanVideoUrl) {
      setAdminError(
        isUk
          ? 'Введіть коректне посилання на відео (https://…).'
          : 'Введите корректную ссылку на видео (https://…).',
      );
      return;
    }

    const coverCandidate = matCoverUrlInput.trim()
      ? normalizeSafeClubUrl(matCoverUrlInput) || ''
      : matCoverImage;
    if (matCoverUrlInput.trim() && !coverCandidate) {
      setAdminError(
        isUk
          ? 'Введіть коректне посилання на обкладинку (https://…).'
          : 'Введите корректную ссылку на обложку (https://…).',
      );
      return;
    }

    setMatSaving(true);
    setAdminError(null);
    const payload: SaveClubMaterialPayload = {
      title: matTitle.trim(),
      type: matType,
      dateLabel: matDate.trim() || (isUk ? 'Актуальний матеріал' : 'Актуальный материал'),
      format: matFormat.trim() || t.typeLabels[matType],
      speaker: matSpeaker.trim(),
      summary: matSummary.trim(),
      details: matDetails.trim(),
      coverImage: coverCandidate,
      videoUrl: cleanVideoUrl || '',
      videoAssetId: matVideoAssetId,
      links: matLinks,
      attachments: matAttachments,
      slides: matSlides,
    };

    try {
      if (editingId) {
        await onAdminUpdateMaterial(editingId, payload);
        showNotice(isUk ? 'Матеріал оновлено.' : 'Материал обновлён.');
      } else {
        await onAdminAddMaterial(payload);
        showNotice(isUk ? 'Матеріал опубліковано в бібліотеці Клубу.' : 'Материал опубликован в библиотеке Клуба.');
      }
      resetMaterialForm();
      setShowAddForm(false);
    } catch (err: unknown) {
      setAdminError(
        err instanceof Error
          ? err.message
          : isUk
            ? 'Не вдалося зберегти матеріал.'
            : 'Не удалось сохранить материал.',
      );
    } finally {
      setMatSaving(false);
    }
  };

  const toggleSelectId = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleToggleSelectAllVisible = () => {
    if (filteredMaterials.length === 0) return;
    const allSelected = filteredMaterials.every((m) => selectedIds.has(m.id));
    if (allSelected) {
      setSelectedIds((prev) => {
        const next = new Set(prev);
        for (const m of filteredMaterials) next.delete(m.id);
        return next;
      });
    } else {
      setSelectedIds((prev) => {
        const next = new Set(prev);
        for (const m of filteredMaterials) next.add(m.id);
        return next;
      });
    }
  };

  const requestDeleteSingle = (item: ClubMaterialItem) => {
    if (!isAdmin) return;
    setConfirmDeleteItems([item]);
  };

  const requestDeleteSelected = () => {
    if (!isAdmin || selectedIds.size === 0) return;
    const targets = combinedMaterials.filter((item) => selectedIds.has(item.id));
    if (targets.length > 0) setConfirmDeleteItems(targets);
  };

  const requestDeleteAll = () => {
    if (!isAdmin || combinedMaterials.length === 0) return;
    setConfirmDeleteItems([...combinedMaterials]);
  };

  const executeConfirmedDelete = async () => {
    if (!isAdmin || !confirmDeleteItems || confirmDeleteItems.length === 0) return;
    setDeleteBusy(true);
    setAdminError(null);
    const targets = confirmDeleteItems;
    const customTargets = targets.filter((item) => item.isCustom);
    const starterIds = targets.filter((item) => !item.isCustom).map((item) => item.id);

    try {
      if (starterIds.length > 0) {
        const token = await getUserIdToken();
        if (!token) {
          throw new Error(
            isUk ? 'Потрібна авторизація адміністратора.' : 'Требуется авторизация администратора.',
          );
        }
        const resp = await fetch('/api/club/materials/starter/delete', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ ids: starterIds }),
        });
        const data = (await resp.json()) as { deletedStarterCount?: number; error?: string };
        if (!resp.ok) {
          throw new Error(
            data.error ||
              (isUk ? 'Не вдалося видалити стартові матеріали.' : 'Не удалось удалить стартовые материалы.'),
          );
        }
        const starterIdSet = new Set(starterIds);
        setStarterMaterials((prev) => prev.filter((item) => !starterIdSet.has(item.id)));
        if (typeof data.deletedStarterCount === 'number') {
          setDeletedStarterCount(data.deletedStarterCount);
        }
      }

      for (const item of customTargets) {
        await onAdminDeleteMaterial(item.id);
      }

      const deletedSet = new Set(targets.map((tItem) => tItem.id));
      if (activeReaderItem && deletedSet.has(activeReaderItem.id)) {
        setActiveReaderItem(null);
      }
      setSelectedIds((prev) => {
        const next = new Set(prev);
        for (const id of deletedSet) next.delete(id);
        return next;
      });
      setConfirmDeleteItems(null);
      showNotice(
        targets.length === 1
          ? isUk ? 'Матеріал видалено.' : 'Материал удалён.'
          : isUk
            ? `Видалено матеріалів: ${targets.length}.`
            : `Удалено материалов: ${targets.length}.`,
      );
    } catch (err) {
      setAdminError(
        err instanceof Error
          ? err.message
          : isUk ? 'Помилка видалення матеріалів.' : 'Ошибка удаления материалов.',
      );
    } finally {
      setDeleteBusy(false);
    }
  };

  const handleRestoreStarters = async () => {
    if (!isAdmin) return;
    setDeleteBusy(true);
    setAdminError(null);
    try {
      const token = await getUserIdToken();
      if (!token) throw new Error(isUk ? 'Потрібна авторизація.' : 'Требуется авторизация.');
      const resp = await fetch('/api/club/materials/starter/restore', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!resp.ok) {
        throw new Error(
          isUk ? 'Не вдалося відновити стартові матеріали.' : 'Не удалось восстановить стартовые материалы.',
        );
      }
      const reloadResp = await fetch(`/api/club/materials?lang=${lang}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (reloadResp.ok) {
        const data = (await reloadResp.json()) as {
          materials?: ClubMaterialItem[];
          deletedStarterCount?: number;
        };
        setStarterMaterials(Array.isArray(data.materials) ? data.materials : []);
        setDeletedStarterCount(
          typeof data.deletedStarterCount === 'number' ? data.deletedStarterCount : 0,
        );
      }
      showNotice(
        isUk ? 'Стартові матеріали відновлено.' : 'Стартовые материалы восстановлены.',
      );
    } catch (err) {
      setAdminError(err instanceof Error ? err.message : 'Помилка відновлення.');
    } finally {
      setDeleteBusy(false);
    }
  };

  const handleDeleteMaterial = async (id: string) => {
    const found = combinedMaterials.find((item) => item.id === id);
    if (found) requestDeleteSingle(found);
  };

  const handleCopyCard = async (item: ClubMaterialItem) => {
    try {
      await navigator.clipboard.writeText(buildMaterialCopyText(item));
      setCopiedCardId(item.id);
      setTimeout(() => setCopiedCardId(null), 2000);
    } catch {
      // ignore
    }
  };

  // AI Studio callback handlers
  const handleAIInsertArticle = (draft: GeneratedArticleDraft) => {
    setMatTitle(draft.title);
    setMatSummary(draft.summary);
    setMatFormat(draft.format);
    setMatDetails(draft.bodyMarkdown);
    setMatType('article');
    setShowAddForm(true);
    showNotice(isUk ? 'Чернетку статті вставлено у форму.' : 'Черновик статьи вставлен в форму.');
  };

  const handleAIUseCoverImage = (coverDataUrl: string, attachment: ClubAttachment, signedUrl: string) => {
    setMatCoverImage(coverDataUrl);
    setMatCoverUrlInput('');
    setSignedUrls((prev) => ({ ...prev, [attachment.assetId]: signedUrl }));
    setMatAttachments((prev) => {
      if (prev.length >= CLUB_LIMITS.maxAttachments || prev.some((a) => a.assetId === attachment.assetId)) {
        return prev;
      }
      return [...prev, attachment];
    });
    setShowAddForm(true);
    showNotice(isUk ? 'Обкладинку додано до форми.' : 'Обложка добавлена в форму.');
  };

  const handleAIInsertPresentation = (title: string, summary: string, slides: ClubSlide[]) => {
    if (!matTitle.trim()) setMatTitle(title);
    if (!matSummary.trim()) setMatSummary(summary);
    if (!matDetails.trim()) {
      setMatDetails(
        slides
          .map((s, i) => `### ${i + 1}. ${s.title}\n${s.bullets.map((b) => `- ${b}`).join('\n')}`)
          .join('\n\n'),
      );
    }
    setMatSlides(slides);
    setMatType('presentation');
    setShowAddForm(true);
    showNotice(isUk ? 'Презентацію додано до форми.' : 'Презентация добавлена в форму.');
  };

  const handleAIAttachVideo = (videoAssetId: string, signedUrl: string, attachment: ClubAttachment) => {
    setMatVideoAssetId(videoAssetId);
    setSignedUrls((prev) => ({ ...prev, [videoAssetId]: signedUrl }));
    setMatAttachments((prev) => {
      if (prev.length >= CLUB_LIMITS.maxAttachments || prev.some((a) => a.assetId === attachment.assetId)) {
        return prev;
      }
      return [...prev, attachment];
    });
    setMatType((prev) => (prev === 'article' ? 'video' : prev));
    setShowAddForm(true);
    showNotice(isUk ? 'Відео прикріплено до матеріалу.' : 'Видео прикреплено к материалу.');
  };

  const statusLabel = (status: ClubStatus) => {
    if (status === 'pending') return isUk ? 'Очікує підтвердження' : 'Ожидает подтверждения';
    if (status === 'approved') return isUk ? 'Доступ надано' : 'Доступ выдан';
    return isUk ? 'Відхилено' : 'Отклонено';
  };

  if (authLoading) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-16 text-center text-sm text-[#4E6358]">
        {isUk ? 'Перевірка доступу до Клубу…' : 'Проверка доступа к Клубу…'}
      </div>
    );
  }

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-10 pb-16 space-y-8">
      {/* Header */}
      <div className="max-w-3xl space-y-2">
        <p className="text-xs text-[#4E6358]">{t.kicker}</p>
        <h1 className="font-display text-3xl sm:text-5xl font-semibold text-[#15241D] leading-tight">
          {t.title}
        </h1>
        <p className="text-sm sm:text-base text-[#3F5449] leading-relaxed">{t.sub}</p>
      </div>

      {/* Congratulatory approval notice inside Club view */}
      {!isAdmin && membership?.status === 'approved' && !membership.approvedNoticeSeen && (
        <div className="bg-[#ECF6EF] border border-[#BBD8C5] rounded-2xl px-5 py-4 flex items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="w-5 h-5 text-[#1E4D38] shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-semibold text-[#15241D]">
                {isUk
                  ? 'Вітаємо! Доступ до Клубу Здорових і Багатих надано!'
                  : 'Поздравляем! Доступ в Клуб Здоровых и Богатых выдан!'}
              </p>
              {membership.adminComment && (
                <p className="text-xs text-[#2B4337] mt-1">
                  {isUk ? 'Коментар адміністратора:' : 'Комментарий администратора:'}{' '}
                  {membership.adminComment}
                </p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={() => void onMarkNoticeSeen()}
            aria-label={isUk ? 'Закрити сповіщення' : 'Закрыть уведомление'}
            className="p-1.5 text-[#3F5449] hover:text-[#15241D] rounded-lg shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* GUEST VIEW — Unified Google Sign-In */}
      {!isSignedIn && (
        <div className="grid lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7 bg-white border border-[#D7E2D9] rounded-2xl p-6 sm:p-8 space-y-5">
            <div className="flex items-center gap-2.5 text-[#1E4D38]">
              <Lock className="w-5 h-5" />
              <h2 className="font-sans text-lg font-semibold text-[#15241D]">
                {isUk
                  ? 'Один вхід через Google для навчання та Клубу'
                  : 'Один вход через Google для обучения и Клуба'}
              </h2>
            </div>
            <p className="text-sm text-[#4E6358] leading-relaxed">
              {isUk
                ? 'Не потрібно реєструватися двічі. Увійдіть один раз через Google: курс із 16 кроків та калькулятор доходу відкриються одразу, а зі свого кабінету ви зможете в один клік надіслати запит на вступ до Клубу Здорових і Багатих.'
                : 'Не нужно регистрироваться дважды. Войдите один раз через Google: курс из 16 шагов и калькулятор дохода откроются сразу, а из своего кабинета вы сможете в один клик отправить запрос на вступление в Клуб Здоровых и Богатых.'}
            </p>
            {authError && (
              <p className="text-xs text-[#7B1E1E] bg-[#FDF2F2] border border-[#F2CACA] rounded-lg px-3.5 py-2">
                {authError}
              </p>
            )}
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                disabled={authBusy}
                onClick={() => void handleGoogleSignIn()}
                className="px-6 py-2.5 text-sm font-medium text-white bg-[#1E4D38] rounded-lg hover:bg-[#163B2B] disabled:opacity-60 transition-colors"
              >
                {authBusy
                  ? isUk ? 'Виконується вхід…' : 'Выполняется вход…'
                  : isUk ? 'Увійти через Google' : 'Войти через Google'}
              </button>
              <button
                type="button"
                onClick={onOpenCabinet}
                className="px-4 py-2.5 text-sm font-medium text-[#1E4D38] border border-[#CFE0D4] rounded-lg hover:bg-[#F0F5F1] transition-colors"
              >
                {isUk ? 'Детальніше про безкоштовне навчання' : 'Подробнее о бесплатном обучении'}
              </button>
            </div>
          </div>

          <div className="lg:col-span-5 bg-[#163628] text-white rounded-2xl p-6 sm:p-8 space-y-4">
            <h3 className="font-display text-2xl font-semibold">
              {isUk ? 'Бібліотека Клубу' : 'Библиотека Клуба'}
            </h3>
            <ul className="space-y-3 text-sm text-[#DCE9DF] leading-relaxed">
              <li>— {isUk ? 'Авторські статті з ілюстраціями та активними посиланнями.' : 'Авторские статьи с иллюстрациями и активными ссылками.'}</li>
              <li>— {isUk ? 'Ексклюзивні відеоматеріали та записи практикумів.' : 'Эксклюзивные видеоматериалы и записи практикумов.'}</li>
              <li>— {isUk ? 'Презентації PPTX і документи для вільного скачування.' : 'Презентации PPTX и документы для свободного скачивания.'}</li>
              <li>— {isUk ? 'Щотижневі мастермайнди та сценарії зростання команди.' : 'Еженедельные мастермайнды и сценарии роста команды.'}</li>
            </ul>
          </div>
        </div>
      )}

      {/* SIGNED-IN BUT NOT YET APPROVED VIEW */}
      {isSignedIn && !hasAccess && (
        <div className="grid lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7 bg-white border border-[#D7E2D9] rounded-2xl p-6 sm:p-8 space-y-5">
            {membership?.status === 'pending' ? (
              <div className="space-y-4">
                <div className="flex items-center gap-2.5 text-[#8A5A12]">
                  <Clock className="w-5 h-5" />
                  <h2 className="font-sans text-lg font-semibold text-[#15241D]">
                    {isUk
                      ? 'Ваш запит очікує підтвердження адміністратора'
                      : 'Ваш запрос ожидает подтверждения администратора'}
                  </h2>
                </div>
                <p className="text-sm text-[#4E6358] leading-relaxed">
                  {isUk
                    ? 'Дякуємо! Заявку на вступ до Клубу Здорових і Багатих уже зареєстровано. Щойно адміністратор схвалить доступ, у вашому кабінеті та на верхній панелі з’явиться сповіщення.'
                    : 'Спасибо! Заявка на вступление в Клуб Здоровых и Богатых уже зарегистрирована. Как только администратор одобрит доступ, в вашем кабинете и в верхней панели появится уведомление.'}
                </p>
                {membership.note && (
                  <div className="p-4 bg-[#F7F9F7] border border-[#DCE6DE] rounded-xl text-sm text-[#2B4337]">
                    <p className="text-xs text-[#5A7064] mb-1">
                      {isUk ? 'Ваш коментар до заявки:' : 'Ваш комментарий к заявке:'}
                    </p>
                    <p>{membership.note}</p>
                  </div>
                )}
                <button
                  type="button"
                  onClick={onOpenCabinet}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#1E4D38] rounded-lg hover:bg-[#163B2B]"
                >
                  {isUk ? 'Перейти до безкоштовного навчання' : 'Перейти к бесплатному обучению'}
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <form onSubmit={(e) => void handleSubmitRequest(e)} className="space-y-4">
                <div className="flex items-center gap-2.5">
                  {membership?.status === 'rejected' ? (
                    <XCircle className="w-5 h-5 text-[#8E2A2A]" />
                  ) : (
                    <Users className="w-5 h-5 text-[#1E4D38]" />
                  )}
                  <h2 className="font-sans text-lg font-semibold text-[#15241D]">
                    {membership?.status === 'rejected'
                      ? isUk
                        ? 'Запит раніше було відхилено — можна подати повторно'
                        : 'Запрос ранее был отклонён — можно подать повторно'
                      : isUk
                        ? 'Подати запит на вступ до Клубу Здорових і Багатих'
                        : 'Подать запрос на вступление в Клуб Здоровых и Богатых'}
                  </h2>
                </div>
                {membership?.status === 'rejected' && membership.adminComment && (
                  <div className="p-3.5 bg-[#FDF4F4] border border-[#EBCACA] rounded-xl text-sm text-[#6E2323]">
                    <p className="text-xs font-medium mb-0.5">
                      {isUk ? 'Коментар адміністратора:' : 'Комментарий администратора:'}
                    </p>
                    <p>{membership.adminComment}</p>
                  </div>
                )}
                <textarea
                  rows={3}
                  maxLength={CLUB_LIMITS.note}
                  value={noteDraft}
                  onChange={(e) => setNoteDraft(e.target.value)}
                  placeholder={
                    isUk
                      ? 'Коротка нотатка для адміністратора (необов’язково)…'
                      : 'Короткая заметка для администратора (необязательно)…'
                  }
                  className="w-full px-3.5 py-2.5 text-sm border border-[#CBD8CE] rounded-xl"
                />
                {requestError && (
                  <p className="text-xs text-[#7B1E1E] bg-[#FDF2F2] border border-[#F2CACA] rounded-lg px-3.5 py-2">
                    {requestError}
                  </p>
                )}
                {requestSavedMsg && (
                  <p className="text-xs text-[#1E4D38] bg-[#EFF6F1] border border-[#C6DDD0] rounded-lg px-3.5 py-2">
                    {requestSavedMsg}
                  </p>
                )}
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="submit"
                    disabled={requestBusy}
                    className="px-6 py-2.5 text-sm font-medium text-white bg-[#1E4D38] rounded-lg hover:bg-[#163B2B] disabled:opacity-60"
                  >
                    {requestBusy
                      ? isUk ? 'Надсилання…' : 'Отправка…'
                      : isUk ? 'Запросити доступ до Клубу' : 'Запросить доступ в Клуб'}
                  </button>
                  <button
                    type="button"
                    onClick={onOpenCabinet}
                    className="px-4 py-2.5 text-sm font-medium text-[#1E4D38] border border-[#CFE0D4] rounded-lg hover:bg-[#F0F5F1]"
                  >
                    {isUk ? 'Повернутися в кабінет' : 'Вернуться в кабинет'}
                  </button>
                </div>
              </form>
            )}
          </div>

          <div className="lg:col-span-5 bg-[#F2F6F3] border border-[#DCE6DE] rounded-2xl p-6 space-y-4">
            <h3 className="font-sans text-base font-semibold text-[#15241D]">
              {isUk ? 'Поки ви чекаєте на схвалення' : 'Пока вы ждёте одобрения'}
            </h3>
            <p className="text-sm text-[#4E6358] leading-relaxed">
              {isUk
                ? 'Увесь базовий курс із 16 кроків, трекер ЛО/ГО, калькулятор доходу та звіти Excel/PDF доступні вам вільно в Особистому кабінеті партнера.'
                : 'Весь базовый курс из 16 шагов, трекер ЛО/ГО, калькулятор дохода и отчёты Excel/PDF доступны вам свободно в Личном кабинете партнёра.'}
            </p>
          </div>
        </div>
      )}

      {/* APPROVED MEMBER / ADMIN VIEW — EXCLUSIVE LIBRARY */}
      {hasAccess && (
        <div className="space-y-8">
          {/* Status bar + Admin buttons */}
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-4 border-b border-[#DCE6DE]">
            <div className="flex items-center gap-2 text-sm text-[#1E4D38] font-medium">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>
                {isAdmin
                  ? isUk
                    ? `Адміністратор · заявок: ${requestCounts.all} (очікують: ${requestCounts.pending}) · матеріалів: ${combinedMaterials.length}`
                    : `Администратор · заявок: ${requestCounts.all} (ожидают: ${requestCounts.pending}) · материалов: ${combinedMaterials.length}`
                  : `${t.unlockedText} ${combinedMaterials.length}`}
              </span>
            </div>
            {isAdmin && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowAIStudio((v) => !v)}
                  className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-medium rounded-lg border transition-colors ${
                    showAIStudio
                      ? 'bg-[#EFF6F1] border-[#1E4D38] text-[#1E4D38]'
                      : 'border-[#CFE0D4] text-[#1E4D38] hover:bg-[#EDF3EE]'
                  }`}
                >
                  <Sparkles className="w-4 h-4" />
                  {showAIStudio
                    ? isUk ? 'Сховати ШІ-помічник' : 'Скрыть ИИ-помощник'
                    : isUk ? 'ШІ-помічник' : 'ИИ-помощник'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (showAddForm && editingId) {
                      resetMaterialForm();
                    } else if (showAddForm) {
                      setShowAddForm(false);
                    } else {
                      resetMaterialForm();
                      setShowAddForm(true);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-medium text-white bg-[#1E4D38] rounded-lg hover:bg-[#163B2B] transition-colors"
                >
                  <Plus className="w-4 h-4" />
                  {showAddForm ? t.hideBtn : isUk ? 'Створити матеріал' : 'Создать материал'}
                </button>
              </div>
            )}
          </div>

          {adminNotice && (
            <div className="px-4 py-2.5 text-sm text-[#1E4D38] bg-[#EFF6F1] border border-[#C6DDD0] rounded-lg">
              {adminNotice}
            </div>
          )}
          {adminError && (
            <div className="px-4 py-2.5 text-sm text-[#7B1E1E] bg-[#FDF2F2] border border-[#F2CACA] rounded-lg">
              {adminError}
            </div>
          )}

          {/* ADMIN-ONLY AI CREATIVE STUDIO */}
          {isAdmin && showAIStudio && (
            <ClubAIAssistant
              lang={lang}
              getUserIdToken={getUserIdToken}
              onInsertArticle={handleAIInsertArticle}
              onUseCoverImage={handleAIUseCoverImage}
              onInsertPresentation={handleAIInsertPresentation}
              onAttachVideo={handleAIAttachVideo}
            />
          )}

          {/* ADMIN-ONLY CREATE / EDIT MATERIAL FORM */}
          {isAdmin && showAddForm && (
            <form
              onSubmit={(e) => void handleSaveMaterialSubmit(e)}
              className="bg-white border border-[#D7E2D9] rounded-2xl p-5 sm:p-6 space-y-5"
            >
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-sans text-lg font-semibold text-[#15241D]">
                  {editingId
                    ? isUk ? 'Редагувати матеріал бібліотеки' : 'Редактировать материал библиотеки'
                    : isUk ? 'Новий матеріал бібліотеки' : 'Новый материал библиотеки'}
                </h2>
                <button
                  type="button"
                  onClick={() => {
                    resetMaterialForm();
                    setShowAddForm(false);
                  }}
                  className="p-1.5 text-[#5A7064] hover:text-[#15241D] rounded-lg"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#3B5246] mb-1">
                    {isUk ? 'Назва матеріалу' : 'Название материала'}
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={CLUB_LIMITS.title}
                    value={matTitle}
                    onChange={(e) => setMatTitle(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-[#CBD8CE] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#3B5246] mb-1">
                    {isUk ? 'Тип матеріалу' : 'Тип материала'}
                  </label>
                  <select
                    value={matType}
                    onChange={(e) => setMatType(e.target.value as ClubMaterialType)}
                    className="w-full px-3 py-2 text-sm border border-[#CBD8CE] rounded-lg"
                  >
                    <option value="article">{t.typeLabels.article}</option>
                    <option value="video">{t.typeLabels.video}</option>
                    <option value="presentation">{t.typeLabels.presentation}</option>
                    <option value="playbook">{t.typeLabels.playbook}</option>
                    <option value="training">{t.typeLabels.training}</option>
                    <option value="event">{t.typeLabels.event}</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#3B5246] mb-1">
                    {isUk ? 'Дата / мітка часу' : 'Дата / метка времени'}
                  </label>
                  <input
                    type="text"
                    maxLength={CLUB_LIMITS.dateLabel}
                    value={matDate}
                    onChange={(e) => setMatDate(e.target.value)}
                    placeholder={isUk ? 'Наприклад: Грудень 2026' : 'Например: Декабрь 2026'}
                    className="w-full px-3 py-2 text-sm border border-[#CBD8CE] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#3B5246] mb-1">
                    {isUk ? 'Формат / автор' : 'Формат / автор'}
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      maxLength={CLUB_LIMITS.format}
                      value={matFormat}
                      onChange={(e) => setMatFormat(e.target.value)}
                      placeholder={isUk ? 'Стаття / PDF' : 'Статья / PDF'}
                      className="w-full px-3 py-2 text-sm border border-[#CBD8CE] rounded-lg"
                    />
                    <input
                      type="text"
                      maxLength={CLUB_LIMITS.speaker}
                      value={matSpeaker}
                      onChange={(e) => setMatSpeaker(e.target.value)}
                      placeholder={isUk ? 'Спікер' : 'Спикер'}
                      className="w-full px-3 py-2 text-sm border border-[#CBD8CE] rounded-lg"
                    />
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#3B5246] mb-1">
                  {isUk ? 'Короткий опис (на картці)' : 'Краткое описание (на карточке)'}
                </label>
                <textarea
                  rows={2}
                  required
                  maxLength={CLUB_LIMITS.summary}
                  value={matSummary}
                  onChange={(e) => setMatSummary(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-[#CBD8CE] rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#3B5246] mb-1">
                  {isUk ? 'Текст статті / програма (підтримує Markdown і посилання)' : 'Текст статьи / программа (поддерживает Markdown и ссылки)'}
                </label>
                <textarea
                  rows={6}
                  required
                  maxLength={CLUB_LIMITS.details}
                  value={matDetails}
                  onChange={(e) => setMatDetails(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-[#CBD8CE] rounded-lg font-mono"
                />
              </div>

              {/* Media Row: Cover Image + Video */}
              <div className="grid sm:grid-cols-2 gap-4 pt-2 border-t border-[#E7EFE9]">
                <div className="space-y-2">
                  <label className="block text-xs font-semibold text-[#15241D]">
                    {isUk ? 'Обкладинка / зображення' : 'Обложка / изображение'}
                  </label>
                  <input
                    type="url"
                    value={matCoverUrlInput}
                    onChange={(e) => {
                      setMatCoverUrlInput(e.target.value);
                      if (e.target.value.trim()) setMatCoverImage('');
                    }}
                    placeholder="https://… (URL)"
                    className="w-full px-3 py-2 text-xs border border-[#CBD8CE] rounded-lg"
                  />
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#1E4D38] border border-[#CFE0D4] rounded-lg hover:bg-[#EDF3EE] cursor-pointer">
                      {uploadBusy === 'cover' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ImageIcon className="w-3.5 h-3.5" />}
                      {isUk ? 'Завантажити фото' : 'Загрузить фото'}
                      <input
                        type="file"
                        accept={CLUB_IMAGE_ACCEPT_ATTR}
                        onChange={(e) => void handleCoverUpload(e)}
                        className="hidden"
                      />
                    </label>
                    {(matCoverImage || matCoverUrlInput) && (
                      <button
                        type="button"
                        onClick={() => {
                          setMatCoverImage('');
                          setMatCoverUrlInput('');
                        }}
                        className="text-xs text-[#8E2A2A] hover:underline"
                      >
                        {isUk ? 'Прибрати' : 'Убрать'}
                      </button>
                    )}
                  </div>
                  {(matCoverUrlInput.trim() || matCoverImage) && (
                    <img
                      src={matCoverUrlInput.trim() || matCoverImage}
                      alt="preview"
                      className="h-28 w-full object-cover rounded-lg border border-[#DCE6DE]"
                    />
                  )}
                </div>

                <div className="space-y-2">
                  <label className="block text-xs font-semibold text-[#15241D]">
                    {isUk ? 'Відео (YouTube, Vimeo або MP4)' : 'Видео (YouTube, Vimeo или MP4)'}
                  </label>
                  <input
                    type="url"
                    value={matVideoUrl}
                    onChange={(e) => setMatVideoUrl(e.target.value)}
                    placeholder="https://youtube.com/watch?v=…"
                    className="w-full px-3 py-2 text-xs border border-[#CBD8CE] rounded-lg"
                  />
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#1E4D38] border border-[#CFE0D4] rounded-lg hover:bg-[#EDF3EE] cursor-pointer">
                      {uploadBusy === 'video' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Film className="w-3.5 h-3.5" />}
                      {isUk ? 'Завантажити відео' : 'Загрузить видео'}
                      <input
                        type="file"
                        accept={CLUB_VIDEO_ACCEPT_ATTR}
                        onChange={(e) => void handleVideoUpload(e)}
                        className="hidden"
                      />
                    </label>
                    {matVideoAssetId && (
                      <span className="inline-flex items-center gap-1.5 text-xs text-[#1E4D38]">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        {isUk ? 'Відео прикріплено' : 'Видео прикреплено'}
                        <button
                          type="button"
                          onClick={() => setMatVideoAssetId('')}
                          className="text-[#8E2A2A] hover:underline ml-1"
                        >
                          ×
                        </button>
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* Active Links */}
              <div className="space-y-2.5 pt-2 border-t border-[#E7EFE9]">
                <label className="block text-xs font-semibold text-[#15241D]">
                  {isUk ? `Активні посилання (${matLinks.length}/${CLUB_LIMITS.maxLinks})` : `Активные ссылки (${matLinks.length}/${CLUB_LIMITS.maxLinks})`}
                </label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={newLinkLabel}
                    onChange={(e) => setNewLinkLabel(e.target.value)}
                    placeholder={isUk ? 'Підпис посилання' : 'Подпись ссылки'}
                    className="sm:w-1/3 px-3 py-2 text-xs border border-[#CBD8CE] rounded-lg"
                  />
                  <input
                    type="text"
                    value={newLinkUrl}
                    onChange={(e) => setNewLinkUrl(e.target.value)}
                    placeholder="https://…"
                    className="flex-1 px-3 py-2 text-xs border border-[#CBD8CE] rounded-lg"
                  />
                  <button
                    type="button"
                    onClick={handleAddLink}
                    className="px-3.5 py-2 text-xs font-medium text-[#1E4D38] border border-[#CFE0D4] rounded-lg hover:bg-[#EDF3EE] whitespace-nowrap"
                  >
                    + {isUk ? 'Додати' : 'Добавить'}
                  </button>
                </div>
                {matLinks.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {matLinks.map((lnk, idx) => (
                      <div
                        key={`${lnk.url}-${idx}`}
                        className="inline-flex items-center gap-1.5 px-3 py-1 bg-[#F7F9F7] border border-[#DCE6DE] rounded-lg text-xs text-[#2B4337]"
                      >
                        <Link2 className="w-3.5 h-3.5 text-[#1E4D38]" />
                        <span className="max-w-[200px] truncate">{lnk.label}</span>
                        <button
                          type="button"
                          onClick={() => setMatLinks((prev) => prev.filter((_, i) => i !== idx))}
                          className="text-[#8E2A2A] ml-1"
                        >
                          ×
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Files & Documents Upload */}
              <div className="space-y-2.5 pt-2 border-t border-[#E7EFE9]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-xs font-semibold text-[#15241D]">
                    {isUk
                      ? `Файли та документи (${matAttachments.length}/${CLUB_LIMITS.maxAttachments}, до 25 МБ)`
                      : `Файлы и документы (${matAttachments.length}/${CLUB_LIMITS.maxAttachments}, до 25 МБ)`}
                  </label>
                  <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#1E4D38] border border-[#CFE0D4] rounded-lg hover:bg-[#EDF3EE] cursor-pointer">
                    {uploadBusy === 'files' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                    {isUk ? 'Завантажити файл (PDF, DOCX, XLSX, PPTX, ZIP…)' : 'Загрузить файл (PDF, DOCX, XLSX, PPTX, ZIP…)'}
                    <input
                      type="file"
                      multiple
                      accept={CLUB_UPLOAD_ACCEPT_ATTR}
                      onChange={(e) => void handleAttachmentsUpload(e)}
                      className="hidden"
                    />
                  </label>
                </div>
                {matAttachments.length > 0 && (
                  <div className="grid sm:grid-cols-2 gap-2">
                    {matAttachments.map((att, idx) => (
                      <div
                        key={`${att.name}-${idx}`}
                        className="flex items-center justify-between gap-2 px-3 py-2 bg-[#F7F9F7] border border-[#DCE6DE] rounded-lg text-xs"
                      >
                        <div className="min-w-0">
                          <p className="font-medium text-[#15241D] truncate">{att.name}</p>
                          <p className="text-[#5A7064]">{formatClubFileSize(att.size)}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setMatAttachments((prev) => prev.filter((_, i) => i !== idx))}
                          className="p-1 text-[#8E2A2A] hover:bg-[#FDF4F4] rounded"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Attached Presentation Slides Indicator */}
              {matSlides.length > 0 && (
                <div className="flex items-center justify-between gap-3 p-3.5 bg-[#EFF6F1] border border-[#C6DDD0] rounded-xl text-xs sm:text-sm text-[#1E3B2C]">
                  <span className="inline-flex items-center gap-2 font-medium">
                    <Presentation className="w-4 h-4 text-[#1E4D38]" />
                    {isUk
                      ? `Прикріплено презентацію: ${matSlides.length} слайдів (доступно для перегляду та скачування PPTX)`
                      : `Прикреплена презентация: ${matSlides.length} слайдов (доступно для просмотра и скачивания PPTX)`}
                  </span>
                  <button
                    type="button"
                    onClick={() => setMatSlides([])}
                    className="text-xs text-[#8E2A2A] hover:underline shrink-0"
                  >
                    {isUk ? 'Видалити' : 'Удалить'}
                  </button>
                </div>
              )}

              <div className="flex items-center gap-3 pt-1">
                <button
                  type="submit"
                  disabled={matSaving || Boolean(uploadBusy)}
                  className="px-5 py-2 text-sm font-medium text-white bg-[#1E4D38] rounded-lg hover:bg-[#163B2B] disabled:opacity-60"
                >
                  {matSaving
                    ? isUk ? 'Збереження…' : 'Сохранение…'
                    : editingId
                      ? isUk ? 'Зберегти зміни' : 'Сохранить изменения'
                      : isUk ? 'Опублікувати матеріал' : 'Опубликовать материал'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    resetMaterialForm();
                    setShowAddForm(false);
                  }}
                  className="px-4 py-2 text-sm text-[#4E6358]"
                >
                  {t.cancelBtn}
                </button>
              </div>
            </form>
          )}

          {/* LIBRARY FILTER TABS & SEARCH */}
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1 p-1 bg-[#EDF2EE] rounded-lg w-fit">
              {(
                [
                  ['all', isUk ? 'Усі' : 'Все'],
                  ['article', isUk ? 'Статті' : 'Статьи'],
                  ['video', isUk ? 'Відео' : 'Видео'],
                  ['presentation', isUk ? 'Презентації' : 'Презентации'],
                  ['playbook', isUk ? 'Методички' : 'Методички'],
                  ['training', isUk ? 'Воркшопи' : 'Воркшопы'],
                  ['event', isUk ? 'Події' : 'События'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setLibraryFilter(key)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    libraryFilter === key
                      ? 'bg-white text-[#15241D] shadow-sm'
                      : 'text-[#4E6358] hover:text-[#15241D]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="relative w-full md:w-72">
              <Search className="w-4 h-4 text-[#5A7064] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={isUk ? 'Пошук у бібліотеці…' : 'Поиск в библиотеке…'}
                className="w-full pl-9 pr-3 py-2 text-xs sm:text-sm border border-[#CBD8CE] rounded-lg bg-white"
              />
            </div>
          </div>

          {/* ADMIN-ONLY BULK SELECTION & DELETE TOOLBAR */}
          {isAdmin && (combinedMaterials.length > 0 || deletedStarterCount > 0) && (
            <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 bg-[#F7F9F7] border border-[#DCE6DE] rounded-xl">
              <div className="flex flex-wrap items-center gap-3">
                {filteredMaterials.length > 0 && (
                  <label className="inline-flex items-center gap-2 text-xs sm:text-sm text-[#15241D] font-medium cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={
                        filteredMaterials.length > 0 &&
                        filteredMaterials.every((m) => selectedIds.has(m.id))
                      }
                      onChange={handleToggleSelectAllVisible}
                      className="w-4 h-4 accent-[#1E4D38] rounded cursor-pointer"
                    />
                    <span>
                      {filteredMaterials.every((m) => selectedIds.has(m.id))
                        ? isUk ? 'Зняти вибір' : 'Снять выбор'
                        : isUk ? 'Обрати всі' : 'Выбрать все'}
                    </span>
                  </label>
                )}
                {selectedIds.size > 0 && (
                  <span className="text-xs text-[#4E6358]">
                    {isUk ? `Відмічено: ${selectedIds.size}` : `Отмечено: ${selectedIds.size}`}
                  </span>
                )}
                {deletedStarterCount > 0 && (
                  <button
                    type="button"
                    disabled={deleteBusy}
                    onClick={() => void handleRestoreStarters()}
                    className="text-xs font-medium text-[#1E4D38] hover:underline disabled:opacity-50"
                  >
                    {isUk
                      ? `Відновити стартові (${deletedStarterCount})`
                      : `Восстановить стартовые (${deletedStarterCount})`}
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {selectedIds.size > 0 && (
                  <button
                    type="button"
                    disabled={deleteBusy}
                    onClick={requestDeleteSelected}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#8E2A2A] bg-white border border-[#EBCACA] rounded-lg hover:bg-[#FDF4F4] disabled:opacity-50"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    {isUk
                      ? `Видалити відмічені (${selectedIds.size})`
                      : `Удалить отмеченные (${selectedIds.size})`}
                  </button>
                )}
                {combinedMaterials.length > 0 && (
                  <button
                    type="button"
                    disabled={deleteBusy}
                    onClick={requestDeleteAll}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#8E2A2A] rounded-lg hover:bg-[#732020] disabled:opacity-50"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    {isUk ? 'Видалити всі' : 'Удалить все'}
                  </button>
                )}
              </div>
            </div>
          )}

          {/* MATERIALS LIBRARY GRID */}
          {materialsError && (
            <p className="text-sm text-[#7B1E1E] bg-[#FDF2F2] border border-[#F2CACA] rounded-xl px-4 py-3">
              {materialsError}
            </p>
          )}
          {materialsLoading && combinedMaterials.length === 0 ? (
            <p className="text-sm text-[#4E6358] py-8 text-center">
              {isUk ? 'Завантаження бібліотеки Клубу…' : 'Загрузка библиотеки Клуба…'}
            </p>
          ) : filteredMaterials.length === 0 ? (
            <div className="text-center py-10 bg-white border border-[#D7E2D9] rounded-2xl text-sm text-[#4E6358]">
              {isUk
                ? 'За вибраним фільтром матеріалів поки немає.'
                : 'По выбранному фильтру материалов пока нет.'}
            </div>
          ) : (
            <div className="grid md:grid-cols-2 gap-6">
              {filteredMaterials.map((item) => {
                const hasVideo = Boolean(item.videoUrl || item.videoAssetId);
                const slideCount = item.slides?.length || 0;
                const fileCount = item.attachments?.length || 0;
                const linkCount = item.links?.length || 0;
                return (
                  <article
                    key={item.id}
                    className="bg-white border border-[#D7E2D9] rounded-2xl overflow-hidden flex flex-col"
                  >
                    {item.coverImage && (
                      <button
                        type="button"
                        onClick={() => setActiveReaderItem(item)}
                        className="block w-full text-left overflow-hidden"
                      >
                        <img
                          src={item.coverImage}
                          alt={item.title}
                          className="w-full h-44 object-cover hover:scale-[1.02] transition-transform"
                        />
                      </button>
                    )}

                    <div className="p-6 flex-1 flex flex-col gap-3">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-2 min-w-0">
                          {isAdmin && (
                            <input
                              type="checkbox"
                              checked={selectedIds.has(item.id)}
                              onChange={() => toggleSelectId(item.id)}
                              aria-label={isUk ? `Відмітити «${item.title}»` : `Отметить «${item.title}»`}
                              className="w-4 h-4 accent-[#1E4D38] rounded cursor-pointer shrink-0"
                            />
                          )}
                          <p className="text-xs text-[#4E6358] truncate">
                            {t.typeLabels[item.type]} · {item.dateLabel}
                          </p>
                        </div>
                        {isAdmin && (
                          <div className="flex items-center gap-1 shrink-0">
                            {item.isCustom && (
                              <button
                                type="button"
                                onClick={() => openEditMaterial(item)}
                                aria-label={isUk ? 'Редагувати матеріал' : 'Редактировать материал'}
                                className="text-[#5A7064] hover:text-[#1E4D38] p-1"
                              >
                                <Pencil className="w-4 h-4" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => requestDeleteSingle(item)}
                              aria-label={isUk ? 'Видалити матеріал' : 'Удалить материал'}
                              className="text-[#6B7E74] hover:text-[#8E2A2A] p-1"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        )}
                      </div>

                      <h2 className="font-display text-2xl font-semibold text-[#15241D] leading-snug">
                        <button
                          type="button"
                          onClick={() => setActiveReaderItem(item)}
                          className="text-left hover:text-[#1E4D38] transition-colors"
                        >
                          {item.title}
                        </button>
                      </h2>

                      <p className="text-xs text-[#5A7064]">
                        {item.format}
                        {item.speaker ? ` · ${t.speakerPrefix} ${item.speaker}` : ''}
                      </p>

                      <p className="text-sm text-[#31473B] leading-relaxed line-clamp-3">
                        {item.summary}
                      </p>

                      {/* Quiet content indicators */}
                      {(hasVideo || slideCount > 0 || fileCount > 0 || linkCount > 0) && (
                        <div className="flex flex-wrap items-center gap-3 text-xs text-[#4E6358] pt-1">
                          {hasVideo && (
                            <span className="inline-flex items-center gap-1">
                              <Film className="w-3.5 h-3.5 text-[#1E4D38]" />
                              {isUk ? 'Відео' : 'Видео'}
                            </span>
                          )}
                          {slideCount > 0 && (
                            <span className="inline-flex items-center gap-1">
                              <Presentation className="w-3.5 h-3.5 text-[#1E4D38]" />
                              {slideCount} {isUk ? 'сл.' : 'сл.'}
                            </span>
                          )}
                          {fileCount > 0 && (
                            <span className="inline-flex items-center gap-1">
                              <FileText className="w-3.5 h-3.5 text-[#1E4D38]" />
                              {isUk ? 'Файли:' : 'Файлы:'} {fileCount}
                            </span>
                          )}
                          {linkCount > 0 && (
                            <span className="inline-flex items-center gap-1">
                              <Link2 className="w-3.5 h-3.5 text-[#1E4D38]" />
                              {isUk ? 'Посилання:' : 'Ссылки:'} {linkCount}
                            </span>
                          )}
                        </div>
                      )}

                      <div className="mt-auto pt-3 border-t border-[#E7EFE9] flex flex-wrap items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => setActiveReaderItem(item)}
                          className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs sm:text-sm font-medium text-white bg-[#1E4D38] rounded-lg hover:bg-[#163B2B] transition-colors"
                        >
                          <BookOpen className="w-4 h-4" />
                          {isUk ? 'Відкрити матеріал' : 'Открыть материал'}
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleCopyCard(item)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#1E4D38] border border-[#CFE0D4] rounded-lg hover:bg-[#EDF3EE]"
                        >
                          {copiedCardId === item.id ? (
                            <Check className="w-3.5 h-3.5" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                          {copiedCardId === item.id
                            ? isUk ? 'Скопійовано' : 'Скопировано'
                            : isUk ? 'Копіювати' : 'Копировать'}
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}

          {/* ADMIN REQUESTS APPROVAL PANEL */}
          {isAdmin && (
            <section className="bg-white border border-[#D7E2D9] rounded-2xl p-6 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div>
                  <h2 className="font-sans text-lg font-semibold text-[#15241D]">
                    {isUk ? 'Заявки на вступ до Клубу' : 'Заявки на вступление в Клуб'}
                  </h2>
                  <p className="text-xs text-[#4E6358] mt-0.5">
                    {isUk
                      ? 'Схвалення одразу відкриває партнеру бібліотеку Клубу та надсилає сповіщення в кабінет.'
                      : 'Одобрение сразу открывает партнёру библиотеку Клуба и отправляет уведомление в кабинет.'}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-1 p-1 bg-[#EDF2EE] rounded-lg w-fit">
                  {(
                    [
                      ['all', isUk ? 'Усі' : 'Все', requestCounts.all],
                      ['pending', isUk ? 'Очікують' : 'Ожидают', requestCounts.pending],
                      ['approved', isUk ? 'Схвалено' : 'Одобрено', requestCounts.approved],
                      ['rejected', isUk ? 'Відхилено' : 'Отклонено', requestCounts.rejected],
                    ] as const
                  ).map(([key, label, count]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setRequestFilter(key)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                        requestFilter === key
                          ? 'bg-white text-[#15241D] shadow-sm'
                          : 'text-[#4E6358] hover:text-[#15241D]'
                      }`}
                    >
                      {label} ({count})
                    </button>
                  ))}
                </div>
              </div>

              {filteredRequests.length === 0 ? (
                <p className="text-sm text-[#4E6358] py-4 text-center bg-[#F7F9F7] rounded-xl">
                  {isUk ? 'У цьому фільтрі поки немає заявок.' : 'В этом фильтре пока нет заявок.'}
                </p>
              ) : (
                <div className="divide-y divide-[#E7EFE9] border border-[#E7EFE9] rounded-xl">
                  {filteredRequests.map((reqItem) => {
                    const draftComment =
                      commentDrafts[reqItem.userId] !== undefined
                        ? commentDrafts[reqItem.userId]
                        : reqItem.adminComment;
                    const busy = rowBusyId === reqItem.userId;
                    return (
                      <div key={reqItem.userId} className="p-4 sm:p-5 space-y-3">
                        <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-2">
                          <div className="space-y-1 min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-sm font-semibold text-[#15241D]">
                                {reqItem.displayName}
                              </span>
                              <span className="text-xs text-[#5A7064]">{reqItem.email}</span>
                              {reqItem.city && (
                                <span className="text-xs text-[#5A7064]">· {reqItem.city}</span>
                              )}
                            </div>
                            {reqItem.note && (
                              <p className="text-xs text-[#2B4337] bg-[#F7F9F7] px-3 py-2 rounded-lg">
                                {reqItem.note}
                              </p>
                            )}
                          </div>
                          <span
                            className={`text-xs font-medium whitespace-nowrap shrink-0 px-2.5 py-1 rounded-md border ${
                              reqItem.status === 'approved'
                                ? 'text-[#1E4D38] bg-[#EFF6F1] border-[#C6DDD0]'
                                : reqItem.status === 'pending'
                                  ? 'text-[#8A5A12] bg-[#FCF7EC] border-[#EAD9B0]'
                                  : 'text-[#8E2A2A] bg-[#FDF4F4] border-[#EBCACA]'
                            }`}
                          >
                            {statusLabel(reqItem.status)}
                          </span>
                        </div>

                        <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
                          <input
                            type="text"
                            maxLength={CLUB_LIMITS.adminComment}
                            value={draftComment}
                            onChange={(e) =>
                              setCommentDrafts((prev) => ({
                                ...prev,
                                [reqItem.userId]: e.target.value,
                              }))
                            }
                            placeholder={
                              isUk
                                ? 'Коментар для партнера (необов’язково)…'
                                : 'Комментарий для партнёра (необязательно)…'
                            }
                            className="flex-1 px-3 py-2 text-xs border border-[#CBD8CE] rounded-lg"
                          />
                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            {reqItem.status !== 'approved' && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleAdminAction(reqItem, 'approved')}
                                className="px-3.5 py-2 text-xs font-medium text-white bg-[#1E4D38] rounded-lg hover:bg-[#163B2B] disabled:opacity-60"
                              >
                                {isUk ? 'Схвалити доступ' : 'Одобрить доступ'}
                              </button>
                            )}
                            {reqItem.status === 'approved' && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleAdminAction(reqItem, 'approved')}
                                className="px-3.5 py-2 text-xs font-medium text-[#1E4D38] border border-[#CFE0D4] rounded-lg hover:bg-[#F0F5F1] disabled:opacity-60"
                              >
                                {isUk ? 'Зберегти коментар' : 'Сохранить комментарий'}
                              </button>
                            )}
                            {reqItem.status !== 'rejected' && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleAdminAction(reqItem, 'rejected')}
                                className="px-3.5 py-2 text-xs font-medium text-[#8E2A2A] border border-[#EBCACA] rounded-lg hover:bg-[#FDF4F4] disabled:opacity-60"
                              >
                                {reqItem.status === 'approved'
                                  ? isUk ? 'Відкликати доступ' : 'Отозвать доступ'
                                  : isUk ? 'Відхилити' : 'Отклонить'}
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          )}
        </div>
      )}

      {/* FULL READER MODAL */}
      {activeReaderItem && (
        <ClubMaterialReaderModal
          lang={lang}
          item={activeReaderItem}
          typeLabel={t.typeLabels[activeReaderItem.type]}
          speakerPrefix={t.speakerPrefix}
          planWithAILabel={t.planWithAI}
          isAdmin={isAdmin}
          signedUrls={signedUrls}
          onClose={() => setActiveReaderItem(null)}
          onEdit={openEditMaterial}
          onDelete={(id) => void handleDeleteMaterial(id)}
          onAskMentor={onAskMentor}
        />
      )}
      {/* ADMIN-ONLY DELETE CONFIRMATION MODAL */}
      {isAdmin && confirmDeleteItems && confirmDeleteItems.length > 0 && (
        <div
          className="fixed inset-0 z-[60] bg-black/55 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => !deleteBusy && setConfirmDeleteItems(null)}
        >
          <div
            className="w-full max-w-md bg-white border border-[#D7E2D9] rounded-2xl p-6 space-y-4 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="font-sans text-lg font-semibold text-[#15241D]">
              {confirmDeleteItems.length === 1
                ? isUk ? 'Видалити цей матеріал?' : 'Удалить этот материал?'
                : confirmDeleteItems.length === combinedMaterials.length
                  ? isUk
                    ? `Видалити всі матеріали (${confirmDeleteItems.length})?`
                    : `Удалить все материалы (${confirmDeleteItems.length})?`
                  : isUk
                    ? `Видалити відмічені матеріали (${confirmDeleteItems.length})?`
                    : `Удалить отмеченные материалы (${confirmDeleteItems.length})?`}
            </h3>
            <p className="text-sm text-[#4E6358] leading-relaxed">
              {confirmDeleteItems.length === 1
                ? `«${confirmDeleteItems[0].title}»`
                : isUk
                  ? 'Ця дія видалить обрані матеріали з бібліотеки Клубу. Стартові матеріали за потреби можна буде відновити.'
                  : 'Это действие удалит выбранные материалы из библиотеки Клуба. Стартовые материалы при необходимости можно будет восстановить.'}
            </p>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={deleteBusy}
                onClick={() => setConfirmDeleteItems(null)}
                className="px-4 py-2 text-xs sm:text-sm font-medium text-[#4E6358] border border-[#D7E2D9] rounded-lg hover:bg-[#EDF3EE] disabled:opacity-50"
              >
                {t.cancelBtn}
              </button>
              <button
                type="button"
                disabled={deleteBusy}
                onClick={() => void executeConfirmedDelete()}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-medium text-white bg-[#8E2A2A] rounded-lg hover:bg-[#732020] disabled:opacity-60"
              >
                {deleteBusy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                {isUk ? 'Видалити' : 'Удалить'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
