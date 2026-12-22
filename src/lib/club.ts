import PptxGenJS from 'pptxgenjs';

export type ClubStatus = 'pending' | 'approved' | 'rejected';

export type ClubMaterialType =
  | 'article'
  | 'video'
  | 'presentation'
  | 'training'
  | 'event'
  | 'playbook';

export interface ClubLink {
  label: string;
  url: string;
}

export interface ClubAttachment {
  name: string;
  mimeType: string;
  size: number;
  assetId: string;
  dataUrl: string;
}

export interface ClubSlide {
  title: string;
  bullets: string[];
  speakerNotes?: string;
}

export interface ClubMembershipData {
  userId: string;
  displayName: string;
  email: string;
  city: string;
  note: string;
  status: ClubStatus;
  approvedNoticeSeen: boolean;
  adminComment: string;
  requestedAtMs?: number;
  updatedAtMs?: number;
}

export interface ClubMaterialItem {
  id: string;
  title: string;
  type: ClubMaterialType;
  dateLabel: string;
  format: string;
  speaker?: string;
  summary: string;
  details: string;
  coverImage?: string;
  videoUrl?: string;
  videoAssetId?: string;
  links?: ClubLink[];
  attachments?: ClubAttachment[];
  slides?: ClubSlide[];
  isCustom?: boolean;
  updatedAtMs?: number;
}

export interface SaveClubMaterialPayload {
  title: string;
  type: ClubMaterialType;
  dateLabel: string;
  format: string;
  speaker: string;
  summary: string;
  details: string;
  coverImage: string;
  videoUrl: string;
  videoAssetId: string;
  links: ClubLink[];
  attachments: ClubAttachment[];
  slides: ClubSlide[];
}

export const CLUB_LIMITS = {
  note: 600,
  adminComment: 400,
  title: 160,
  dateLabel: 100,
  format: 100,
  speaker: 120,
  summary: 400,
  details: 20000,
  maxLinks: 6,
  maxAttachments: 6,
  maxUploadBytes: 25 * 1024 * 1024, // 25 MB via server storage
  maxInlineBytes: 300 * 1024,
  maxSlides: 15,
  maxSlidesJson: 40000,
} as const;

export const CLUB_ALLOWED_UPLOAD_MIMES = new Set<string>([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'application/pdf',
  'text/plain',
  'text/markdown',
  'text/csv',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'video/mp4',
  'video/webm',
  'video/quicktime',
  'application/zip',
  'application/x-zip-compressed',
]);

export const CLUB_UPLOAD_ACCEPT_ATTR =
  '.jpg,.jpeg,.png,.webp,.gif,.pdf,.txt,.md,.csv,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.mp4,.webm,.mov,.zip';

export const CLUB_IMAGE_ACCEPT_ATTR = '.jpg,.jpeg,.png,.webp,.gif';
export const CLUB_VIDEO_ACCEPT_ATTR = '.mp4,.webm,.mov';

export function isClubMaterialType(raw: string): raw is ClubMaterialType {
  return (
    raw === 'article' ||
    raw === 'video' ||
    raw === 'presentation' ||
    raw === 'training' ||
    raw === 'event' ||
    raw === 'playbook'
  );
}

export function inferClubMimeType(file: File): string {
  if (file.type && CLUB_ALLOWED_UPLOAD_MIMES.has(file.type)) return file.type;
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.gif')) return 'image/gif';
  if (lower.endsWith('.pdf')) return 'application/pdf';
  if (lower.endsWith('.txt')) return 'text/plain';
  if (lower.endsWith('.md')) return 'text/markdown';
  if (lower.endsWith('.csv')) return 'text/csv';
  if (lower.endsWith('.doc')) return 'application/msword';
  if (lower.endsWith('.docx'))
    return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  if (lower.endsWith('.xls')) return 'application/vnd.ms-excel';
  if (lower.endsWith('.xlsx'))
    return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  if (lower.endsWith('.ppt')) return 'application/vnd.ms-powerpoint';
  if (lower.endsWith('.pptx'))
    return 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
  if (lower.endsWith('.mp4')) return 'video/mp4';
  if (lower.endsWith('.webm')) return 'video/webm';
  if (lower.endsWith('.mov')) return 'video/quicktime';
  if (lower.endsWith('.zip')) return 'application/zip';
  return '';
}

