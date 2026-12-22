export interface MessageAttachment {
  name: string;
  mimeType: string;
  size: number;
  dataUrl: string;
}

export interface SupportMessageData {
  id: string;
  userId: string;
  displayName: string;
  email: string;
  subject: string;
  message: string;
  links: string[];
  attachments: MessageAttachment[];
  status: 'open' | 'replied';
  adminReply: string;
  replyReadByUser: boolean;
  createdAtMs?: number;
  updatedAtMs?: number;
}

export interface AdminMessageData {
  id: string;
  title: string;
  body: string;
  scope: 'all' | 'direct';
  recipientId: string;
  recipientName: string;
  recipientEmail: string;
  links: string[];
  attachments: MessageAttachment[];
  senderId: string;
  senderEmail: string;
  createdAtMs?: number;
}

export interface RegisteredPartnerSummary {
  uid: string;
  displayName: string;
  email: string;
  city: string;
  rank: string;
}

export interface SendSupportMessagePayload {
  subject: string;
  message: string;
  links: string[];
  attachments: MessageAttachment[];
}

export interface SendAdminMessagePayload {
  title: string;
  body: string;
  mode: 'all' | 'selected';
  recipients: RegisteredPartnerSummary[];
  links: string[];
  attachments: MessageAttachment[];
}

export const MESSAGE_LIMITS = {
  subject: 160,
  body: 4000,
  maxLinks: 5,
  maxLinkLength: 500,
  maxAttachments: 2,
  maxFileBytes: 307200, // 300 KB raw per file (safe inside Firestore 1 MiB doc limit)
  maxCombinedBytes: 512000, // 500 KB raw total per message
} as const;

export const ALLOWED_ATTACHMENT_MIMES = new Set<string>([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'application/pdf',
  'text/plain',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
]);

export const ATTACHMENT_ACCEPT_ATTR =
  '.jpg,.jpeg,.png,.webp,.gif,.pdf,.txt,.doc,.docx,.xls,.xlsx';

export function normalizeSafeHttpUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  if (candidate.length < 8 || candidate.length > MESSAGE_LIMITS.maxLinkLength) return null;
  if (/\s/.test(candidate)) return null;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    if (!parsed.hostname || !parsed.hostname.includes('.')) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} Б`;
  return `${(bytes / 1024).toFixed(bytes < 10240 ? 1 : 0)} КБ`;
}

export function inferMimeTypeFromName(file: File): string {
  if (file.type && ALLOWED_ATTACHMENT_MIMES.has(file.type)) {
    return file.type;
  }
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.pdf')) return 'application/pdf';
  if (lower.endsWith('.txt')) return 'text/plain';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.gif')) return 'image/gif';
  if (lower.endsWith('.doc')) return 'application/msword';
  if (lower.endsWith('.docx'))
    return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  if (lower.endsWith('.xls')) return 'application/vnd.ms-excel';
  if (lower.endsWith('.xlsx'))
    return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  return '';
}

export function readFileAsSafeAttachment(file: File): Promise<MessageAttachment> {
  return new Promise((resolve, reject) => {
    const mimeType = inferMimeTypeFromName(file);
    if (!mimeType || !ALLOWED_ATTACHMENT_MIMES.has(mimeType)) {
      reject(new Error(`Непідтримуваний тип файлу: ${file.name}`));
      return;
    }
    if (file.size <= 0 || file.size > MESSAGE_LIMITS.maxFileBytes) {
      reject(new Error(`Файл «${file.name}» перевищує ліміт 300 КБ.`));
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error(`Не вдалося прочитати файл «${file.name}».`));
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const base64Idx = result.indexOf(';base64,');
      if (base64Idx === -1) {
        reject(new Error(`Некоректний формат файлу «${file.name}».`));
        return;
      }
      const b64Part = result.slice(base64Idx + 8);
      const cleanDataUrl = `data:${mimeType};base64,${b64Part}`;
      if (cleanDataUrl.length > 450000) {
        reject(new Error(`Файл «${file.name}» завеликий після кодування.`));
        return;
      }
      resolve({
        name: file.name.slice(0, 120),
        mimeType,
        size: file.size,
        dataUrl: cleanDataUrl,
      });
    };
    reader.readAsDataURL(file);
  });
}

export function downloadAttachmentSafely(att: MessageAttachment): void {
  if (!ALLOWED_ATTACHMENT_MIMES.has(att.mimeType)) return;
  const marker = ';base64,';
  const idx = att.dataUrl.indexOf(marker);
  if (idx === -1) return;
  const base64 = att.dataUrl.slice(idx + marker.length);
  const binary = window.atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  const blob = new Blob([bytes], { type: att.mimeType });
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = objectUrl;
  anchor.download = att.name.replace(/[\\/:*?"<>|]/g, '_');
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
}
