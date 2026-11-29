export type ListingUploadResult = {
  url: string;
  public_id: string;
  type: 'image' | 'video';
  /** JPEG first-frame poster for videos (R2 has no server-side thumbnails). */
  posterUrl?: string;
};

type SignatureResponse = {
  provider: 'cloudflare';
  resourceType: 'image' | 'video';
  uploadURL: string;
  /** Images: CF image id + public delivery URL. */
  id?: string;
  deliveryUrl?: string;
  /** Videos: presigned PUT target + public object URL. */
  method?: string;
  publicUrl?: string;
  key?: string;
};

async function requestSignature(
  file: { name: string; type: string; size: number },
  folder: string,
  signal?: AbortSignal
): Promise<SignatureResponse> {
  const sigRes = await fetch('/api/upload/signature', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      folder,
      fileName: file.name,
      mimeType: file.type || '',
      fileSize: file.size,
    }),
    signal,
  });

  let sigJson: (SignatureResponse & { error?: string }) | Record<string, unknown> = {};
  try {
    sigJson = (await sigRes.json()) as typeof sigJson;
  } catch {
    /* empty */
  }

  if (!sigRes.ok) {
    const err =
      typeof (sigJson as { error?: string }).error === 'string'
        ? (sigJson as { error: string }).error
        : 'Upload not allowed';
    throw new Error(err);
  }

  const sig = sigJson as SignatureResponse;
  if (sig.provider !== 'cloudflare' || !sig.uploadURL || !sig.resourceType) {
    throw new Error('Upload not configured');
  }
  return sig;
}

function xhrUpload(opts: {
  method: 'POST' | 'PUT';
  url: string;
  body: FormData | File;
  headers?: Record<string, string>;
  signal?: AbortSignal;
  onProgress?: (p: { loaded: number; total: number }) => void;
}): Promise<void> {
  return new Promise((resolve, reject) => {
    if (opts.signal?.aborted) {
      reject(new DOMException('Aborted', 'AbortError'));
      return;
    }
    const xhr = new XMLHttpRequest();
    const onAbort = () => xhr.abort();
    opts.signal?.addEventListener('abort', onAbort);

    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) opts.onProgress?.({ loaded: e.loaded, total: e.total });
    };
    xhr.onload = () => {
      opts.signal?.removeEventListener('abort', onAbort);
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve();
        return;
      }
      let cloudMsg = `HTTP ${xhr.status}`;
      try {
        const data = JSON.parse(xhr.responseText || '{}') as { errors?: { message?: string }[]; error?: { message?: string } };
        cloudMsg = data.errors?.[0]?.message || data.error?.message || cloudMsg;
      } catch {
        /* keep status message */
      }
      reject(new Error(cloudMsg));
    };
    xhr.onerror = () => {
      opts.signal?.removeEventListener('abort', onAbort);
      reject(new Error('Network error'));
    };
    xhr.onabort = () => {
      opts.signal?.removeEventListener('abort', onAbort);
      reject(new DOMException('Aborted', 'AbortError'));
    };

    xhr.open(opts.method, opts.url);
    for (const [k, v] of Object.entries(opts.headers || {})) xhr.setRequestHeader(k, v);
    xhr.send(opts.body);
  });
}

/**
 * Grab a JPEG first frame from a video File using a detached <video> + canvas.
 * Returns null when capture fails (unsupported codec, etc.) — upload continues.
 */
function captureVideoPoster(file: File): Promise<Blob | null> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';

    const timer = setTimeout(() => finish(null), 8000);
    const finish = (blob: Blob | null) => {
      clearTimeout(timer);
      URL.revokeObjectURL(url);
      resolve(blob);
    };

    video.onerror = () => finish(null);
    video.onloadeddata = () => {
      try {
        video.currentTime = Math.min(0.5, (video.duration || 1) / 2);
      } catch {
        /* seek to 0 */
      }
    };
    video.onseeked = () => {
      try {
        const w = video.videoWidth || 0;
        const h = video.videoHeight || 0;
        if (!w || !h) {
          finish(null);
          return;
        }
        const scale = Math.min(1, 1280 / w);
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(w * scale);
        canvas.height = Math.round(h * scale);
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          finish(null);
          return;
        }
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        canvas.toBlob((b) => finish(b), 'image/jpeg', 0.82);
      } catch {
        finish(null);
      }
    };
    video.src = url;
  });
}

async function uploadPosterBlob(
  blob: Blob,
  signal?: AbortSignal
): Promise<string | undefined> {
  try {
    const file = new File([blob], 'poster.jpg', { type: 'image/jpeg' });
    const sig = await requestSignature(file, 'listings/posters', signal);
    if (sig.resourceType !== 'image' || !sig.deliveryUrl) return undefined;
    const fd = new FormData();
    fd.append('file', file);
    await xhrUpload({ method: 'POST', url: sig.uploadURL, body: fd, signal });
    return sig.deliveryUrl;
  } catch {
    return undefined;
  }
}

/**
 * Listing photos/videos upload directly to Cloudflare (Images for photos, R2
 * presigned PUT for videos) using a server-issued one-time target. Avoids
 * ~4.5MB serverless request body limits (e.g. Vercel) while keeping auth +
 * size checks on `/api/upload/signature`.
 */
export function uploadListingMediaFile(
  file: File,
  options?: {
    onProgress?: (p: { loaded: number; total: number }) => void;
    signal?: AbortSignal;
    /** Media folder; default `listings`. */
    folder?: string;
  }
): Promise<ListingUploadResult> {
  return new Promise((resolve, reject) => {
    if (options?.signal?.aborted) {
      reject(new DOMException('Aborted', 'AbortError'));
      return;
    }

    const folder = options?.folder ?? 'listings';

    (async () => {
      const sig = await requestSignature(file, folder, options?.signal);

      if (sig.resourceType === 'image') {
        if (!sig.deliveryUrl || !sig.id) throw new Error('Upload not configured');
        const fd = new FormData();
        fd.append('file', file);
        await xhrUpload({
          method: 'POST',
          url: sig.uploadURL,
          body: fd,
          signal: options?.signal,
          onProgress: options?.onProgress,
        });
        return { url: sig.deliveryUrl, public_id: sig.id, type: 'image' as const };
      }

      if (!sig.publicUrl || !sig.key) throw new Error('Upload not configured');
      await xhrUpload({
        method: 'PUT',
        url: sig.uploadURL,
        body: file,
        headers: { 'Content-Type': file.type || 'application/octet-stream' },
        signal: options?.signal,
        onProgress: options?.onProgress,
      });

      const poster = await captureVideoPoster(file);
      const posterUrl = poster ? await uploadPosterBlob(poster, options?.signal) : undefined;
      return {
        url: sig.publicUrl,
        public_id: sig.key,
        type: 'video' as const,
        posterUrl,
      };
    })().then(resolve, (e) => {
      if (e instanceof DOMException && e.name === 'AbortError') {
        reject(e);
        return;
      }
      reject(e instanceof Error ? e : new Error('Upload failed'));
    });
  });
}