export function formatClubFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} Б`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(bytes < 10240 ? 1 : 0)} КБ`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} МБ`;
}

export function normalizeSafeClubUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  if (candidate.length < 8 || candidate.length > 500 || /\s/.test(candidate)) return null;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    if (!parsed.hostname || !parsed.hostname.includes('.')) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

export function parseYouTubeEmbedUrl(raw?: string): string | null {
  if (!raw) return null;
  try {
    const url = new URL(raw);
    const host = url.hostname.replace(/^www\./, '').toLowerCase();
    if (host === 'youtu.be') {
      const id = url.pathname.replace('/', '').trim();
      return /^[a-zA-Z0-9_-]{6,20}$/.test(id)
        ? `https://www.youtube.com/embed/${id}`
        : null;
    }
    if (host === 'youtube.com' || host === 'm.youtube.com') {
      if (url.pathname.startsWith('/embed/')) {
        const id = url.pathname.split('/')[2] || '';
        return /^[a-zA-Z0-9_-]{6,20}$/.test(id)
          ? `https://www.youtube.com/embed/${id}`
          : null;
      }
      if (url.pathname.startsWith('/shorts/')) {
        const id = url.pathname.split('/')[2] || '';
        return /^[a-zA-Z0-9_-]{6,20}$/.test(id)
          ? `https://www.youtube.com/embed/${id}`
          : null;
      }
      const v = url.searchParams.get('v') || '';
      return /^[a-zA-Z0-9_-]{6,20}$/.test(v)
        ? `https://www.youtube.com/embed/${v}`
        : null;
    }
  } catch {
    return null;
  }
  return null;
}

export function parseVimeoEmbedUrl(raw?: string): string | null {
  if (!raw) return null;
  try {
    const url = new URL(raw);
    const host = url.hostname.replace(/^www\./, '').toLowerCase();
    if (host === 'vimeo.com') {
      const id = url.pathname.replace(/^\/+/, '').split('/')[0];
      return /^\d{5,15}$/.test(id) ? `https://player.vimeo.com/video/${id}` : null;
    }
    if (host === 'player.vimeo.com' && url.pathname.startsWith('/video/')) {
      const id = url.pathname.split('/')[2] || '';
      return /^\d{5,15}$/.test(id) ? `https://player.vimeo.com/video/${id}` : null;
    }
  } catch {
    return null;
  }
  return null;
}

export function isDirectVideoUrl(raw?: string): boolean {
  if (!raw) return false;
  return /\.(mp4|webm|mov|m4v)(\?.*)?$/i.test(raw);
}

export function parseSlidesJson(raw?: string): ClubSlide[] {
  if (!raw || !raw.trim()) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const slides: ClubSlide[] = [];
    for (const item of parsed.slice(0, CLUB_LIMITS.maxSlides)) {
      if (!item || typeof item !== 'object') continue;
      const obj = item as Record<string, unknown>;
      const title = typeof obj.title === 'string' ? obj.title.trim().slice(0, 180) : '';
      const bullets = Array.isArray(obj.bullets)
        ? obj.bullets
            .filter((b): b is string => typeof b === 'string' && b.trim().length > 0)
            .map((b) => b.trim().slice(0, 320))
            .slice(0, 8)
        : [];
      const speakerNotes =
        typeof obj.speakerNotes === 'string' ? obj.speakerNotes.trim().slice(0, 1200) : undefined;
      if (title) {
        slides.push({ title, bullets, speakerNotes });
      }
    }
    return slides;
  } catch {
    return [];
  }
}

export function serializeSlidesJson(slides: ClubSlide[]): string {
  const clean = slides
    .slice(0, CLUB_LIMITS.maxSlides)
    .map((s) => ({
      title: s.title.trim().slice(0, 180),
      bullets: s.bullets.map((b) => b.trim().slice(0, 320)).filter(Boolean).slice(0, 8),
      ...(s.speakerNotes ? { speakerNotes: s.speakerNotes.trim().slice(0, 1200) } : {}),
    }))
    .filter((s) => s.title.length > 0);
  if (clean.length === 0) return '';
  const serialized = JSON.stringify(clean);
  return serialized.length <= CLUB_LIMITS.maxSlidesJson ? serialized : '';
}

export function fileToBase64Payload(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error(`Не вдалося прочитати файл «${file.name}».`));
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const idx = result.indexOf(';base64,');
      if (idx === -1) {
        reject(new Error(`Некоректний формат файлу «${file.name}».`));
        return;
      }
      resolve(result.slice(idx + 8));
    };
    reader.readAsDataURL(file);
  });
}

