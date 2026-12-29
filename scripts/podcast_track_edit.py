#!/usr/bin/env python3
"""
Smart 9:16 Podcast Video Tracker & Layout Composer (1080x1920 @ 30fps).
Reads a JSON job spec and source video, detects cuts & YuNet faces, tracks active
speakers, builds 2-speaker vertical splits on multi-panel shots, and cleanly frames
cropped article/evidence shots over dark blurred studio backgrounds with exact frame-count
A/V sync across jump cuts.
"""
import json
import math
import os
import sys
import urllib.request
import cv2
import numpy as np

OUT_W = 1080
OUT_H = 1920
FPS = 30.0
YUNET_URL = "https://github.com/opencv/opencv_zoo/raw/main/models/face_detection_yunet/face_detection_yunet_2023mar.onnx"


def ensure_yunet(model_path: str) -> str:
    if not os.path.exists(model_path):
        os.makedirs(os.path.dirname(model_path), exist_ok=True)
        urllib.request.urlretrieve(YUNET_URL, model_path)
    return model_path


def clamp(v, lo, hi):
    return max(lo, min(hi, v))


def crop_aspect_around(frame, cx, cy, target_w, target_h, zoom=1.0, max_y=None):
    """Crop from source frame matching target aspect centered near (cx, cy) without going out of bounds."""
    h, w = frame.shape[:2]
    eff_h = h if max_y is None else min(h, max_y)
    aspect = target_w / float(target_h)
    # Maximize clean resolution up to eff_h while staying inside w
    if w / float(eff_h) >= aspect:
        ch = int(round(eff_h / zoom))
        cw = int(round(ch * aspect))
    else:
        cw = int(round(w / zoom))
        ch = int(round(cw / aspect))
    cw = max(64, min(w, cw))
    ch = max(64, min(eff_h, ch))
    x0 = int(round(clamp(cx - cw * 0.5, 0, w - cw)))
    # Place face/eye target slightly higher (0.36 from top) for better headroom + bottom caption zone
    y0 = int(round(clamp(cy - ch * 0.38, 0, eff_h - ch)))
    roi = frame[y0 : y0 + ch, x0 : x0 + cw]
    return cv2.resize(roi, (target_w, target_h), interpolation=cv2.INTER_LANCZOS4)


