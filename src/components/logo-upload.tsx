'use client';

import { useEffect, useRef, useState, type DragEvent, type PointerEvent } from 'react';
import Image from 'next/image';
import { ImagePlus, Upload, X } from 'lucide-react';
import { Button } from './ui/button';

type CropSource = { file: File; url: string; width: number; height: number };
const acceptedTypes = ['image/png', 'image/jpeg', 'image/webp'];

export function LogoUpload({
  value,
  onChange,
  disabled = false,
  label = 'Business logo',
}: {
  value: string;
  onChange: (logo: string) => void;
  disabled?: boolean;
  label?: string;
}) {
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [cropSource, setCropSource] = useState<CropSource>();
  const [zoom, setZoom] = useState(1);
  const [position, setPosition] = useState({ x: 0, y: 0 });
  const [frame, setFrame] = useState({ width: 0, height: 0 });
  const latest = useRef(onChange);
  const generation = useRef(0);
  const input = useRef<HTMLInputElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const cropFrame = useRef<HTMLDivElement>(null);
  const pointer = useRef<
    { id: number; x: number; y: number; position: typeof position } | undefined
  >(undefined);
  const isWordmark = label.toLowerCase().includes('wordmark');
  const aspectRatio = isWordmark ? 3 : 1;
  const inputLabelId = `${label.replaceAll(' ', '-').toLowerCase()}-label`;
  const cropTitleId = `${inputLabelId}-crop-title`;

  useEffect(() => {
    latest.current = onChange;
  }, [onChange]);
  useEffect(
    () => () => {
      generation.current++;
    },
    [],
  );
  useEffect(() => {
    const element = dialog.current;
    if (cropSource) element?.showModal();
    else if (element?.open) element.close();
  }, [cropSource]);
  useEffect(() => {
    const element = cropFrame.current;
    if (!cropSource || !element) return;
    const update = () => setFrame({ width: element.clientWidth, height: element.clientHeight });
    update();
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, [cropSource, aspectRatio]);
  useEffect(
    () => () => {
      if (cropSource) URL.revokeObjectURL(cropSource.url);
    },
    [cropSource],
  );

  const imageScale =
    cropSource && frame.width && frame.height
      ? Math.max(frame.width / cropSource.width, frame.height / cropSource.height) * zoom
      : 1;
  const renderedWidth = cropSource ? cropSource.width * imageScale : 0;
  const renderedHeight = cropSource ? cropSource.height * imageScale : 0;
  const maxOffset = {
    x: Math.max(0, (renderedWidth - frame.width) / 2),
    y: Math.max(0, (renderedHeight - frame.height) / 2),
  };
  const offset = { x: position.x * maxOffset.x, y: position.y * maxOffset.y };

  function closeCrop() {
    if (cropSource) URL.revokeObjectURL(cropSource.url);
    setCropSource(undefined);
    setZoom(1);
    setPosition({ x: 0, y: 0 });
  }

  async function prepareFile(file?: File) {
    if (!file) return;
    const current = ++generation.current;
    setError('');
    setLoading(true);
    try {
      if (!acceptedTypes.includes(file.type))
        throw new Error('Choose a PNG, JPEG, or WebP image.');
      if (file.size > 5 * 1024 * 1024) throw new Error('Choose an image smaller than 5 MB.');
      const bitmap = await createImageBitmap(file);
      const source = {
        file,
        url: URL.createObjectURL(file),
        width: bitmap.width,
        height: bitmap.height,
      };
      bitmap.close();
      if (current === generation.current) setCropSource(source);
      else URL.revokeObjectURL(source.url);
    } catch (cause) {
      if (current === generation.current)
        setError(
          cause instanceof Error && cause.name === 'Error'
            ? cause.message
            : 'Could not read this image. Choose another file.',
        );
    } finally {
      if (current === generation.current) setLoading(false);
    }
  }

  function handleDrop(event: DragEvent<HTMLButtonElement>) {
    event.preventDefault();
    setDragging(false);
    if (!disabled && !loading) void prepareFile(event.dataTransfer.files[0]);
  }

  function moveCrop(event: PointerEvent<HTMLDivElement>) {
    const start = pointer.current;
    if (!start || start.id !== event.pointerId) return;
    const nextX = maxOffset.x ? start.position.x + (event.clientX - start.x) / maxOffset.x : 0;
    const nextY = maxOffset.y ? start.position.y + (event.clientY - start.y) / maxOffset.y : 0;
    setPosition({
      x: Math.max(-1, Math.min(1, nextX)),
      y: Math.max(-1, Math.min(1, nextY)),
    });
  }

  async function saveCrop() {
    if (!cropSource || !frame.width || !frame.height) return;
    const current = ++generation.current;
    setLoading(true);
    setError('');
    try {
      const bitmap = await createImageBitmap(cropSource.file);
      try {
        const sourceWidth = frame.width / imageScale;
        const sourceHeight = frame.height / imageScale;
        const sourceX = (cropSource.width - sourceWidth) / 2 - offset.x / imageScale;
        const sourceY = (cropSource.height - sourceHeight) / 2 - offset.y / imageScale;
        const canvas = document.createElement('canvas');
        canvas.width = isWordmark ? 384 : 256;
        canvas.height = isWordmark ? 128 : 256;
        const context = canvas.getContext('2d');
        if (!context) throw new Error('Could not process this image.');
        context.drawImage(
          bitmap,
          sourceX,
          sourceY,
          sourceWidth,
          sourceHeight,
          0,
          0,
          canvas.width,
          canvas.height,
        );
        const logo = canvas.toDataURL('image/png');
        if (logo.length > 400000) throw new Error('Choose a smaller image.');
        if (current === generation.current) {
          latest.current(logo);
          closeCrop();
        }
      } finally {
        bitmap.close();
      }
    } catch (cause) {
      if (current === generation.current)
        setError(cause instanceof Error ? cause.message : 'Could not crop this image.');
    } finally {
      if (current === generation.current) setLoading(false);
    }
  }

  return (
    <div className="logo-upload">
      <span className="field-label" id={inputLabelId}>
        {label} <span>(optional)</span>
      </span>
      <input
        ref={input}
        className="logo-file-input"
        type="file"
        accept={acceptedTypes.join(',')}
        disabled={disabled || loading}
        aria-labelledby={inputLabelId}
        onChange={(event) => {
          void prepareFile(event.target.files?.[0]);
          event.target.value = '';
        }}
      />
      <button
        type="button"
        className={`logo-dropzone${dragging ? ' is-dragging' : ''}${value ? ' has-image' : ''}`}
        disabled={disabled || loading}
        aria-label={value ? `Replace ${label.toLowerCase()}` : `Choose ${label.toLowerCase()}`}
        onClick={() => input.current?.click()}
        onDragEnter={(event) => {
          event.preventDefault();
          if (!disabled && !loading) setDragging(true);
        }}
        onDragOver={(event) => event.preventDefault()}
        onDragLeave={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node)) setDragging(false);
        }}
        onDrop={handleDrop}
      >
        {value ? (
          <>
            <Image
              src={value}
              alt={`${label} preview`}
              width={isWordmark ? 192 : 64}
              height={64}
              unoptimized
              style={{ width: 'auto', height: '64px' }}
            />
            <span className="logo-replace-hint">
              <Upload size={15} aria-hidden="true" /> Replace
            </span>
          </>
        ) : (
          <>
            <span className="logo-upload-icon" aria-hidden="true">
              <ImagePlus size={21} />
            </span>
            <span>
              <strong>Choose file</strong>
              <small>or drag and drop</small>
            </span>
          </>
        )}
      </button>
      <small className="muted">PNG, JPEG, or WebP, up to 5 MB.</small>
      {loading && !cropSource && <p role="status">Preparing image…</p>}
      {error && <p role="alert">{error}</p>}
      {value && (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="logo-remove"
          disabled={disabled || loading}
          onClick={() => {
            setError('');
            onChange('');
          }}
        >
          Remove {isWordmark ? 'wordmark' : 'logo'}
        </Button>
      )}

      <dialog
        ref={dialog}
        className="modal logo-crop-dialog"
        aria-labelledby={cropTitleId}
        onCancel={(event) => {
          event.preventDefault();
          closeCrop();
        }}
        onClick={(event) => {
          if (event.target === event.currentTarget) closeCrop();
        }}
      >
        <button
          type="button"
          className="modal-close icon-button"
          aria-label="Close crop page"
          onClick={closeCrop}
        >
          <X size={20} />
        </button>
        <h2 id={cropTitleId}>Crop {label.toLowerCase()}</h2>
        <p className="muted">Drag the image to position it, then adjust the zoom.</p>
        {cropSource && (
          <div
            ref={cropFrame}
            className={`logo-crop-frame${isWordmark ? ' is-wordmark' : ''}`}
            onPointerDown={(event) => {
              event.currentTarget.setPointerCapture(event.pointerId);
              pointer.current = {
                id: event.pointerId,
                x: event.clientX,
                y: event.clientY,
                position,
              };
            }}
            onPointerMove={moveCrop}
            onPointerUp={() => (pointer.current = undefined)}
            onPointerCancel={() => (pointer.current = undefined)}
          >
            <Image
              src={cropSource.url}
              alt="Image being cropped"
              width={cropSource.width}
              height={cropSource.height}
              unoptimized
              draggable={false}
              style={{
                width: renderedWidth || undefined,
                height: renderedHeight || undefined,
                transform: `translate(-50%, -50%) translate(${offset.x}px, ${offset.y}px)`,
              }}
            />
          </div>
        )}
        <label className="logo-crop-zoom">
          <span>Zoom</span>
          <input
            type="range"
            min="1"
            max="3"
            step="0.01"
            value={zoom}
            onChange={(event) => setZoom(Number(event.target.value))}
          />
        </label>
        <div className="modal-actions">
          <Button type="button" variant="ghost" disabled={loading} onClick={closeCrop}>
            Cancel
          </Button>
          <Button type="button" disabled={loading} onClick={() => void saveCrop()}>
            {loading ? 'Saving…' : 'Save crop'}
          </Button>
        </div>
      </dialog>
    </div>
  );
}
