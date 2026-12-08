'use client';

import { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Check,
  Loader2,
  AlertCircle,
  Instagram,
  Facebook,
  Globe,
  Upload,
  ChevronDown,
  RotateCcw,
  Maximize2,
} from 'lucide-react';
import { Button } from './ui/button';
import { ProBadge } from './ui/pro-badge';
import { plainRichText } from './rich-text';
import { SavedBackgroundOptions, useSavedBackgrounds } from './saved-backgrounds';
import { days, getStatus, type Schedule, type WidgetType } from '@/lib/domain';
import { demoSchedule } from '@/lib/demo';
import { Periods } from './editors';
import { Widget } from './widget';
import { publishChanges, scopedSchedule, scopeLabels, type PublishScope } from '@/lib/publish-scope';
import {
  readSocialPresets,
  scaledSocialLogo,
  scaledSocialText,
  socialBackgrounds,
  socialCanvasFont,
  socialLogoSource,
  socialPalette,
  socialStyle,
  type SocialPreset,
  type SocialStyle,
} from '@/lib/social-presets';

const channels = [
  { id: 'instagram-post', platform: 'Instagram', format: 'post' },
  { id: 'instagram-story', platform: 'Instagram', format: 'story' },
  { id: 'facebook-post', platform: 'Facebook', format: 'post' },
  { id: 'facebook-story', platform: 'Facebook', format: 'story' },
] as const;
type Channel = (typeof channels)[number];
type Account = {
  id: string;
  name: string;
  instagramId: string | null;
  instagramName: string | null;
  instagramType: string | null;
};
type Design = SocialStyle & {
  title: string;
  message: string;
  caption: string;
  accountId: string;
};
type Outcome = {
  id: string;
  label: string;
  state: 'waiting' | 'working' | 'done' | 'error';
  detail: string;
};

export function socialPublishCopy(
  draft: Schedule,
  published: Schedule | null | undefined,
  scope: PublishScope,
  changes: ReturnType<typeof publishChanges>,
) {
  if (scope === 'announcements') {
    const announcement =
      draft.announcements.find((item) => {
        const previous = published?.announcements.find((candidate) => candidate.id === item.id);
        return JSON.stringify(previous) !== JSON.stringify(item);
      }) || draft.announcements.at(-1);
    if (announcement)
      return {
        title: announcement.title.trim() || `An update from ${draft.name}`,
        message: plainRichText(announcement.message),
      };
  }
  return {
    title: scope === 'hours' ? 'Our updated hours' : `An update from ${draft.name}`,
    message:
      changes
        .map((row) => `${row.label}: ${row.after || 'Removed'}`)
        .join('\n')
        .slice(0, 1500) || `Our ${scopeLabels[scope]} are up to date.`,
  };
}

async function api(path: string, body?: unknown) {
  const response = await fetch(
    path,
    body
      ? {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        }
      : { cache: 'no-store' },
  );
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Could not complete this update.');
  return data;
}

function loadArtworkImage(source: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    if (/^https?:/i.test(source)) image.crossOrigin = 'anonymous';
    image.onload = () => resolve(image);
    image.onerror = reject;
    image.src = source;
  });
}

async function drawArtwork(
  canvas: HTMLCanvasElement,
  design: Design,
  channel: Channel,
  schedule: Schedule,
) {
  canvas.width = 1080;
  canvas.height = channel.format === 'story' ? 1920 : 1080;
  const ctx = canvas.getContext('2d')!;
  const palette = socialPalette(design);
  ctx.fillStyle = palette.background;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  const backgroundSource =
    design.background === 'custom'
      ? design.customImage
      : socialBackgrounds.includes(design.background as (typeof socialBackgrounds)[number])
        ? `/social-backgrounds/${design.background}.svg`
        : '';
  if (backgroundSource) {
    const image = await loadArtworkImage(backgroundSource);
    const scale = Math.max(canvas.width / image.width, canvas.height / image.height);
    ctx.drawImage(
      image,
      (canvas.width - image.width * scale) / 2,
      (canvas.height - image.height * scale) / 2,
      image.width * scale,
      image.height * scale,
    );
    ctx.fillStyle = palette.dark ? 'rgba(24,43,39,.65)' : 'rgba(250,245,235,.32)';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  if (design.showFrame) {
    ctx.strokeStyle = palette.frame;
    ctx.lineWidth = 2;
    ctx.strokeRect(48, 48, canvas.width - 96, canvas.height - 96);
  }
  ctx.fillStyle = design.fontColour || palette.ink;
  ctx.textBaseline = 'top';
  const align = design.alignment ?? 'left';
  ctx.textAlign = align;
  const write = (
    text: string,
    y: number,
    size: number,
    maxHeight: number,
    bold = false,
    x = 108,
  ) => {
    const width = 972 - x;
    const anchor = x + (align === 'center' ? width / 2 : align === 'right' ? width : 0);
    let lines: string[] = [];
    do {
      ctx.font = socialCanvasFont(design.font, size, bold);
      lines = [];
      for (const paragraph of text.split('\n')) {
        let line = '';
        for (const char of paragraph) {
          if (ctx.measureText(line + char).width > width) {
            lines.push(line);
            line = '';
          }
          line += char;
        }
        lines.push(line);
      }
      if (lines.length * size * 1.4 <= maxHeight) break;
      size -= 2;
    } while (size > 12);
    lines.forEach((line, i) => ctx.fillText(line, anchor, y + i * size * 1.4, width));
  };
  const header = [
    design.showBusinessName !== false ? schedule.name : '',
    design.showHeaderText ? design.headerText || '' : '',
  ]
    .filter(Boolean)
    .join(' · ');
  let headerX = 108;
  const logoSource = socialLogoSource(schedule, design.businessLogoVariant);
  if (design.showBusinessLogo && logoSource) {
    const logo = await loadArtworkImage(logoSource);
    const size = scaledSocialLogo(64, design.logoSize);
    const scale = Math.min(size / logo.width, size / logo.height);
    const width = logo.width * scale;
    const height = logo.height * scale;
    ctx.drawImage(logo, 108 + (size - width) / 2, 90 + (64 - height) / 2, width, height);
    headerX += size + 24;
  }
  if (header) write(header, 100, 30, 90, false, headerX);
  write(design.title, 240, scaledSocialText(76, design.titleSize), 240, true);
  write(design.message, 520, scaledSocialText(38, design.bodySize), canvas.height - 670);
  if (design.showFooter !== false && design.footer)
    write(design.footer, canvas.height - 100, 24, 60);
}

function Artwork({
  design,
  channel,
  schedule,
}: {
  design: Design;
  channel: Channel;
  schedule: Schedule;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (ref.current) void drawArtwork(ref.current, design, channel, schedule);
  }, [design, channel, schedule]);
  return (
    <canvas
      ref={ref}
      className="wizard-artwork"
      aria-label={`${channel.platform} ${channel.format} preview: ${design.title}`}
    />
  );
}

