import { toBnDigits } from "./format";

export const MAX_PDF_BYTES = 4.2 * 1024 * 1024;
export const MAX_IMAGE_INPUT_BYTES = 20 * 1024 * 1024;
export const MAX_BATCH_BASE64_BYTES = 3.6 * 1024 * 1024;
export const MAX_FILES_PER_BATCH = 6;

export interface PreparedUploadFile {
  base64Data: string;
  mimeType: string;
  fileName: string;
  kind: "image" | "pdf";
}

const IMAGE_EXTENSIONS = new Set([
  "jpg",
  "jpeg",
  "png",
  "webp",
  "gif",
  "bmp",
  "heic",
  "heif",
]);

function getExtension(fileName: string): string {
  const parts = fileName.toLowerCase().split(".");
  return parts.length > 1 ? parts[parts.length - 1] : "";
}

export function getEffectiveMimeType(file: File): string {
  const raw = (file.type || "").toLowerCase();
  const ext = getExtension(file.name);
  if (raw === "application/pdf" || ext === "pdf") {
    return "application/pdf";
  }
  if (raw.startsWith("image/")) {
    return raw;
  }
  if (IMAGE_EXTENSIONS.has(ext)) {
    return ext === "jpg" ? "image/jpeg" : `image/${ext}`;
  }
  return raw;
}

export function getFileKind(file: File): "image" | "pdf" | null {
  const mime = getEffectiveMimeType(file);
  if (mime === "application/pdf") return "pdf";
  if (mime.startsWith("image/")) return "image";
  return null;
}

export function formatFileSizeBn(bytes: number): string {
  if (bytes < 1024) return `${toBnDigits(bytes)} B`;
  if (bytes < 1024 * 1024) {
    return `${toBnDigits(Math.max(1, Math.round(bytes / 1024)))} KB`;
  }
  const mb = (bytes / (1024 * 1024)).toFixed(1);
  return `${toBnDigits(mb)} MB`;
}

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result ?? "");
      const stripped = result.replace(/^data:[^;]+;base64,/, "");
      if (!stripped) {
        reject(new Error(`"${file.name}" ফাইলটি পড়া যায়নি।`));
        return;
      }
      resolve(stripped);
    };
    reader.onerror = () => reject(new Error(`"${file.name}" ফাইলটি পড়া যায়নি।`));
    reader.readAsDataURL(file);
  });
}

function compressImageToBase64(
  file: File,
  maxDim = 2000,
  quality = 0.85
): Promise<{ base64Data: string; mimeType: string } | null> {
  return new Promise((resolve) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          const scale = maxDim / Math.max(width, height);
          width = Math.round(width * scale);
          height = Math.round(height * scale);
        }

        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.fillStyle = "#FFFFFF";
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);

        const dataUrl = canvas.toDataURL("image/jpeg", quality);
        const base64Data = dataUrl.replace(/^data:[^;]+;base64,/, "");
        resolve(base64Data ? { base64Data, mimeType: "image/jpeg" } : null);
      } catch {
        resolve(null);
      } finally {
        URL.revokeObjectURL(objectUrl);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(null);
    };
    img.src = objectUrl;
  });
}

/**
 * Validates and prepares an image or PDF file for upload.
 * Adaptive compression ensures multi-image sets fit inside one combined request whenever possible.
 */
export async function prepareFileForUpload(
  file: File,
  totalImageCount = 1
): Promise<PreparedUploadFile> {
  const kind = getFileKind(file);
  if (!kind) {
    throw new Error(`"${file.name}" সমর্থিত ফাইল নয়। শুধুমাত্র ছবি বা PDF যোগ করো।`);
  }

  if (kind === "pdf") {
    if (file.size > MAX_PDF_BYTES) {
      throw new Error(
        `"${file.name}" PDF-টির সাইজ ${formatFileSizeBn(file.size)}। প্রতি PDF সর্বোচ্চ ৪.২ MB হতে পারবে।`
      );
    }
    const base64Data = await readFileAsBase64(file);
    return {
      base64Data,
      mimeType: "application/pdf",
      fileName: file.name,
      kind: "pdf",
    };
  }

  if (file.size > MAX_IMAGE_INPUT_BYTES) {
    throw new Error(`"${file.name}" ছবির সাইজ ২০ MB-এর কম হতে হবে।`);
  }

  const originalMime = getEffectiveMimeType(file) || "image/jpeg";
  const maxDim = totalImageCount >= 6 ? 1500 : totalImageCount >= 3 ? 1750 : 2000;
  const quality = totalImageCount >= 6 ? 0.78 : totalImageCount >= 3 ? 0.82 : 0.86;
  const compressThreshold = totalImageCount > 1 ? 260 * 1024 : 450 * 1024;

  if (file.size > compressThreshold) {
    const compressed = await compressImageToBase64(file, maxDim, quality);
    if (compressed && compressed.base64Data.length < file.size * 1.35) {
      return {
        base64Data: compressed.base64Data,
        mimeType: compressed.mimeType,
        fileName: file.name,
        kind: "image",
      };
    }
  }

  const base64Data = await readFileAsBase64(file);
  return {
    base64Data,
    mimeType: originalMime,
    fileName: file.name,
    kind: "image",
  };
}

/**
 * Splits prepared files into payload-safe batches for Netlify serverless requests.
 * Keeps up to 10 images in a single combined request as long as total base64 stays <= 4.2 MB.
 */
export function buildUploadBatches(items: PreparedUploadFile[]): PreparedUploadFile[][] {
  const totalBytes = items.reduce((sum, item) => sum + item.base64Data.length, 0);
  if (totalBytes <= 4.2 * 1024 * 1024 && items.length <= 10) {
    return items.length > 0 ? [items] : [];
  }

  const batches: PreparedUploadFile[][] = [];
  let current: PreparedUploadFile[] = [];
  let currentBytes = 0;

  for (const item of items) {
    const itemBytes = item.base64Data.length;
    const wouldOverflow =
      current.length >= MAX_FILES_PER_BATCH ||
      (current.length > 0 && currentBytes + itemBytes > MAX_BATCH_BASE64_BYTES);

    if (wouldOverflow) {
      batches.push(current);
      current = [];
      currentBytes = 0;
    }

    current.push(item);
    currentBytes += itemBytes;
  }

  if (current.length > 0) {
    batches.push(current);
  }

  return batches;
}