export function compressImageFileToDataUrl(file: File, maxDim = 1280, quality = 0.8): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Не вдалося прочитати зображення.'));
    reader.onload = () => {
      const src = typeof reader.result === 'string' ? reader.result : '';
      const img = new Image();
      img.onerror = () => reject(new Error('Некоректний формат зображення.'));
      img.onload = () => {
        let w = img.naturalWidth || img.width;
        let h = img.naturalHeight || img.height;
        if (w > maxDim || h > maxDim) {
          if (w >= h) {
            h = Math.round((h * maxDim) / w);
            w = maxDim;
          } else {
            w = Math.round((w * maxDim) / h);
            h = maxDim;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Не вдалося обробити зображення.'));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        let dataUrl = canvas.toDataURL('image/jpeg', quality);
        if (dataUrl.length > 430000) {
          dataUrl = canvas.toDataURL('image/jpeg', 0.62);
        }
        if (dataUrl.length > 430000) {
          reject(new Error('Зображення завелике навіть після стиснення. Оберіть файл меншого розміру.'));
          return;
        }
        resolve(dataUrl);
      };
      img.src = src;
    };
    reader.readAsDataURL(file);
  });
}

export function compressDataUrlForCover(srcDataUrl: string, maxDim = 1280): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onerror = () => reject(new Error('Не вдалося підготувати обкладинку.'));
    img.onload = () => {
      let w = img.naturalWidth || img.width;
      let h = img.naturalHeight || img.height;
      if (w > maxDim || h > maxDim) {
        if (w >= h) {
          h = Math.round((h * maxDim) / w);
          w = maxDim;
        } else {
          w = Math.round((w * maxDim) / h);
          h = maxDim;
        }
      }
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('Canvas недоступний.'));
        return;
      }
      ctx.drawImage(img, 0, 0, w, h);
      let out = canvas.toDataURL('image/jpeg', 0.8);
      if (out.length > 430000) out = canvas.toDataURL('image/jpeg', 0.6);
      if (out.length > 430000) out = canvas.toDataURL('image/jpeg', 0.45);
      resolve(out);
    };
    img.src = srcDataUrl;
  });
}

