'use client';

import { useRef, useState } from 'react';
import type { TrendImageLicense } from '@/models/Trend';

export type TrendImageAttributionFields = {
  imageCredit: string;
  imageSourceName: string;
  imageSourceUrl: string;
  imageLicense: TrendImageLicense | '';
  imageRightsConfirmed: boolean;
};

type TrendImageGenerationInput = {
  title: string;
  excerpt?: string;
  content?: string;
  category?: string;
};

type TrendImageUploadProps = {
  imageUrl: string;
  onImageUrlChange: (url: string) => void;
  attribution: TrendImageAttributionFields;
  onAttributionChange: (next: TrendImageAttributionFields) => void;
  disabled?: boolean;
  generationInput?: TrendImageGenerationInput;
};

const EMPTY_ATTR: TrendImageAttributionFields = {
  imageCredit: '',
  imageSourceName: '',
  imageSourceUrl: '',
  imageLicense: '',
  imageRightsConfirmed: false,
};

const AI_ATTR: TrendImageAttributionFields = {
  imageCredit: 'AI-generated image for Digit Properties editorial use',
  imageSourceName: 'Digit Properties',
  imageSourceUrl: '',
  imageLicense: 'ai_generated',
  imageRightsConfirmed: true,
};

function needsRightsAttestation(license: TrendImageLicense | ''): boolean {
  return license === 'uploaded' || license === 'licensed_third_party' || license === 'source_editorial';
}