function LegacyPublishWizard({
  draft,
  published,
  scope,
  locationId,
  demo,
  readonly,
  paid = false,
  google,
  googleLocationId,
  onSaveDraft,
  onPublish,
  onClose,
  onBusy,
  error,
  onResetWidget,
}: {
  draft: Schedule;
  published?: Schedule | null;
  scope: PublishScope;
  locationId: string;
  demo: boolean;
  readonly: boolean;
  paid?: boolean;
  google: boolean;
  googleLocationId?: string;
  onSaveDraft: (draft?: Schedule) => Promise<void>;
  onPublish: (google: boolean) => Promise<void>;
  onClose: () => void;
  onBusy: (busy: boolean) => void;
  error?: string;
  onResetWidget?: () => void;
}) {
  const [step, setStep] = useState(0);
  const [website, setWebsite] = useState(true);
  const [includeGoogle, setIncludeGoogle] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [canPublish, setCanPublish] = useState(false);
  const [accountError, setAccountError] = useState('');
  const [loading, setLoading] = useState(!demo);
  const [outcomes, setOutcomes] = useState<Outcome[] | null>(null);
  const [running, setRunning] = useState(false);
  const [savingDraft, setSavingDraft] = useState(false);
  const [presets, setPresets] = useState<SocialPreset[]>([]);
  const [selectedPreset, setSelectedPreset] = useState('');
  const [uploading, setUploading] = useState(false);
  const [designNotice, setDesignNotice] = useState('');
  const {
    images: savedBackgrounds,
    loading: loadingBackgrounds,
    save: saveBackground,
    remove: removeBackground,
  } = useSavedBackgrounds(locationId, demo);
  const inFlight = useRef(false);
  const section = useRef<HTMLElement>(null);
  const backgroundUpload = useRef<HTMLInputElement>(null);
  const showingOutcomes = outcomes !== null;
  useEffect(() => {
    section.current?.closest('dialog')?.scrollTo({ top: 0 });
    section.current?.querySelector<HTMLElement>('.wizard-page h3')?.focus({ preventScroll: true });
  }, [step, showingOutcomes]);
  const changes = publishChanges(draft, published, scope);
  const initialCopy = socialPublishCopy(draft, published, scope, changes);
  const [designs, setDesigns] = useState<Record<string, Design>>(() =>
    Object.fromEntries(
      channels.map((channel) => [
        channel.id,
        {
          ...initialCopy,
          headerText: '',
          showHeaderText: false,
          showBusinessName: true,
          showBusinessLogo: false,
          footer: draft.website || 'Plan your next visit.',
          theme: 'accent',
          accent: '#234d43',
          caption: '',
          accountId: '',
        },
      ]),
    ),
  );
  useEffect(() => setPresets(readSocialPresets(locationId)), [locationId]);
  useEffect(() => {
    if (demo) return;
    let cancelled = false;
    api(`/api/social/accounts?id=${locationId}`)
      .then((data) => {
        if (!cancelled) {
          setAccounts(data.accounts);
          setCanPublish(data.canPublish);
        }
      })
      .catch((error) => {
        if (!cancelled) setAccountError(error.message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [demo, locationId]);
  const eligible = (channel: Channel) =>
    accounts.filter(
      (account) =>
        channel.platform === 'Facebook' ||
        (account.instagramId &&
          (channel.format !== 'story' || account.instagramType !== 'MEDIA_CREATOR')),
    );
  const chosen = channels.filter((channel) => selected.includes(channel.id));
  const current = chosen[step - 2];
  const lastStep = 2 + chosen.length;
  const update = (id: string, patch: Partial<Design>) =>
    setDesigns((value) => ({ ...value, [id]: { ...value[id], ...patch } }));
  async function uploadBackground(id: string, asset?: File) {
    if (!asset || !paid || uploading) return;
    if (savedBackgrounds.length >= 5) {
      setDesignNotice('Background limit reached. Delete one before uploading another.');
      return;
    }
    if (
      !['image/jpeg', 'image/png', 'image/webp'].includes(asset.type) ||
      asset.size > 10 * 1024 * 1024
    ) {
      setDesignNotice('Choose a JPG, PNG or WebP image up to 10 MB.');
      return;
    }
    setUploading(true);
    const url = URL.createObjectURL(asset);
    try {
      const image = new window.Image();
      image.src = url;
      await image.decode();
      const scale = Math.min(1, 1920 / Math.max(image.width, image.height));
      const resized = document.createElement('canvas');
      resized.width = Math.max(1, Math.round(image.width * scale));
      resized.height = Math.max(1, Math.round(image.height * scale));
      const ctx = resized.getContext('2d');
      if (!ctx) throw new Error();
      ctx.fillStyle = '#faf5eb';
      ctx.fillRect(0, 0, resized.width, resized.height);
      ctx.drawImage(image, 0, 0, resized.width, resized.height);
      const data = resized.toDataURL('image/jpeg', 0.8);
      await saveBackground(data);
      update(id, {
        background: 'custom',
        customImage: data,
      });
      setDesignNotice('Custom background saved to this profile.');
    } catch (error) {
      setDesignNotice(
        error instanceof Error && error.message
          ? error.message
          : 'Could not read this image. Try another JPG, PNG or WebP.',
      );
    } finally {
      URL.revokeObjectURL(url);
      setUploading(false);
    }
  }
  async function publish() {
    if (inFlight.current || readonly) return;
    inFlight.current = true;
    setRunning(true);
    onBusy(true);
    const tasks: Outcome[] = [
      ...(website
        ? [{ id: 'website', label: 'Website widgets', state: 'waiting' as const, detail: '' }]
        : []),
      ...(website && includeGoogle
        ? [
            {
              id: 'google',
              label: 'Google Business Profile',
              state: 'waiting' as const,
              detail: '',
            },
          ]
        : []),
      ...chosen.map((channel) => ({
        id: channel.id,
        label: `${channel.platform} ${channel.format}`,
        state: 'waiting' as const,
        detail: '',
      })),
    ];
    setOutcomes(tasks);
    const mark = (index: number, state: Outcome['state'], detail: string) =>
      setOutcomes((value) =>
        value!.map((item, i) => (i === index ? { ...item, state, detail } : item)),
      );
    let offset = 0;
    try {
      if (website) {
        mark(0, 'working', 'Applying update…');
        if (includeGoogle) mark(1, 'working', 'Queueing update…');
        try {
          await onPublish(includeGoogle);
          mark(0, 'done', demo ? 'Demo preview updated' : 'Published');
          if (includeGoogle) mark(1, 'done', 'Queued · follow progress in History');
        } catch (error) {
          mark(0, 'error', (error as Error).message);
          if (includeGoogle) mark(1, 'error', 'Not queued. Check History before retrying.');
          chosen.forEach((_, i) =>
            mark(
              i + (includeGoogle ? 2 : 1),
              'error',
              'Not sent because the website update could not be confirmed.',
            ),
          );
          return;
        }
        offset = includeGoogle ? 2 : 1;
      }
      for (const [i, channel] of chosen.entries()) {
        const index = offset + i;
        mark(index, 'working', 'Publishing…');
        try {
          if (demo) {
            await new Promise((resolve) => setTimeout(resolve, 450));
            mark(index, 'done', 'Demo preview ready · nothing posted');
            continue;
          }
          const design = designs[channel.id];
          const canvas = document.createElement('canvas');
          await drawArtwork(canvas, design, channel, draft);
          let publication = (
            await api('/api/social/publish', {
              id: locationId,
              requestId: crypto.randomUUID(),
              accountId: design.accountId,
              platform: channel.platform,
              format: channel.format,
              caption: channel.format === 'story' ? '' : design.caption,
              image: canvas.toDataURL('image/png'),
            })
          ).publication;
          for (
            let poll = 0;
            poll < 5 &&
            ['ready', 'preparing', 'checking', 'publishing'].includes(publication.status);
            poll++
          ) {
            await new Promise((resolve) => setTimeout(resolve, 1500));
            publication = (
              await api('/api/social/publish', {
                op: 'continue',
                id: locationId,
                publicationId: publication.id,
              })
            ).publication;
          }
          if (publication.status !== 'published')
            throw new Error(
              publication.error || 'Not confirmed yet. Check History before publishing again.',
            );
          mark(index, 'done', 'Published');
        } catch (error) {
          mark(index, 'error', (error as Error).message);
        }
      }
    } finally {
      setRunning(false);
      onBusy(false);
      inFlight.current = false;
    }
  }
  async function saveDraft() {
    if (savingDraft || readonly) return;
    setSavingDraft(true);
    try {
      await onSaveDraft();
    } finally {
      setSavingDraft(false);
    }
  }
  return (
    <section ref={section} className="publish-wizard" aria-label={`Publish ${scopeLabels[scope]}`}>
      <span className="wizard-eyebrow">{draft.name}</span>
      <h2>Publish {scopeLabels[scope]}</h2>
      {error && !outcomes && (
        <div role="alert" className="form-error publish-error">
          {error}
          {onResetWidget && (
            <Button variant="outline" onClick={onResetWidget}>
              Reset to Free defaults
            </Button>
          )}
        </div>
      )}
      {!outcomes && (
        <>
          <p className="muted">Only {scopeLabels[scope]} will be published.</p>
          <ol className="wizard-steps" aria-label="Publishing steps">
            {[
              'Review changes',
              'Destinations',
              ...chosen.map((channel) => `${channel.platform} ${channel.format}`),
              'Publish',
            ].map((label, i) => (
              <li
                key={label}
                aria-current={step === i ? 'step' : undefined}
                className={step === i ? 'active' : step > i ? 'complete' : ''}
              >
                <span>{step > i ? <Check size={12} /> : i + 1}</span>
                {label}
              </li>
            ))}
          </ol>
          {step === 0 && (
            <div className="wizard-page">
              <h3 tabIndex={-1}>Review changes</h3>
              <p className="muted">Compare the published version with your update.</p>
              {changes.length ? (
                <div className="wizard-diff">
                  <div className="wizard-diff-header">
                    <span>Change</span>
                    <span>Previous</span>
                    <span>New</span>
                  </div>
                  {changes.map((row, i) => (
                    <div className="wizard-diff-row" key={i}>
                      <strong>{row.label}</strong>
                      <del>{row.before || 'Not set'}</del>
                      <ins>{row.after || 'Removed'}</ins>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="notice subtle">No unpublished changes on this page.</p>
              )}
            </div>
          )}
          {step === 1 && (
            <div className="wizard-page">
              <h3 tabIndex={-1}>Where this update will go</h3>
              <div className="publish-channel-list">
                <label className="publish-channel">
                  <input
                    type="checkbox"
                    checked={website}
                    onChange={(e) => {
                      setWebsite(e.target.checked);
                      if (!e.target.checked) setIncludeGoogle(false);
                    }}
                  />
                  <Globe size={22} />
                  <span>
                    <strong>Website widgets</strong>
                    <small>
                      {scope === 'announcements'
                        ? 'Announcement banner'
                        : 'Your published website update'}
                    </small>
                  </span>
                </label>
                {['hours', 'special', 'all'].includes(scope) && (
                  <label className="publish-channel">
                    <input
                      type="checkbox"
                      checked={includeGoogle}
                      disabled={!google || !website}
                      onChange={(e) => setIncludeGoogle(e.target.checked)}
                    />
                    <Globe size={22} />
                    <span>
                      <strong>Google Business Profile</strong>
                      <small>
                        {google
                          ? 'Replace regular and special hours on your connected Google listing'
                          : 'Requires an eligible connected profile'}
                      </small>
                    </span>
                  </label>
                )}
                {channels.map((channel) => (
                  <label className="publish-channel" key={channel.id}>
                    <input
                      type="checkbox"
                      checked={selected.includes(channel.id)}
                      disabled={!demo && (!canPublish || !eligible(channel).length)}
                      onChange={(e) =>
                        setSelected((value) =>
                          e.target.checked
                            ? [...value, channel.id]
                            : value.filter((id) => id !== channel.id),
                        )
                      }
                    />
                    {channel.platform === 'Instagram' ? (
                      <Instagram size={22} />
                    ) : (
                      <Facebook size={22} />
                    )}
                    <span>
                      <strong>
                        {channel.platform} {channel.format}
                      </strong>
                      <small>
                        {demo
                          ? 'Preview in demo'
                          : loading
                            ? 'Loading accounts…'
                            : canPublish && eligible(channel).length
                              ? 'Review artwork and account next'
                              : 'Connect an eligible account in Social posts'}
                      </small>
                    </span>
                  </label>
                ))}
              </div>
              {accountError && <p role="alert">{accountError}</p>}
            </div>
          )}
          {current && (
            <div className="wizard-page">
              <h3 tabIndex={-1}>
                Review {current.platform} {current.format}
              </h3>
              <div className="wizard-customizer">
                <Artwork design={designs[current.id]} channel={current} schedule={draft} />
                <div className="wizard-controls">
                  {presets.length > 0 && (
                    <label className="wizard-preset-select">
                      Style preset
                      <select
                        value={selectedPreset}
                        onChange={(event) => {
                          const preset = presets.find((item) => item.id === event.target.value);
                          setSelectedPreset(event.target.value);
                          if (preset) update(current.id, socialStyle(preset.style));
                        }}
                      >
                        <option value="">Current custom style</option>
                        {presets.map((preset) => (
                          <option key={preset.id} value={preset.id}>
                            {preset.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                  {!demo && (
                    <label>
                      Publish to
                      <select
                        value={designs[current.id].accountId}
                        onChange={(e) => update(current.id, { accountId: e.target.value })}
                      >
                        <option value="">Select account</option>
                        {eligible(current).map((account) => (
                          <option key={account.id} value={account.id}>
                            {current.platform === 'Instagram'
                              ? account.instagramName || account.name
                              : account.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                  <label>
                    <span className="field-label">
                      Title <span>(optional)</span>
                    </span>
                    <input
                      aria-label="Title"
                      maxLength={100}
                      value={designs[current.id].title}
                      onChange={(e) => update(current.id, { title: e.target.value })}
                    />
                  </label>
                  <label>
                    <span className="field-label">
                      Message <span>(optional)</span>
                    </span>
                    <textarea
                      aria-label="Message"
                      rows={4}
                      maxLength={1500}
                      value={designs[current.id].message}
                      onChange={(e) => update(current.id, { message: e.target.value })}
                    />
                  </label>
                  <fieldset className="wizard-social-toggles">
                    <legend>Header</legend>
                    <label>
                      <input
                        type="checkbox"
                        checked={designs[current.id].showBusinessName !== false}
                        onChange={(event) =>
                          update(current.id, { showBusinessName: event.target.checked })
                        }
                      />
                      Business name
                    </label>
                    <label>
                      <input
                        type="checkbox"
                        checked={designs[current.id].showHeaderText === true}
                        onChange={(event) =>
                          update(current.id, { showHeaderText: event.target.checked })
                        }
                      />
                      Extra header text
                    </label>
                    <label>
                      <input
                        type="checkbox"
                        checked={designs[current.id].showBusinessLogo === true}
                        disabled={!draft.logo && !draft.monogram}
                        onChange={(event) =>
                          update(current.id, { showBusinessLogo: event.target.checked })
                        }
                      />
                      Business logo
                    </label>
                  </fieldset>
                  {designs[current.id].showHeaderText && (
                    <label>
                      <span className="field-label">
                        Header text <span>(optional)</span>
                      </span>
                      <input
                        maxLength={98}
                        value={designs[current.id].headerText || ''}
                        onChange={(event) => update(current.id, { headerText: event.target.value })}
                      />
                    </label>
                  )}
                  <div className="wizard-style-row">
                    <label>
                      Base style
                      <select
                        value={designs[current.id].theme}
                        onChange={(event) =>
                          update(current.id, { theme: event.target.value as SocialStyle['theme'] })
                        }
                      >
                        <option value="cream">Cream</option>
                        <option value="dark">Dark</option>
                        <option value="accent">Brand colour</option>
                      </select>
                    </label>
                    <label>
                      Brand colour
                      <input
                        type="color"
                        value={designs[current.id].accent}
                        onChange={(event) => update(current.id, { accent: event.target.value })}
                      />
                    </label>
                    <label>
                      Font colour
                      <input
                        type="color"
                        value={
                          designs[current.id].fontColour || socialPalette(designs[current.id]).ink
                        }
                        onChange={(event) => update(current.id, { fontColour: event.target.value })}
                      />
                    </label>
                  </div>
                  <fieldset className="social-background-picker wizard-background-picker">
                    <legend>Background image</legend>
                    <div className="social-background-options">
                      <button
                        type="button"
                        aria-pressed={!designs[current.id].background}
                        onClick={() => update(current.id, { background: undefined })}
                      >
                        <span
                          className="social-background-thumb"
                          style={{ background: '#faf5eb' }}
                        />
                        None
                      </button>
                      {socialBackgrounds.map((background) => (
                        <button
                          type="button"
                          key={background}
                          aria-pressed={designs[current.id].background === background}
                          onClick={() => update(current.id, { background })}
                        >
                          <span
                            className="social-background-thumb"
                            style={{
                              backgroundImage: `url(/social-backgrounds/${background}.svg)`,
                            }}
                          />
                          {background.charAt(0).toUpperCase() + background.slice(1)}
                        </button>
                      ))}
                      {designs[current.id].customImage &&
                        !savedBackgrounds.some(
                          (background) => background.image === designs[current.id].customImage,
                        ) && (
                          <button
                            type="button"
                            aria-pressed={designs[current.id].background === 'custom'}
                            onClick={() => update(current.id, { background: 'custom' })}
                          >
                            <span
                              className="social-background-thumb"
                              style={{
                                backgroundImage: `url(${designs[current.id].customImage})`,
                              }}
                            />
                            Your image
                          </button>
                        )}
                      <SavedBackgroundOptions
                        images={savedBackgrounds}
                        selected={
                          designs[current.id].background === 'custom'
                            ? designs[current.id].customImage
                            : undefined
                        }
                        disabled={readonly}
                        onSelect={(image) =>
                          update(current.id, { background: 'custom', customImage: image })
                        }
                        onDelete={async (image) => {
                          try {
                            await removeBackground(image.id);
                            setDesigns((currentDesigns) =>
                              Object.fromEntries(
                                Object.entries(currentDesigns).map(([key, design]) => [
                                  key,
                                  design.customImage === image.image
                                    ? {
                                        ...design,
                                        background: undefined,
                                        customImage: undefined,
                                      }
                                    : design,
                                ]),
                              ),
                            );
                            setDesignNotice('Saved background deleted.');
                          } catch (error) {
                            setDesignNotice(
                              error instanceof Error
                                ? error.message
                                : 'Could not delete this background.',
                            );
                          }
                        }}
                      />
                      <button
                        type="button"
                        className="social-background-upload"
                        disabled={
                          !paid ||
                          readonly ||
                          uploading ||
                          loadingBackgrounds ||
                          savedBackgrounds.length >= 5
                        }
                        title={
                          savedBackgrounds.length >= 5
                            ? 'Delete a saved background to upload another'
                            : undefined
                        }
                        onClick={() => backgroundUpload.current?.click()}
                      >
                        <span className="social-background-thumb">
                          <Upload size={22} aria-hidden="true" />
                        </span>
                        <span className="social-background-upload-name">
                          {!paid && <ProBadge />} Upload
                        </span>
                      </button>
                    </div>
                    <input
                      ref={backgroundUpload}
                      hidden
                      aria-label="Upload your own image"
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      disabled={!paid || readonly || uploading || savedBackgrounds.length >= 5}
                      onChange={(event) => {
                        void uploadBackground(current.id, event.target.files?.[0]);
                        event.target.value = '';
                      }}
                    />
                    <small className="muted">
                      {!paid ? 'Available with Pro or Business. ' : ''}JPG, PNG or WebP, up to 10
                      MB. Images are cropped to fit and saved to this profile.{' '}
                      {savedBackgrounds.length}/5 saved.
                    </small>
                    {designNotice && <p role="status">{designNotice}</p>}
                  </fieldset>
                  {current.format === 'post' && (
                    <label>
                      <span className="field-label">
                        Caption <span>(optional)</span>
                      </span>
                      <textarea
                        rows={2}
                        maxLength={2200}
                        value={designs[current.id].caption}
                        onChange={(e) => update(current.id, { caption: e.target.value })}
                      />
                    </label>
                  )}
                </div>
              </div>
            </div>
          )}
          {step === lastStep && (
            <div className="wizard-page">
              <h3 tabIndex={-1}>Ready to publish</h3>
              <p>Your {scopeLabels[scope]} update will go to:</p>
              <ul className="wizard-review-list">
                {website && <li>Website widgets</li>}
                {website && includeGoogle && (
                  <li>
                    Google Business Profile{googleLocationId ? ` · ${googleLocationId}` : ''} ·
                    regular and special hours
                  </li>
                )}
                {chosen.map((channel) => (
                  <li key={channel.id}>
                    {channel.platform} {channel.format}
                    {!demo &&
                      ` · ${accounts.find((account) => account.id === designs[channel.id].accountId)?.name}`}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {demo && (
            <p className="wizard-demo">
              Demo mode · updates stay in this browser. Nothing is posted externally.
            </p>
          )}
          <div className="modal-actions">
            <Button variant="outline" onClick={step ? () => setStep(step - 1) : onClose}>
              {step ? 'Back' : 'Keep editing'}
            </Button>
            {step === lastStep ? (
              <>
                <Button variant="outline" disabled={readonly || savingDraft} onClick={saveDraft}>
                  {savingDraft ? 'Saving…' : 'Save draft'}
                </Button>
                <Button disabled={readonly || savingDraft} onClick={publish}>
                  Publish <ArrowRight size={16} />
                </Button>
              </>
            ) : (
              <Button
                disabled={
                  readonly ||
                  (step === 1 && !website && !chosen.length) ||
                  (!!current && !demo && !designs[current.id].accountId)
                }
                onClick={() => setStep(step + 1)}
              >
                Next <ArrowRight size={16} />
              </Button>
            )}
          </div>
        </>
      )}
      {outcomes && (
        <div className="wizard-page" aria-live="polite">
          <h3 tabIndex={-1}>
            {running
              ? 'Publishing your update…'
              : outcomes.some((item) => item.state === 'error')
                ? 'Some updates need attention'
                : demo
                  ? 'Demo update complete'
                  : 'Update complete'}
          </h3>
          <div className="wizard-outcomes">
            {outcomes.map((item) => (
              <div className={`wizard-outcome ${item.state}`} key={item.label}>
                {item.state === 'working' ? (
                  <Loader2 className="wizard-spinner" />
                ) : item.state === 'done' ? (
                  <Check className="wizard-check" />
                ) : item.state === 'error' ? (
                  <AlertCircle />
                ) : (
                  <span className="wizard-waiting" />
                )}
                <span>
                  <strong>{item.label}</strong>
                  <small>{item.detail || 'Waiting'}</small>
                </span>
              </div>
            ))}
          </div>
          <div className="modal-actions">
            <Button disabled={running} onClick={onClose}>
              Done
            </Button>
          </div>
        </div>
      )}
    </section>
  );
}

function defaultDesigns(draft: Schedule, copy: { title: string; message: string }) {
  return Object.fromEntries(
    channels.map((channel) => [
      channel.id,
      {
        ...copy,
        headerText: '',
        showHeaderText: false,
        showBusinessName: true,
        showBusinessLogo: false,
        footer: draft.website || 'Plan your next visit.',
        theme: 'accent',
        accent: '#234d43',
        caption: '',
        accountId: '',
      } satisfies Design,
    ]),
  ) as Record<string, Design>;
}

export function PublishWizard({
  draft,
  published,
  scope,
  locationId,
  demo,
  readonly,
  paid = false,
  google,
  googleLocationId,
  onSaveDraft,
  onPublish,
  onClose,
  onBusy,
  error,
  onResetWidget,
  onDraftChange,
}: {
  draft: Schedule;
  published?: Schedule | null;
  scope: PublishScope;
  locationId: string;
  demo: boolean;
  readonly: boolean;
  paid?: boolean;
  google: boolean;
  googleLocationId?: string;
  onSaveDraft: (draft?: Schedule) => Promise<void>;
  onPublish: (google: boolean, draft?: Schedule) => Promise<void>;
  onClose: () => void;
  onBusy: (busy: boolean) => void;
  error?: string;
  onResetWidget?: () => void;
  onDraftChange?: (draft: Schedule) => void;
}) {
  const section = useRef<HTMLElement>(null);
  const inFlight = useRef(false);
  const backgroundUpload = useRef<HTMLInputElement>(null);
  const [originalDraft, setOriginalDraft] = useState(() => JSON.stringify(draft));
  const [composerDraft, setComposerDraft] = useState(draft);
  const changes = publishChanges(composerDraft, published, scope);
  const copy = socialPublishCopy(composerDraft, published, scope, changes);
  const [website, setWebsite] = useState(true);
  const [includeGoogle, setIncludeGoogle] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [active, setActive] = useState('website');
  const [expandedReview, setExpandedReview] = useState(false);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [canPublish, setCanPublish] = useState(false);
  const [accountError, setAccountError] = useState('');
  const [loading, setLoading] = useState(!demo);
  const [outcomes, setOutcomes] = useState<Outcome[] | null>(null);
  const [running, setRunning] = useState(false);
  const [savingDraft, setSavingDraft] = useState(false);
  const [presets, setPresets] = useState<SocialPreset[]>([]);
  const [selectedPreset, setSelectedPreset] = useState('');
  const [uploading, setUploading] = useState(false);
  const [designNotice, setDesignNotice] = useState('');
  const [customized, setCustomized] = useState<string[]>([]);
  const [designs, setDesigns] = useState<Record<string, Design>>(() =>
    defaultDesigns(draft, socialPublishCopy(draft, published, scope, publishChanges(draft, published, scope))),
  );
  const [fullPreview, setFullPreview] = useState(false);
  const {
    images: savedBackgrounds,
    loading: loadingBackgrounds,
    save: saveBackground,
    remove: removeBackground,
  } = useSavedBackgrounds(locationId, demo);

  const eligible = (channel: Channel) =>
    accounts.filter(
      (account) =>
        channel.platform === 'Facebook' ||
        (account.instagramId &&
          (channel.format !== 'story' || account.instagramType !== 'MEDIA_CREATOR')),
    );
  const chosen = channels.filter((channel) => selected.includes(channel.id));
  const activeChannel = channels.find((channel) => channel.id === active);
  const selectedCount = Number(website) + Number(includeGoogle) + selected.length;
  const invalidSocial = chosen.some(
    (channel) => !demo && !designs[channel.id].accountId,
  );
  const storageKey = `opensync-publish-destinations:${locationId}:${scope}`;
  const composerDirty =
    JSON.stringify(composerDraft) !== originalDraft || customized.length > 0;

  useEffect(() => setPresets(readSocialPresets(locationId)), [locationId]);
  useEffect(() => {
    try {
      const remembered = JSON.parse(localStorage.getItem(storageKey) || 'null');
      if (!remembered) return;
      setWebsite(remembered.website !== false);
      setIncludeGoogle(Boolean(remembered.google && google));
      setSelected(
        Array.isArray(remembered.social)
          ? remembered.social.filter((id: string) => channels.some((item) => item.id === id))
          : [],
      );
    } catch {
      // Ignore old or invalid preference data.
    }
  }, [storageKey, google]);
  useEffect(() => {
    localStorage.setItem(
      storageKey,
      JSON.stringify({ website, google: includeGoogle, social: selected }),
    );
  }, [storageKey, website, includeGoogle, selected]);
  useEffect(() => {
    const dialog = section.current?.closest('dialog');
    if (dialog) dialog.dataset.unsaved = String(composerDirty && !outcomes);
    return () => {
      if (dialog) delete dialog.dataset.unsaved;
    };
  }, [composerDirty, outcomes]);
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (composerDirty && !outcomes) event.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [composerDirty, outcomes]);
  useEffect(() => {
    setDesigns((current) =>
      Object.fromEntries(
        Object.entries(current).map(([id, design]) => [
          id,
          customized.includes(id)
            ? design
            : { ...design, title: copy.title, message: copy.message },
        ]),
      ),
    );
  }, [copy.title, copy.message, customized]);
  useEffect(() => {
    if (demo) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    api(`/api/social/accounts?id=${locationId}`)
      .then((data) => {
        if (!cancelled) {
          setAccounts(data.accounts);
          setCanPublish(data.canPublish);
        }
      })
      .catch((reason) => {
        if (!cancelled) setAccountError(reason.message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [demo, locationId]);

  const changeDraft = (next: Schedule) => {
    setComposerDraft(next);
    onDraftChange?.(next);
  };
  const update = (id: string, patch: Partial<Design>, markCustomized = true) => {
    setDesigns((value) => ({ ...value, [id]: { ...value[id], ...patch } }));
    if (markCustomized) setCustomized((value) => (value.includes(id) ? value : [...value, id]));
  };
  const toggleSocial = (channel: Channel, checked: boolean) => {
    setSelected((value) =>
      checked ? [...new Set([...value, channel.id])] : value.filter((id) => id !== channel.id),
    );
    if (checked) setActive(channel.id);
    else if (active === channel.id) setActive(website ? 'website' : includeGoogle ? 'google' : '');
  };
  const resetDesign = (id: string) => {
    setDesigns((value) => ({ ...value, [id]: defaultDesigns(composerDraft, copy)[id] }));
    setCustomized((value) => value.filter((item) => item !== id));
    setSelectedPreset('');
  };

  async function uploadBackground(id: string, asset?: File) {
    if (!asset || !paid || uploading) return;
    if (savedBackgrounds.length >= 5) {
      setDesignNotice('Background limit reached. Delete one before uploading another.');
      return;
    }
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(asset.type) || asset.size > 10 * 1024 * 1024) {
      setDesignNotice('Choose a JPG, PNG or WebP image up to 10 MB.');
      return;
    }
    setUploading(true);
    const url = URL.createObjectURL(asset);
    try {
      const image = new window.Image();
      image.src = url;
      await image.decode();
      const scale = Math.min(1, 1920 / Math.max(image.width, image.height));
      const resized = document.createElement('canvas');
      resized.width = Math.max(1, Math.round(image.width * scale));
      resized.height = Math.max(1, Math.round(image.height * scale));
      const context = resized.getContext('2d');
      if (!context) throw new Error();
      context.fillStyle = '#faf5eb';
      context.fillRect(0, 0, resized.width, resized.height);
      context.drawImage(image, 0, 0, resized.width, resized.height);
      const data = resized.toDataURL('image/jpeg', 0.8);
      await saveBackground(data);
      update(id, { background: 'custom', customImage: data });
      setDesignNotice('Custom background saved to this profile.');
    } catch (reason) {
      setDesignNotice(reason instanceof Error && reason.message ? reason.message : 'Could not read this image.');
    } finally {
      URL.revokeObjectURL(url);
      setUploading(false);
    }
  }

  async function runPublishing(only?: string[]) {
    if (inFlight.current || readonly) return;
    const destinations = [
      ...(website ? [{ id: 'website', label: 'Website widgets' }] : []),
      ...(includeGoogle ? [{ id: 'google', label: 'Google Business Profile' }] : []),
      ...chosen.map((channel) => ({ id: channel.id, label: `${channel.platform} ${channel.format}` })),
    ].filter((item) => !only || only.includes(item.id));
    if (!destinations.length) return;
    inFlight.current = true;
    setRunning(true);
    onBusy(true);
    setOutcomes((current) => {
      const retained = current?.filter((item) => !destinations.some((next) => next.id === item.id)) || [];
      return [...retained, ...destinations.map((item) => ({ ...item, state: 'waiting' as const, detail: '' }))];
    });
    const mark = (id: string, state: Outcome['state'], detail: string) =>
      setOutcomes((value) => value!.map((item) => (item.id === id ? { ...item, state, detail } : item)));
    try {
      const publishingCore = destinations.some((item) => item.id === 'website' || item.id === 'google');
      if (publishingCore) {
        if (website && destinations.some((item) => item.id === 'website')) mark('website', 'working', 'Applying update…');
        if (includeGoogle && destinations.some((item) => item.id === 'google')) mark('google', 'working', 'Queueing update…');
        try {
          await onPublish(includeGoogle && destinations.some((item) => item.id === 'google'), composerDraft);
          if (destinations.some((item) => item.id === 'website')) mark('website', 'done', demo ? 'Demo preview updated' : 'Published');
          if (destinations.some((item) => item.id === 'google')) mark('google', 'done', demo ? 'Simulated successfully' : 'Queued · follow progress in Activity');
        } catch (reason) {
          const detail = reason instanceof Error ? reason.message : 'Publishing failed.';
          if (destinations.some((item) => item.id === 'website')) mark('website', 'error', detail);
          if (destinations.some((item) => item.id === 'google')) mark('google', 'error', detail);
        }
      }
      for (const channel of chosen.filter((item) => destinations.some((next) => next.id === item.id))) {
        mark(channel.id, 'working', 'Publishing…');
        try {
          if (demo) {
            await new Promise((resolve) => setTimeout(resolve, 350));
            mark(channel.id, 'done', 'Simulated successfully · nothing posted');
            continue;
          }
          const design = designs[channel.id];
          const canvas = document.createElement('canvas');
          await drawArtwork(canvas, design, channel, composerDraft);
          let publication = (await api('/api/social/publish', {
            id: locationId,
            requestId: crypto.randomUUID(),
            accountId: design.accountId,
            platform: channel.platform,
            format: channel.format,
            caption: channel.format === 'story' ? '' : design.caption,
            image: canvas.toDataURL('image/png'),
          })).publication;
          for (let poll = 0; poll < 5 && ['ready', 'preparing', 'checking', 'publishing'].includes(publication.status); poll++) {
            await new Promise((resolve) => setTimeout(resolve, 1500));
            publication = (await api('/api/social/publish', { op: 'continue', id: locationId, publicationId: publication.id })).publication;
          }
          if (publication.status !== 'published') throw new Error(publication.error || 'Not confirmed yet. Check Activity before publishing again.');
          mark(channel.id, 'done', 'Published');
        } catch (reason) {
          mark(channel.id, 'error', reason instanceof Error ? reason.message : 'Publishing failed.');
        }
      }
    } finally {
      setRunning(false);
      onBusy(false);
      inFlight.current = false;
    }
  }

  async function saveDraft() {
    if (savingDraft || readonly) return;
    setSavingDraft(true);
    try {
      await onSaveDraft(composerDraft);
      setOriginalDraft(JSON.stringify(composerDraft));
    } finally {
      setSavingDraft(false);
    }
  }

  const changedAnnouncement =
    composerDraft.announcements.find((item) => {
      const previous = published?.announcements.find((candidate) => candidate.id === item.id);
      return JSON.stringify(previous) !== JSON.stringify(item);
    });

  const renderReviewEditor = () => {
    if (scope === 'announcements' && changedAnnouncement) {
      const replace = (patch: Partial<typeof changedAnnouncement>) =>
        changeDraft({
          ...composerDraft,
          announcements: composerDraft.announcements.map((item) =>
            item.id === changedAnnouncement.id ? { ...item, ...patch } : item,
          ),
        });
      return (
        <div className="composer-announcement-editor">
          <label>Title<input maxLength={100} value={changedAnnouncement.title} onChange={(event) => replace({ title: event.target.value })} /></label>
          <label>Message<textarea rows={3} maxLength={500} value={changedAnnouncement.message} onChange={(event) => replace({ message: event.target.value })} /></label>
          <label className="composer-inline-check"><input type="checkbox" checked={changedAnnouncement.enabled} onChange={(event) => replace({ enabled: event.target.checked })} /> Show on website</label>
        </div>
      );
    }
    if (scope === 'hours') {
      return (
        <div className="composer-hours-editor">
          {days.map((day, index) => (
            <div className="composer-hours-row" key={day}>
              <label className="composer-day-toggle"><input type="checkbox" checked={composerDraft.weekly[index].length > 0} onChange={(event) => changeDraft({ ...composerDraft, weekly: composerDraft.weekly.map((value, dayIndex) => dayIndex === index ? (event.target.checked ? [{ open: '09:00', close: '17:00' }] : []) : value) })} /><strong>{day}</strong></label>
              {composerDraft.weekly[index].length ? <Periods value={composerDraft.weekly[index]} onChange={(periods) => changeDraft({ ...composerDraft, weekly: composerDraft.weekly.map((value, dayIndex) => dayIndex === index ? periods : value) })} /> : <span className="closed-label">Closed</span>}
            </div>
          ))}
        </div>
      );
    }
    if (scope === 'special') {
      return (
        <div className="composer-special-editor">
          {composerDraft.exceptions.map((exception) => (
            <div className="composer-special-row" key={exception.id}>
              <input aria-label="Special hours label" value={exception.label} onChange={(event) => changeDraft({ ...composerDraft, exceptions: composerDraft.exceptions.map((item) => item.id === exception.id ? { ...item, label: event.target.value } : item) })} />
              <div className="composer-date-row"><input aria-label="Start date" type="date" value={exception.start} onChange={(event) => changeDraft({ ...composerDraft, exceptions: composerDraft.exceptions.map((item) => item.id === exception.id ? { ...item, start: event.target.value } : item) })} /><span>to</span><input aria-label="End date" type="date" value={exception.end} onChange={(event) => changeDraft({ ...composerDraft, exceptions: composerDraft.exceptions.map((item) => item.id === exception.id ? { ...item, end: event.target.value } : item) })} /></div>
              <Periods value={exception.intervals} onChange={(intervals) => changeDraft({ ...composerDraft, exceptions: composerDraft.exceptions.map((item) => item.id === exception.id ? { ...item, intervals } : item) })} />
            </div>
          ))}
        </div>
      );
    }
    return null;
  };

  const renderCorePreview = () => {
    const googlePreview = active === 'google';
    const content = changes.filter(({ field }) => googlePreview
      ? field === 'weekly' || field === 'exceptions'
      : field !== 'widget');
    const design = googlePreview ? [] : changes.filter(({ field }) => field === 'widget');
    const editable = !readonly && (
      scope === 'hours' || scope === 'special' || (scope === 'announcements' && changedAnnouncement)
    );
    const schedule = scopedSchedule(composerDraft, published, scope);
    const previewTypes = new Set<WidgetType>();
    if (!googlePreview) {
      for (const row of changes) {
        if (row.widgetType) previewTypes.add(row.widgetType);
        else if (row.field === 'announcements') previewTypes.add('banner');
        else if (row.field === 'widget') {
          previewTypes.add('hours');
          previewTypes.add('status');
          previewTypes.add('banner');
        } else {
          previewTypes.add('hours');
          previewTypes.add('status');
        }
      }
    }
    const labels = { banner: 'Banner', hours: 'Hours', status: 'Status' };
    const now = new Date();
    const previewAnnouncement = (scope === 'announcements' || scope === 'all') && changedAnnouncement?.enabled
      ? changedAnnouncement
      : undefined;
    const activeBanner = previewTypes.has('banner') && (
      previewAnnouncement || getStatus(schedule, now).announcement
    );
    const sampleBanner = !activeBanner && design.some((row) => !row.widgetType || row.widgetType === 'banner')
      ? demoSchedule.announcements[0]
      : undefined;

    return (
      <div className="composer-core-preview">
        <div className="composer-preview-heading">
          <span className={`composer-destination-icon ${googlePreview ? 'google' : 'website'}`}>
            {googlePreview ? <span className="composer-google-g">G</span> : <Globe size={22} />}
          </span>
          <div>
            <h3>Review changes</h3>
            <p>{googlePreview ? 'Google Business Profile' : 'Website widgets'}</p>
          </div>
          {editable && (
            <Button variant="outline" size="sm" aria-expanded={expandedReview} onClick={() => setExpandedReview(!expandedReview)}>
              {expandedReview ? 'Done editing' : 'Edit changes'}
            </Button>
          )}
        </div>
        {expandedReview && editable ? renderReviewEditor() : content.length > 0 && (
          <div className="composer-change-list">
            {content.map((row, index) => (
              <div key={`${row.label}-${index}`}>
                <strong>{row.label}</strong>
                <span>{(row.field === 'announcements' ? plainRichText(row.after) : row.after) || 'Removed'}</span>
              </div>
            ))}
          </div>
        )}
        {design.length > 0 && (
          <details className="composer-design-changes">
            <summary>Design changes ({design.length})</summary>
            <ul aria-label="Design changes">
              {design.map((row, index) => (
                <li key={`${row.label}-${index}`}><strong>{row.label}</strong> {row.after || 'Removed'}</li>
              ))}
            </ul>
          </details>
        )}
        {content.length === 0 && design.length === 0 && <p>No unpublished changes for this destination.</p>}
        {previewTypes.size > 0 && (
          <section className="composer-widget-previews" aria-label="Widget preview">
            <h4>Widget preview</h4>
            {Array.from(previewTypes, (type) => (
              <div className="composer-widget-preview" key={type}>
                <h5>{type === 'banner' && sampleBanner && schedule.widgetVisibility?.banner !== false ? 'Sample banner' : labels[type]}</h5>
                {schedule.widgetVisibility?.[type] === false ? (
                  <p>Hidden after publishing.</p>
                ) : type === 'banner' && !activeBanner && !sampleBanner ? (
                  <p>No active banner to preview.</p>
                ) : (
                  <Widget schedule={schedule} type={type} now={now.toISOString()} previewAnnouncement={previewAnnouncement ?? sampleBanner} />
                )}
              </div>
            ))}
          </section>
        )}
      </div>
    );
  };

  const destinationCard = (
    id: string,
    label: string,
    description: string,
    checked: boolean,
    disabled: boolean,
    icon: React.ReactNode,
    tone: string,
    onChange: (checked: boolean) => void,
  ) => (
    <div className={`composer-destination ${checked ? 'is-selected' : ''} ${disabled ? 'is-disabled' : ''}`} key={id}>
      <label>
        <input type="checkbox" checked={checked} disabled={disabled || readonly} onChange={(event) => onChange(event.target.checked)} />
        <span className={`composer-destination-icon ${tone}`}>{icon}</span>
        <span className="composer-destination-copy"><strong>{label}</strong><small>{description}</small></span>
      </label>
      {checked && <button type="button" className="composer-open-preview" aria-label={`Preview ${label}`} aria-expanded={active === id} onClick={() => setActive(id)}><ChevronDown size={17} /></button>}
    </div>
  );

  const renderSocialEditor = (channel: Channel) => {
    const design = designs[channel.id];
    return (
      <div className="composer-social-editor">
        <div className="composer-artwork-wrap">
          <Artwork design={design} channel={channel} schedule={composerDraft} />
          <button type="button" className="composer-full-preview" onClick={() => setFullPreview(true)}><Maximize2 size={15} /> Full-size preview</button>
        </div>
        <div className="wizard-controls">
          <div className="composer-control-heading"><div><strong>{channel.platform} {channel.format}</strong><small>{customized.includes(channel.id) ? 'Customized for this destination' : 'Using the automatic version'}</small></div><Button type="button" variant="ghost" size="sm" onClick={() => resetDesign(channel.id)}><RotateCcw size={14} /> Reset</Button></div>
          {presets.length > 0 && <label>Design<select value={selectedPreset} onChange={(event) => { const preset = presets.find((item) => item.id === event.target.value); setSelectedPreset(event.target.value); if (preset) update(channel.id, socialStyle(preset.style)); }}><option value="">Current style</option>{presets.map((preset) => <option key={preset.id} value={preset.id}>{preset.name}</option>)}</select></label>}
          {!demo && <label>Publish to<select value={design.accountId} onChange={(event) => update(channel.id, { accountId: event.target.value }, false)}><option value="">Select account</option>{eligible(channel).map((account) => <option key={account.id} value={account.id}>{channel.platform === 'Instagram' ? account.instagramName || account.name : account.name}</option>)}</select></label>}
          <label>Title<input maxLength={100} value={design.title} onChange={(event) => update(channel.id, { title: event.target.value })} /></label>
          <label>Message<textarea rows={3} maxLength={1500} value={design.message} onChange={(event) => update(channel.id, { message: event.target.value })} /></label>
          {channel.format === 'post' && <label>Caption<textarea rows={2} maxLength={2200} value={design.caption} onChange={(event) => update(channel.id, { caption: event.target.value })} /></label>}
          <details className="composer-design-details">
            <summary>Change design</summary>
            <fieldset className="wizard-social-toggles"><legend>Header</legend><label><input type="checkbox" checked={design.showBusinessName !== false} onChange={(event) => update(channel.id, { showBusinessName: event.target.checked })} /> Business name</label><label><input type="checkbox" checked={design.showHeaderText === true} onChange={(event) => update(channel.id, { showHeaderText: event.target.checked })} /> Extra text</label><label><input type="checkbox" checked={design.showBusinessLogo === true} disabled={!composerDraft.logo && !composerDraft.monogram} onChange={(event) => update(channel.id, { showBusinessLogo: event.target.checked })} /> Logo</label></fieldset>
            {design.showHeaderText && <label>Header text<input maxLength={98} value={design.headerText || ''} onChange={(event) => update(channel.id, { headerText: event.target.value })} /></label>}
            <div className="wizard-style-row"><label>Base style<select value={design.theme} onChange={(event) => update(channel.id, { theme: event.target.value as SocialStyle['theme'] })}><option value="cream">Cream</option><option value="dark">Dark</option><option value="accent">Brand colour</option></select></label><label>Brand colour<input type="color" value={design.accent} onChange={(event) => update(channel.id, { accent: event.target.value })} /></label><label>Font colour<input type="color" value={design.fontColour || socialPalette(design).ink} onChange={(event) => update(channel.id, { fontColour: event.target.value })} /></label></div>
            <fieldset className="social-background-picker wizard-background-picker"><legend>Background image</legend><div className="social-background-options"><button type="button" aria-pressed={!design.background} onClick={() => update(channel.id, { background: undefined })}><span className="social-background-thumb" style={{ background: '#faf5eb' }} />None</button>{socialBackgrounds.map((background) => <button type="button" key={background} aria-pressed={design.background === background} onClick={() => update(channel.id, { background })}><span className="social-background-thumb" style={{ backgroundImage: `url(/social-backgrounds/${background}.svg)` }} />{background.charAt(0).toUpperCase() + background.slice(1)}</button>)}<SavedBackgroundOptions images={savedBackgrounds} selected={design.background === 'custom' ? design.customImage : undefined} disabled={readonly} onSelect={(image) => update(channel.id, { background: 'custom', customImage: image })} onDelete={async (image) => { await removeBackground(image.id); if (design.customImage === image.image) update(channel.id, { background: undefined, customImage: undefined }); }} /><button type="button" className="social-background-upload" disabled={!paid || readonly || uploading || loadingBackgrounds || savedBackgrounds.length >= 5} onClick={() => backgroundUpload.current?.click()}><span className="social-background-thumb"><Upload size={22} /></span><span className="social-background-upload-name">{!paid && <ProBadge />} Upload</span></button></div><input ref={backgroundUpload} hidden aria-label="Upload your own image" type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => { void uploadBackground(channel.id, event.target.files?.[0]); event.target.value = ''; }} />{designNotice && <p role="status">{designNotice}</p>}</fieldset>
          </details>
        </div>
        {fullPreview && <div className="composer-preview-overlay" role="dialog" aria-modal="true" aria-label={`${channel.platform} full-size preview`} onClick={() => setFullPreview(false)}><button type="button" onClick={() => setFullPreview(false)}>Close preview</button><Artwork design={design} channel={channel} schedule={composerDraft} /></div>}
      </div>
    );
  };

  if (outcomes) {
    const failed = outcomes.filter((item) => item.state === 'error');
    return (
      <section ref={section} className="publish-wizard publish-results" aria-live="polite">
        <span className="wizard-eyebrow">{composerDraft.name}</span>
        <h2>{running ? 'Publishing your update…' : failed.length ? 'Some destinations need attention' : demo ? 'Demo update complete' : 'Published everywhere'}</h2>
        <p className="muted">{running ? 'You can follow each destination below.' : failed.length ? 'Successful destinations will not be duplicated when you retry.' : 'Your selected destinations have been updated.'}</p>
        <div className="wizard-outcomes">{outcomes.map((item) => <div className={`wizard-outcome ${item.state}`} key={item.id}>{item.state === 'working' ? <Loader2 className="wizard-spinner" /> : item.state === 'done' ? <Check className="wizard-check" /> : item.state === 'error' ? <AlertCircle /> : <span className="wizard-waiting" />}<span><strong>{item.label}</strong><small>{item.detail || 'Waiting'}</small></span></div>)}</div>
        <div className="modal-actions">{failed.length > 0 && <Button variant="outline" disabled={running} onClick={() => void runPublishing(failed.map((item) => item.id))}>Retry failed destinations</Button>}<Button disabled={running} onClick={onClose}>Done</Button></div>
      </section>
    );
  }

  return (
    <section ref={section} className="publish-wizard publish-composer" aria-label={`Publish ${scopeLabels[scope]}`}>
      <header className="composer-header"><div><span className="wizard-eyebrow">{composerDraft.name}</span><h2>Publish {scopeLabels[scope]}</h2><p>Review once, choose destinations, and customize only where you need to.</p></div>{demo && <span className="composer-demo-badge">Demo · nothing posts externally</span>}</header>
      {error && <div role="alert" className="form-error publish-error">{error}{onResetWidget && <Button variant="outline" onClick={onResetWidget}>Reset to Free defaults</Button>}</div>}
      <div className="composer-layout">
        <div className="composer-left">
          <section className="composer-destinations" aria-labelledby="composer-destinations-title"><div className="composer-list-heading"><div><h3 id="composer-destinations-title">Destinations</h3><p>Select where this update should go.</p></div><span>{selectedCount} selected</span></div>
            {destinationCard('website', 'Website widgets', scope === 'announcements' ? 'Announcement banner and live preview' : 'Your public OpenSync widgets', website, false, <Globe size={20} />, 'website', (checked) => { setWebsite(checked); if (!checked) setIncludeGoogle(false); if (checked) setActive('website'); })}
            {['hours', 'special', 'all'].includes(scope) && destinationCard('google', 'Google Business Profile', google ? `Connected${googleLocationId ? ` · ${googleLocationId}` : ''}` : demo ? 'Available for preview in demo' : 'Connect an eligible profile first', includeGoogle, !google && !demo, <span className="composer-google-g">G</span>, 'google', (checked) => { setIncludeGoogle(checked); if (checked) { setWebsite(true); setActive('google'); } })}
            {channels.map((channel) => destinationCard(channel.id, `${channel.platform} ${channel.format}`, demo ? 'Preview and simulated publishing' : loading ? 'Checking connected accounts…' : canPublish && eligible(channel).length ? 'Connected · optional customization' : 'Connect an eligible account in Social posts', selected.includes(channel.id), !demo && (!canPublish || !eligible(channel).length), channel.platform === 'Instagram' ? <Instagram size={20} /> : <Facebook size={20} />, channel.platform.toLowerCase(), (checked) => toggleSocial(channel, checked)))}
            {accountError && <p className="composer-account-error" role="alert">{accountError}</p>}
          </section>
        </div>
        <aside className="composer-preview" aria-label="Destination preview">
          {activeChannel && selected.includes(activeChannel.id) ? renderSocialEditor(activeChannel) : renderCorePreview()}
        </aside>
      </div>
      <footer className="composer-footer"><Button variant="ghost" onClick={onClose}>Keep editing</Button><div><Button variant="outline" disabled={readonly || savingDraft} onClick={() => void saveDraft()}>{savingDraft ? 'Saving…' : 'Save draft'}</Button><Button disabled={readonly || running || selectedCount === 0 || invalidSocial || changes.length === 0} onClick={() => void runPublishing()}>{selectedCount === 1 && website ? 'Publish to website' : `Publish to ${selectedCount} destinations`} <ArrowRight size={16} /></Button></div></footer>
    </section>
  );
}