export function downloadClubAttachmentInline(att: ClubAttachment): void {
  if (!att.dataUrl || !att.dataUrl.includes(';base64,')) return;
  const idx = att.dataUrl.indexOf(';base64,');
  const b64 = att.dataUrl.slice(idx + 8);
  const bin = window.atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
  const blob = new Blob([bytes], { type: att.mimeType });
  const objectUrl = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = objectUrl;
  a.download = att.name.replace(/[\\/:*?"<>|]/g, '_');
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
}

export function downloadDataUrl(dataUrl: string, filename: string): void {
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = filename.replace(/[\\/:*?"<>|]/g, '_');
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

export async function uploadClubMediaToServer(
  file: File,
  getUserIdToken: () => Promise<string | null>,
): Promise<{ assetId: string; name: string; mimeType: string; size: number; signedUrl: string }> {
  const mimeType = inferClubMimeType(file);
  if (!mimeType || !CLUB_ALLOWED_UPLOAD_MIMES.has(mimeType)) {
    throw new Error(`Непідтримуваний тип файлу: ${file.name}`);
  }
  if (file.size <= 0 || file.size > CLUB_LIMITS.maxUploadBytes) {
    throw new Error(`Файл «${file.name}» перевищує ліміт 25 МБ.`);
  }
  const token = await getUserIdToken();
  if (!token) throw new Error('Потрібна авторизація адміністратора.');

  const base64Data = await fileToBase64Payload(file);
  const resp = await fetch('/api/club/media/upload', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      name: file.name.slice(0, 160),
      mimeType,
      base64Data,
    }),
  });
  const data = (await resp.json()) as {
    id?: string;
    name?: string;
    mimeType?: string;
    size?: number;
    signedUrl?: string;
    error?: string;
  };
  if (!resp.ok || !data.id || !data.signedUrl) {
    throw new Error(data.error || 'Не вдалося завантажити файл на сервер.');
  }
  return {
    assetId: data.id,
    name: data.name || file.name.slice(0, 160),
    mimeType: data.mimeType || mimeType,
    size: data.size || file.size,
    signedUrl: data.signedUrl,
  };
}

export function buildMaterialCopyText(item: ClubMaterialItem): string {
  const parts: string[] = [
    item.title,
    [item.dateLabel, item.format, item.speaker].filter(Boolean).join(' · '),
    '',
    item.summary,
    '',
    item.details,
  ];
  if (item.slides && item.slides.length > 0) {
    parts.push('', '--- Презентація ---');
    item.slides.forEach((s, idx) => {
      parts.push(`\nСлайд ${idx + 1}: ${s.title}`);
      s.bullets.forEach((b) => parts.push(`• ${b}`));
      if (s.speakerNotes) parts.push(`Примітки спікера: ${s.speakerNotes}`);
    });
  }
  if (item.videoUrl) {
    parts.push('', `Відео: ${item.videoUrl}`);
  }
  if (item.links && item.links.length > 0) {
    parts.push('', 'Посилання:');
    item.links.forEach((l) => parts.push(`- ${l.label}: ${l.url}`));
  }
  return parts.join('\n').trim();
}

export function buildSlidesCopyText(title: string, slides: ClubSlide[]): string {
  const lines: string[] = [title, ''];
  slides.forEach((s, idx) => {
    lines.push(`Слайд ${idx + 1}. ${s.title}`);
    s.bullets.forEach((b) => lines.push(`• ${b}`));
    if (s.speakerNotes) lines.push(`(Нотатки: ${s.speakerNotes})`);
    lines.push('');
  });
  return lines.join('\n').trim();
}

export async function exportPresentationPptx(
  title: string,
  summary: string,
  slides: ClubSlide[],
): Promise<void> {
  const pptx = new PptxGenJS();
  pptx.layout = 'LAYOUT_WIDE';
  pptx.title = title;
  pptx.author = 'Рослина Карпат — Клуб Здорових і Багатих';

  // Cover slide
  const cover = pptx.addSlide();
  cover.background = { color: '163628' };
  cover.addText('Клуб Здорових і Багатих · Рослина Карпат', {
    x: 0.7,
    y: 1.0,
    w: 11.8,
    h: 0.45,
    fontSize: 14,
    color: 'A7D1B7',
    fontFace: 'Arial',
  });
  cover.addText(title, {
    x: 0.7,
    y: 1.85,
    w: 11.8,
    h: 1.8,
    fontSize: 36,
    bold: true,
    color: 'FFFFFF',
    fontFace: 'Georgia',
    valign: 'top',
  });
  if (summary) {
    cover.addText(summary, {
      x: 0.7,
      y: 4.0,
      w: 10.8,
      h: 1.6,
      fontSize: 16,
      color: 'DCE9DF',
      fontFace: 'Arial',
      valign: 'top',
    });
  }

  // Content slides
  slides.forEach((s, idx) => {
    const slide = pptx.addSlide();
    slide.background = { color: 'F7F9F7' };
    slide.addShape('rect', {
      x: 0,
      y: 0,
      w: 13.33,
      h: 0.14,
      fill: { color: '1E4D38' },
      line: { type: 'none' },
    });
    slide.addText(`${idx + 1} / ${slides.length}`, {
      x: 11.5,
      y: 0.35,
      w: 1.2,
      h: 0.35,
      fontSize: 11,
      color: '5A7064',
      align: 'right',
      fontFace: 'Arial',
    });
    slide.addText(s.title, {
      x: 0.7,
      y: 0.55,
      w: 10.6,
      h: 0.9,
      fontSize: 26,
      bold: true,
      color: '15241D',
      fontFace: 'Georgia',
    });
    if (s.bullets.length > 0) {
      const bulletRuns = s.bullets.map((b) => ({
        text: b,
        options: { bullet: true, spaceAfter: 12 },
      }));
      slide.addText(bulletRuns, {
        x: 0.85,
        y: 1.75,
        w: 11.5,
        h: 4.6,
        fontSize: 18,
        color: '2B4337',
        fontFace: 'Arial',
        valign: 'top',
      });
    }
    if (s.speakerNotes) {
      slide.addNotes(s.speakerNotes);
    }
  });

  const safeName = title
    .replace(/[\\/:*?"<>|]/g, '_')
    .trim()
    .slice(0, 60) || 'presentation';
  await pptx.writeFile({ fileName: `${safeName}.pptx` });
}
