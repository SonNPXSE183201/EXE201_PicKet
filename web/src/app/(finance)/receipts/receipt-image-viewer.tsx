"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "@/core/ui/workspace-icon";
import {
  MAX_VIEWER_ZOOM,
  MIN_VIEWER_ZOOM,
  VIEWER_ZOOM_STEP,
  clampViewerZoom,
  nextRotationAngle,
} from "./receipt-status-helpers";

export function ReceiptImageViewer({
  src,
  alt,
  fileName,
}: {
  src: string;
  alt: string;
  fileName: string;
}) {
  const [open, setOpen] = useState(false);
  const [zoom, setZoom] = useState(MIN_VIEWER_ZOOM);
  const [rotation, setRotation] = useState(0);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    closeRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setOpen(false);
        triggerRef.current?.focus();
      } else if (event.key === "+" || event.key === "=") {
        event.preventDefault();
        setZoom((current) => clampViewerZoom(current + VIEWER_ZOOM_STEP));
      } else if (event.key === "-") {
        event.preventDefault();
        setZoom((current) => clampViewerZoom(current - VIEWER_ZOOM_STEP));
      } else if (event.key === "0") {
        event.preventDefault();
        setZoom(MIN_VIEWER_ZOOM);
        setRotation(0);
      } else if (event.key === "r" || event.key === "R") {
        event.preventDefault();
        setRotation((current) => nextRotationAngle(current));
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  function openViewer() {
    setZoom(MIN_VIEWER_ZOOM);
    setOpen(true);
  }

  function closeViewer() {
    setOpen(false);
    triggerRef.current?.focus();
  }

  return (
    <div className="receipt-viewer-block">
      <button
        ref={triggerRef}
        type="button"
        className="receipt-preview-art receipt-preview-trigger"
        onClick={openViewer}
        aria-label="Phóng to ảnh hóa đơn"
      >
        {/* The URL is short-lived and generated from the authenticated user's Storage policy. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          alt={alt}
          src={src}
          style={{ transform: `rotate(${rotation}deg)` }}
        />
        <span className="receipt-zoom-hint">
          <Icon name="search" />
          <span>Nhấn để phóng to</span>
        </span>
      </button>

      <p className="receipt-file-caption">
        {fileName} · Nhấn vào ảnh để phóng to
      </p>

      <div className="receipt-image-actions">
        <button
          type="button"
          className="uk-button uk-button-secondary uk-button-sm"
          onClick={openViewer}
        >
          <Icon name="search" />
          <span>Phóng to</span>
        </button>
        <button
          type="button"
          className="uk-button uk-button-secondary uk-button-sm"
          onClick={() => setRotation((current) => nextRotationAngle(current))}
        >
          <Icon name="transfer" />
          <span>Xoay ảnh</span>
        </button>
        <a
          className="uk-button uk-button-secondary uk-button-sm"
          href={src}
          download={fileName}
          target="_blank"
          rel="noopener noreferrer"
        >
          <Icon name="download" />
          <span>Tải ảnh</span>
        </a>
      </div>

      {open ? (
        <div
          className="receipt-lightbox"
          role="dialog"
          aria-modal="true"
          aria-label="Xem ảnh hóa đơn phóng to"
          onClick={(event) => {
            if (event.target === event.currentTarget) closeViewer();
          }}
        >
          <div className="receipt-lightbox-header">
            <div className="receipt-lightbox-title">
              <strong>{fileName}</strong>
              <span>Thu phóng {Math.round(zoom * 100)}%</span>
            </div>
            <button
              ref={closeRef}
              type="button"
              className="receipt-lightbox-btn"
              onClick={closeViewer}
              aria-label="Đóng trình xem ảnh"
            >
              <Icon name="close" />
              <span>Đóng</span>
            </button>
          </div>

          <div
            className="receipt-lightbox-stage"
            onClick={(event) => {
              if (event.target === event.currentTarget) closeViewer();
            }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              alt={alt}
              src={src}
              className="receipt-lightbox-img"
              style={{
                transform: `scale(${zoom}) rotate(${rotation}deg)`,
              }}
            />
          </div>

          <div
            className="receipt-lightbox-toolbar"
            role="toolbar"
            aria-label="Điều khiển phóng to ảnh hóa đơn"
          >
            <button
              type="button"
              className="receipt-lightbox-btn"
              disabled={zoom <= MIN_VIEWER_ZOOM}
              onClick={() =>
                setZoom((current) => clampViewerZoom(current - VIEWER_ZOOM_STEP))
              }
              aria-label="Thu nhỏ"
            >
              <Icon name="minus" />
              <span>Thu nhỏ</span>
            </button>
            <button
              type="button"
              className="receipt-lightbox-btn"
              disabled={zoom >= MAX_VIEWER_ZOOM}
              onClick={() =>
                setZoom((current) => clampViewerZoom(current + VIEWER_ZOOM_STEP))
              }
              aria-label="Phóng to"
            >
              <Icon name="plus" />
              <span>Phóng to</span>
            </button>
            <button
              type="button"
              className="receipt-lightbox-btn"
              onClick={() => {
                setZoom(MIN_VIEWER_ZOOM);
                setRotation(0);
              }}
            >
              <span>100%</span>
            </button>
            <button
              type="button"
              className="receipt-lightbox-btn"
              onClick={() => setRotation((current) => nextRotationAngle(current))}
            >
              <span>Xoay 90°</span>
            </button>
            <span className="receipt-lightbox-kbd">
              Phím tắt: + / − thu phóng · R xoay · Esc đóng
            </span>
          </div>
        </div>
      ) : null}
    </div>
  );
}