/** Single image upload to Cloudinary (folder: trends). Use for trend post featured image. */
export function TrendImageUpload({
  imageUrl,
  onImageUrlChange,
  attribution,
  onAttributionChange,
  disabled,
  generationInput,
}: TrendImageUploadProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [uploadError, setUploadError] = useState('');

  function clearImage() {
    onImageUrlChange('');
    onAttributionChange(EMPTY_ATTR);
  }

  async function onFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadError('');
    setUploading(true);
    try {
      const form = new FormData();
      form.append('file', file);
      form.append('folder', 'trends');
      const res = await fetch('/api/upload', { method: 'POST', body: form });
      const data = await res.json();
      if (data.url) {
        onImageUrlChange(data.url);
        onAttributionChange({
          imageCredit: attribution.imageCredit || '',
          imageSourceName: attribution.imageSourceName || '',
          imageSourceUrl: attribution.imageSourceUrl || '',
          imageLicense: 'uploaded',
          imageRightsConfirmed: false,
        });
      } else {
        setUploadError(data.error || 'Upload failed');
      }
    } catch {
      setUploadError('Upload failed');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  }

  async function onGenerateImage() {
    const title = generationInput?.title?.trim() ?? '';
    const content = generationInput?.content?.trim() ?? '';
    if (title.length < 3 && !content) {
      setUploadError('Add a title or content first so AI can generate a relevant image.');
      return;
    }
    setUploadError('');
    setGenerating(true);
    try {
      const res = await fetch('/api/admin/trends/generate-image', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(generationInput ?? {}),
      });
      const data = await res.json();
      if (!res.ok) {
        setUploadError(data.error || 'Image generation failed');
        return;
      }
      if (data.url) {
        onImageUrlChange(data.url);
        onAttributionChange({
          imageCredit: data.imageCredit || AI_ATTR.imageCredit,
          imageSourceName: data.imageSourceName || AI_ATTR.imageSourceName,
          imageSourceUrl: data.imageSourceUrl || '',
          imageLicense: data.imageLicense || AI_ATTR.imageLicense,
          imageRightsConfirmed: true,
        });
      } else {
        setUploadError('Image generation failed');
      }
    } catch {
      setUploadError('Image generation failed');
    } finally {
      setGenerating(false);
    }
  }

  const isManagedMedia =
    imageUrl.includes('res.cloudinary.com') || imageUrl.includes('imagedelivery.net');
  const busy = disabled || uploading || generating;
  const needsManualCredit =
    Boolean(imageUrl) && attribution.imageLicense === 'uploaded' && !attribution.imageCredit.trim();
  const showRights = Boolean(imageUrl) && needsRightsAttestation(attribution.imageLicense);

  return (
    <div className="space-y-3">
      <label className="block text-sm font-medium text-gray-700">Featured image</label>
      <p className="text-xs text-gray-500">
        Use AI generation or Unsplash/licensed uploads only. Do not scrape or rehost third-party news
        photos — attribution alone is not a copyright license.
      </p>
      {imageUrl ? (
        <div className="flex flex-wrap items-start gap-4">
          <div className="relative h-32 w-48 overflow-hidden rounded-lg border border-gray-200 bg-gray-50">
            <img src={imageUrl} alt="Preview" className="h-full w-full object-cover" />
          </div>
          <div className="flex flex-col gap-2">
            <button
              type="button"
              onClick={clearImage}
              disabled={disabled}
              className="rounded border border-gray-300 bg-white px-3 py-1.5 text-sm text-gray-700 hover:bg-gray-50 disabled:opacity-50"
            >
              Remove image
            </button>
            {!disabled && (
              <>
                <button
                  type="button"
                  onClick={() => inputRef.current?.click()}
                  disabled={busy}
                  className="rounded border border-primary-300 bg-primary-50 px-3 py-1.5 text-sm text-primary-700 hover:bg-primary-100 disabled:opacity-50"
                >
                  {uploading ? 'Uploading…' : 'Replace image'}
                </button>
                <button
                  type="button"
                  onClick={onGenerateImage}
                  disabled={busy}
                  className="rounded border border-violet-300 bg-violet-50 px-3 py-1.5 text-sm text-violet-700 hover:bg-violet-100 disabled:opacity-50"
                >
                  {generating ? 'Generating…' : 'Regenerate with AI'}
                </button>
              </>
            )}
          </div>
          {!isManagedMedia && imageUrl && (
            <p className="text-xs text-amber-700">
              This URL is not from our media store. For uniform media, upload a new image above.
            </p>
          )}
        </div>
      ) : (
        <div>
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            disabled={busy}
            className="rounded-lg border-2 border-dashed border-gray-300 bg-gray-50 px-4 py-6 text-sm font-medium text-gray-600 hover:border-primary-400 hover:bg-primary-50/50 hover:text-primary-700 disabled:opacity-50"
          >
            {uploading ? 'Uploading…' : 'Upload image (JPEG, PNG, WebP — max 10MB)'}
          </button>
          <button
            type="button"
            onClick={onGenerateImage}
            disabled={busy}
            className="mt-3 rounded-lg border border-violet-300 bg-violet-50 px-4 py-3 text-sm font-medium text-violet-700 hover:bg-violet-100 disabled:opacity-50"
          >
            {generating ? 'Generating image…' : 'Auto-generate from post content'}
          </button>
        </div>
      )}

      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        onChange={onFileChange}
        className="hidden"
      />

      {imageUrl ? (
        <div className="grid gap-3 rounded-lg border border-gray-200 bg-gray-50 p-3 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label className="block text-sm font-medium text-gray-700">Photo credit *</label>
            <input
              type="text"
              value={attribution.imageCredit}
              onChange={(e) => onAttributionChange({ ...attribution, imageCredit: e.target.value })}
              disabled={disabled}
              required
              className="input mt-1 w-full"
              placeholder="e.g. Photo by Jane Doe on Unsplash · or Licensed from …"
            />
            {needsManualCredit ? (
              <p className="mt-1 text-xs text-amber-700">Add a credit line before publishing uploaded images.</p>
            ) : null}
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700">Source name</label>
            <input
              type="text"
              value={attribution.imageSourceName}
              onChange={(e) => onAttributionChange({ ...attribution, imageSourceName: e.target.value })}
              disabled={disabled}
              className="input mt-1 w-full"
              placeholder="Unsplash, Digit Properties, rights holder…"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700">Source URL</label>
            <input
              type="url"
              value={attribution.imageSourceUrl}
              onChange={(e) => onAttributionChange({ ...attribution, imageSourceUrl: e.target.value })}
              disabled={disabled}
              className="input mt-1 w-full"
              placeholder="https://unsplash.com/photos/… or license page"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-sm font-medium text-gray-700">License type *</label>
            <select
              value={attribution.imageLicense}
              onChange={(e) => {
                const next = e.target.value as TrendImageLicense | '';
                onAttributionChange({
                  ...attribution,
                  imageLicense: next,
                  imageRightsConfirmed: needsRightsAttestation(next)
                    ? attribution.imageRightsConfirmed
                    : true,
                });
              }}
              disabled={disabled}
              className="input mt-1 w-full max-w-md"
              required
            >
              <option value="">Not set</option>
              <option value="ai_generated">AI-generated (original)</option>
              <option value="unsplash">Unsplash License</option>
              <option value="uploaded">Uploaded (owned / licensed)</option>
              <option value="licensed_third_party">Licensed third-party (permission required)</option>
              {attribution.imageLicense === 'source_editorial' ? (
                <option value="source_editorial">Legacy third-party (migrate if possible)</option>
              ) : null}
            </select>
          </div>
          {showRights ? (
            <label className="sm:col-span-2 flex items-start gap-2 text-sm text-gray-700">
              <input
                type="checkbox"
                className="mt-1"
                checked={attribution.imageRightsConfirmed}
                disabled={disabled}
                onChange={(e) =>
                  onAttributionChange({ ...attribution, imageRightsConfirmed: e.target.checked })
                }
              />
              <span>
                I confirm Digit Properties owns this image, has a written license/permission to publish
                it, or it is otherwise cleared for our use. Scraped news/OG photos are not allowed.
              </span>
            </label>
          ) : null}
        </div>
      ) : null}

      {uploadError && <p className="text-sm text-red-600">{uploadError}</p>}
    </div>
  );
}