def make_blurred_backdrop(frame):
    """Create rich dark blurred studio backdrop (1080x1920) from a reference or current frame."""
    h, w = frame.shape[:2]
    cw = int(round(h * (OUT_W / OUT_H)))
    x0 = max(0, (w - cw) // 2)
    cropped = frame[:, x0 : x0 + cw]
    small = cv2.resize(cropped, (270, 480), interpolation=cv2.INTER_AREA)
    blurred = cv2.GaussianBlur(small, (51, 51), 0)
    darkened = (blurred.astype(np.float32) * 0.24).astype(np.uint8)
    return cv2.resize(darkened, (OUT_W, OUT_H), interpolation=cv2.INTER_LINEAR)


def render_evidence_frame(frame, backdrop, crop_box, progress, card_y_ratio=0.33):
    """Render cleanly cropped article/evidence box inside a rounded paper card over dark backdrop."""
    canvas = backdrop.copy()
    h, w = frame.shape[:2]
    if crop_box and len(crop_box) == 4:
        bx, by, bw, bh = [int(v) for v in crop_box]
        z = 1.0 + 0.055 * progress
    else:
        # Full-width uncropped 16:9 slide framing (trim only thin lower-third bar if 1080p)
        bx, by, bw, bh = 0, 0, w, min(h, 960)
        z = 1.0 + 0.025 * progress

    # Gentle progressive zoom inside crop box
    zw = int(bw / z)
    zh = int(bh / z)
    zx = int(clamp(bx + (bw - zw) * 0.5, 0, w - zw))
    zy = int(clamp(by + (bh - zh) * 0.5, 0, h - zh))
    roi = frame[zy : zy + zh, zx : zx + zw]

    card_w = 1008 if not crop_box else 972
    card_h = clamp(int(round(card_w * (zh / max(1, zw)))), 300, 820)
    resized = cv2.resize(roi, (card_w, card_h), interpolation=cv2.INTER_LANCZOS4)

    # Soft vignette/card shadow & rounded frame
    cx0 = (OUT_W - card_w) // 2
    cy0 = int(round((OUT_H - card_h) * card_y_ratio))

    # Drop shadow
    pad = 24
    sh_y0 = max(0, cy0 - pad)
    sh_y1 = min(OUT_H, cy0 + card_h + pad)
    sh_x0 = max(0, cx0 - pad)
    sh_x1 = min(OUT_W, cx0 + card_w + pad)
    canvas[sh_y0:sh_y1, sh_x0:sh_x1] = (canvas[sh_y0:sh_y1, sh_x0:sh_x1].astype(np.float32) * 0.45).astype(np.uint8)

    # Rounded mask overlay
    mask = np.zeros((card_h, card_w), dtype=np.uint8)
    r = 28
    cv2.rectangle(mask, (r, 0), (card_w - r, card_h), 255, -1)
    cv2.rectangle(mask, (0, r), (card_w, card_h - r), 255, -1)
    for px, py in [(r, r), (card_w - r, r), (r, card_h - r), (card_w - r, card_h - r)]:
        cv2.circle(mask, (px, py), r, 255, -1)

    inner = cv2.erode(mask, np.ones((5, 5), np.uint8))
    m2 = mask > 0
    ring = m2 & (inner == 0)

    dst = canvas[cy0 : cy0 + card_h, cx0 : cx0 + card_w]
    dst[m2] = resized[m2]
    dst[ring] = (148, 163, 184)
    return canvas


def detect_faces_scaled(det, frame):
    """Detect YuNet faces on 640x360 resize and scale bounding boxes back to full frame coordinates."""
    h, w = frame.shape[:2]
    sw, sh = 640, 360
    small = cv2.resize(frame, (sw, sh), interpolation=cv2.INTER_AREA)
    _, faces = det.detect(small)
    out = []
    if faces is None:
        return out
    sx, sy = w / float(sw), h / float(sh)
    for f in faces:
        fx, fy, fw, fh, score = float(f[0] * sx), float(f[1] * sy), float(f[2] * sx), float(f[3] * sy), float(f[14])
        if score >= 0.72:
            out.append((fx, fy, fw, fh, fx + fw * 0.5, fy + fh * 0.45, score))
    out.sort(key=lambda t: t[4])  # left-to-right
    return out


def hist_signature(frame):
    sm = cv2.resize(frame, (128, 72), interpolation=cv2.INTER_AREA)
    hsv = cv2.cvtColor(sm, cv2.COLOR_BGR2HSV)
    hist = cv2.calcHist([hsv], [0, 1], None, [16, 16], [0, 180, 0, 256])
    cv2.normalize(hist, hist)
    return hist


class CutReader:
    """Seeks once per cut and steps forward sequentially via grab()/retrieve()."""

    def __init__(self, cap, start_sec: float, src_fps: float):
        self.cap = cap
        self.dt_ms = 1000.0 / (src_fps if src_fps and src_fps > 0 else 30.0)
        self.cap.set(cv2.CAP_PROP_POS_MSEC, max(0.0, start_sec * 1000.0))
        ok, fr = self.cap.read()
        self.ok = ok and fr is not None
        self.fr = fr
        self.retrieved = True
        ms = self.cap.get(cv2.CAP_PROP_POS_MSEC)
        self.cur_ms = ms if ms and ms >= 0 else max(0.0, start_sec * 1000.0)

    def frame_at(self, src_sec: float):
        if not self.ok:
            return False, None
        target_ms = src_sec * 1000.0
        if target_ms + 2.0 * self.dt_ms < self.cur_ms:
            self.cap.set(cv2.CAP_PROP_POS_MSEC, max(0.0, target_ms))
            ok, fr = self.cap.read()
            self.ok = ok and fr is not None
            self.fr = fr
            self.retrieved = True
            ms = self.cap.get(cv2.CAP_PROP_POS_MSEC)
            self.cur_ms = ms if ms and ms >= 0 else target_ms
            return self.ok, self.fr

        while self.cur_ms + 0.55 * self.dt_ms < target_ms:
            if not self.cap.grab():
                break
            self.retrieved = False
            nxt_ms = self.cap.get(cv2.CAP_PROP_POS_MSEC)
            self.cur_ms = nxt_ms if nxt_ms and nxt_ms > self.cur_ms else (self.cur_ms + self.dt_ms)

        if not self.retrieved:
            ok2, fr2 = self.cap.retrieve()
            if ok2 and fr2 is not None:
                self.fr = fr2
            self.retrieved = True
        return True, self.fr


def main():
    if len(sys.argv) < 2:
        print("usage: podcast_track_edit.py <job.json>", file=sys.stderr)
        sys.exit(2)

    job = json.load(open(sys.argv[1], "r", encoding="utf-8"))
    src = job["src"]
    out_video = job["out_video"]
    out_thumb = job.get("out_thumb")
    out_last_frame = job.get("out_last_frame")
    cuts = job["cuts"]
    crossfade = float(job.get("crossfade", 0.04))
    yunet_path = ensure_yunet(job.get("yunet_path", os.path.expanduser("~/.cache/face_detection_yunet_2023mar.onnx")))

    os.makedirs(os.path.dirname(out_video), exist_ok=True)
    det = cv2.FaceDetectorYN.create(yunet_path, "", (640, 360), 0.72, 0.3, 5000)

    cap = cv2.VideoCapture(src)
    if not cap.isOpened():
        raise RuntimeError(f"Failed to open source video: {src}")
    src_fps = cap.get(cv2.CAP_PROP_FPS) or 30.0
    src_w = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH))
    src_h = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))

    # Build reference dark backdrop from first solo frame (or explicit backdropSec)
    ref_sec = float(job.get("backdropSec", cuts[0]["start"] + 0.5))
    cap.set(cv2.CAP_PROP_POS_MSEC, ref_sec * 1000.0)
    ok_ref, ref_frame = cap.read()
    backdrop = make_blurred_backdrop(ref_frame) if ok_ref else np.full((OUT_H, OUT_W, 3), 12, dtype=np.uint8)

    # Calculate exact timeline windows accounting for audio acrossfade overlap so A/V never drifts
    # Total duration matches sum(d_i) - crossfade * (N - 1)
    n_cuts = len(cuts)
    raw_durs = [float(c["end"]) - float(c["start"]) for c in cuts]
    eff_durs = []
    for i, d in enumerate(raw_durs):
        # Deduct half-crossfade from start/end boundaries identically to audio acrossfade
        trim_l = crossfade * 0.5 if i > 0 else 0.0
        trim_r = crossfade * 0.5 if i < n_cuts - 1 else 0.0
        eff_durs.append(max(0.2, d - trim_l - trim_r))

    total_dur = sum(eff_durs)
    total_frames = int(round(total_dur * FPS))

    # Pre-scan sub-shots & face tracks per cut
    fourcc = cv2.VideoWriter_fourcc(*"mp4v")
    tmp_raw_mp4 = out_video + ".tmp.mp4"
    writer = cv2.VideoWriter(tmp_raw_mp4, fourcc, FPS, (OUT_W, OUT_H))

    written_frames = 0
    best_thumb_frame = None
    best_thumb_score = -1.0
    last_frame = None

    cum_t = 0.0
    for ci, cut in enumerate(cuts):
        trim_l = crossfade * 0.5 if ci > 0 else 0.0
        c_start = float(cut["start"]) + trim_l
        eff_dur = eff_durs[ci]
        cum_t += eff_dur
        target_written = int(round(cum_t * FPS)) if ci < n_cuts - 1 else total_frames
        n_frames = max(1, target_written - written_frames)

        layout_hint = cut.get("layout", "auto")
        max_y = int(cut.get("cleanMaxY", 912))  # Trim white bottom lower-third strip by default on TWiT/studio frames
        freeze_after = cut.get("freezeAtLocalSec")

        # Sample frames sequentially inside this cut to find camera sub-cuts & face coordinates
        sample_step = 4
        samples = []
        prev_h = None
        sample_reader = CutReader(cap, c_start, src_fps)
        for fidx in range(0, n_frames, sample_step):
            local_sec = min(eff_dur - 0.02, fidx / FPS)
            if freeze_after is not None:
                local_sec = min(local_sec, float(freeze_after))
            src_sec = c_start + local_sec
            ok, fr = sample_reader.frame_at(src_sec)
            if not ok or fr is None:
                continue
            hs = hist_signature(fr)
            cut_jump = prev_h is not None and cv2.compareHist(prev_h, hs, cv2.HISTCMP_BHATTACHARYYA) > 0.28
            prev_h = hs
            faces = detect_faces_scaled(det, fr)
            samples.append({"fidx": fidx, "cut_jump": cut_jump, "faces": faces})

        # Track smooth EMA face center for solo, and panels for split-2
        ema_cx, ema_cy = src_w * 0.5, src_h * 0.42
        half_h = 954
        seam_h = 12  # total = 954 + 12 + 954 = 1920

        # Resolve per-sample anchor
        anchor_map = {}
        last_mode = None
        for idx_s, s in enumerate(samples):
            faces = s["faces"]
            prev_zero = idx_s > 0 and len(samples[idx_s - 1]["faces"]) == 0
            next_zero = (idx_s + 1 < len(samples)) and len(samples[idx_s + 1]["faces"]) == 0
            sustained_zero = len(faces) == 0 and (prev_zero or next_zero or len(samples) == 1)
            if layout_hint == "evidence" or (layout_hint == "auto" and sustained_zero):
                mode = "evidence"
            elif layout_hint == "split-2" or (layout_hint == "auto" and len(faces) >= 2 and abs(faces[-1][4] - faces[0][4]) > src_w * 0.25):
                mode = "split-2"
            else:
                mode = "solo"

            if mode == "solo" and faces:
                # Choose largest confident face (or closest to center)
                best = max(faces, key=lambda t: t[2] * t[3] * t[6])
                if s["cut_jump"] or last_mode != "solo":
                    ema_cx, ema_cy = best[4], best[5]
                else:
                    ema_cx = ema_cx * 0.72 + best[4] * 0.28
                    ema_cy = ema_cy * 0.72 + best[5] * 0.28
            last_mode = mode
            anchor_map[s["fidx"]] = (mode, ema_cx, ema_cy, faces)

        # Render every frame in this cut cleanly via single sequential reader
        cur_mode, cur_cx, cur_cy, cur_faces = ("solo", src_w * 0.5, src_h * 0.42, [])
        render_reader = CutReader(cap, c_start, src_fps)
        for fidx in range(n_frames):
            if fidx in anchor_map:
                cur_mode, cur_cx, cur_cy, cur_faces = anchor_map[fidx]

            p = fidx / max(1, n_frames - 1)
            local_sec = min(eff_dur - 0.01, fidx / FPS)
            if freeze_after is not None:
                local_sec = min(local_sec, float(freeze_after))
            src_sec = c_start + local_sec
            ok, fr = render_reader.frame_at(src_sec)
            if not ok or fr is None:
                fr = ref_frame if ok_ref and ref_frame is not None else np.zeros((src_h, src_w, 3), dtype=np.uint8)

            if cur_mode == "evidence":
                out_fr = render_evidence_frame(fr, backdrop, cut.get("screenCrop"), p)
            elif cur_mode == "split-2":
                # Configurable splitPanels or auto leftmost + rightmost speaker panels (cropping y=152..872 on 3-up studio frames)
                panels = cut.get("splitPanels")
                if panels and len(panels) >= 2:
                    pa, pb = panels[0], panels[1]
                    fa_crop = fr[pa[1] : pa[1] + pa[3], pa[0] : pa[0] + pa[2]]
                    fb_crop = fr[pb[1] : pb[1] + pb[3], pb[0] : pb[0] + pb[2]]
                    top_z = 1.02 + 0.05 * p
                    bot_z = 1.02 + 0.03 * p
                    # Fit aspect 1080 / 954 neatly around center
                    top_img = crop_aspect_around(fa_crop, fa_crop.shape[1] * 0.5, fa_crop.shape[0] * 0.45, OUT_W, half_h, zoom=top_z)
                    bot_img = crop_aspect_around(fb_crop, fb_crop.shape[1] * 0.5, fb_crop.shape[0] * 0.45, OUT_W, half_h, zoom=bot_z)
                else:
                    left_f = cur_faces[0] if len(cur_faces) >= 2 else (src_w * 0.2, src_h * 0.45, 200, 250, src_w * 0.2, src_h * 0.45, 1.0)
                    right_f = cur_faces[-1] if len(cur_faces) >= 2 else (src_w * 0.8, src_h * 0.45, 200, 250, src_w * 0.8, src_h * 0.45, 1.0)
                    panel_w = src_w // 3 if len(cur_faces) >= 3 else src_w // 2
                    ax0 = int(clamp(left_f[4] - panel_w * 0.5, 0, src_w - panel_w))
                    bx0 = int(clamp(right_f[4] - panel_w * 0.5, 0, src_w - panel_w))
                    ay0, ay1 = 152, min(874, src_h)
                    fa_crop = fr[ay0:ay1, ax0 : ax0 + panel_w]
                    fb_crop = fr[ay0:ay1, bx0 : bx0 + panel_w]
                    top_img = crop_aspect_around(fa_crop, fa_crop.shape[1] * 0.5, fa_crop.shape[0] * 0.42, OUT_W, half_h, zoom=1.02 + 0.05 * p)
                    bot_img = crop_aspect_around(fb_crop, fb_crop.shape[1] * 0.5, fb_crop.shape[0] * 0.42, OUT_W, half_h, zoom=1.02 + 0.03 * p)

                out_fr = np.zeros((OUT_H, OUT_W, 3), dtype=np.uint8)
                out_fr[0:half_h, :] = top_img
                out_fr[half_h : half_h + seam_h, :] = (24, 24, 34)
                cv2.line(out_fr, (0, half_h + seam_h // 2), (OUT_W, half_h + seam_h // 2), (250, 204, 21), 4)
                out_fr[half_h + seam_h : OUT_H, :] = bot_img
                if best_thumb_frame is None and p >= 0.4:
                    best_thumb_frame = out_fr.copy()
            else:
                # Solo face-tracked 9:16 portrait + subtle progressive zoom
                zoom = 1.0 + 0.065 * p
                out_fr = crop_aspect_around(fr, cur_cx, cur_cy, OUT_W, OUT_H, zoom=zoom, max_y=max_y)
                # Track crisp peak expression thumbnail frame across all solo cuts (preferring punchline cut)
                if cur_faces:
                    sc = max(f[2] * f[3] * f[6] for f in cur_faces) + (1e6 if ci == n_cuts - 1 and 0.35 < p < 0.85 else 0)
                    if sc > best_thumb_score:
                        best_thumb_score = sc
                        best_thumb_frame = out_fr.copy()

            writer.write(out_fr)
            last_frame = out_fr
            written_frames += 1

    writer.release()
    cap.release()

    # Re-encode tmp_raw_mp4 to browser/Remotion-friendly H.264 yuv420p bt709
    import subprocess
    subprocess.run(
        [
            "ffmpeg", "-y", "-loglevel", "error", "-i", tmp_raw_mp4,
            "-c:v", "libx264", "-preset", "fast", "-crf", "16",
            "-pix_fmt", "yuv420p", "-colorspace", "bt709", "-movflags", "+faststart",
            out_video,
        ],
        check=True,
    )
    os.remove(tmp_raw_mp4)

    thumb_out_img = best_thumb_frame if best_thumb_frame is not None else last_frame
    if out_thumb and thumb_out_img is not None:
        os.makedirs(os.path.dirname(out_thumb), exist_ok=True)
        cv2.imwrite(out_thumb, thumb_out_img, [cv2.IMWRITE_JPEG_QUALITY, 93])
    if out_last_frame and last_frame is not None:
        os.makedirs(os.path.dirname(out_last_frame), exist_ok=True)
        cv2.imwrite(out_last_frame, last_frame, [cv2.IMWRITE_JPEG_QUALITY, 92])

    print(json.dumps({
        "out_video": out_video,
        "frames": written_frames,
        "duration": round(written_frames / FPS, 3),
        "thumb": out_thumb if best_thumb_frame is not None else None,
        "last_frame": out_last_frame if last_frame is not None else None,
    }))


if __name__ == "__main__":
    main()
