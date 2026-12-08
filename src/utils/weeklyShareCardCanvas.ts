import type { WeeklyShareCardPayload } from './weeklyShareCardBuilder';

const FONT_FAMILY =
  "'Be Vietnam Pro', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

export function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = (text ?? '').trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [''];
  const lines: string[] = [];
  let currentLine = words[0];

  for (let i = 1; i < words.length; i += 1) {
    const candidate = `${currentLine} ${words[i]}`;
    if (ctx.measureText(candidate).width <= maxWidth) {
      currentLine = candidate;
    } else {
      lines.push(currentLine);
      currentLine = words[i];
    }
  }
  lines.push(currentLine);
  return lines;
}

/**
 * Vẽ Thẻ Báo cáo Tuần trực quan lên HTML5 Canvas 2D thuần (1080px wide, 0 thư viện ngoài)
 * sẵn sàng xuất .PNG hoặc copy thẳng vào Zalo / Messenger.
 */
export function renderWeeklyShareCardToCanvas(
  canvas: HTMLCanvasElement,
  card: WeeklyShareCardPayload
): void {
  const width = 1080;
  const paddingX = 64;
  const contentWidth = width - paddingX * 2;

  const tempCtx = canvas.getContext('2d');
  if (!tempCtx) return;

  // Pre-measure dynamic sections so Vietnamese multi-line text never overflows
  tempCtx.font = `500 28px ${FONT_FAMILY}`;
  const highlightBlocks = card.highlights.map((h) =>
    wrapCanvasText(tempCtx, h, contentWidth - 110)
  );
  const focusBlocks = card.nextWeekFocus.map((f) =>
    wrapCanvasText(tempCtx, f, contentWidth - 110)
  );
  tempCtx.font = `italic 600 26px ${FONT_FAMILY}`;
  const quoteLines = wrapCanvasText(tempCtx, `“${card.encouragementQuote}”`, contentWidth - 80);

  const highlightsBodyHeight =
    highlightBlocks.reduce((sum, lines) => sum + lines.length * 40 + 22, 0) + 84;
  const focusBodyHeight =
    focusBlocks.reduce((sum, lines) => sum + lines.length * 40 + 22, 0) + 84;
  const quoteBoxHeight = quoteLines.length * 36 + 52;

  const headerHeight = 320;
  const kpiHeight = 205;
  const footerHeight = 96;
  const gapsTotal = 28 * 5 + 40;
  const totalHeight = Math.max(
    1180,
    headerHeight +
      kpiHeight +
      highlightsBodyHeight +
      focusBodyHeight +
      quoteBoxHeight +
      footerHeight +
      gapsTotal
  );

  canvas.width = width;
  canvas.height = totalHeight;

  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // 1. Background canvas fill
  ctx.fillStyle = '#F4F6FB';
  ctx.fillRect(0, 0, width, totalHeight);

  // 2. Hero Header Gradient Banner
  const headerGrad = ctx.createLinearGradient(0, 0, width, headerHeight);
  headerGrad.addColorStop(0, '#16151B');
  headerGrad.addColorStop(0.55, '#251F52');
  headerGrad.addColorStop(1, '#3730A3');
  drawRoundedRect(ctx, 32, 32, width - 64, headerHeight - 32, 34);
  ctx.fillStyle = headerGrad;
  ctx.fill();

  // Subtle decorative glow circle inside header
  ctx.save();
  drawRoundedRect(ctx, 32, 32, width - 64, headerHeight - 32, 34);
  ctx.clip();
  const glow = ctx.createRadialGradient(width - 140, 80, 10, width - 140, 80, 220);
  glow.addColorStop(0, 'rgba(251, 191, 36, 0.25)');
  glow.addColorStop(1, 'rgba(251, 191, 36, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(width - 380, 0, 380, headerHeight);
  ctx.restore();

  // Header Badge Pill
  ctx.font = `700 22px ${FONT_FAMILY}`;
  const pillText = `THẺ TỔNG KẾT TUẦN HỌC  ·  ${card.periodLabel}`;
  const pillW = Math.min(contentWidth, ctx.measureText(pillText).width + 48);
  drawRoundedRect(ctx, paddingX, 66, pillW, 46, 23);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.fill();
  ctx.fillStyle = '#FDE68A';
  ctx.textBaseline = 'middle';
  ctx.fillText(pillText, paddingX + 24, 90);

  // Student Name
  ctx.font = `800 50px ${FONT_FAMILY}`;
  ctx.fillStyle = '#FFFFFF';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(card.studentName, paddingX, 184);

  // Class + Target subtitle
  ctx.font = `600 27px ${FONT_FAMILY}`;
  ctx.fillStyle = '#CBD5E1';
  ctx.fillText(`${card.classLabel}  •  ${card.targetLabel}`, paddingX, 236);

  // Small subcaption
  ctx.font = `500 22px ${FONT_FAMILY}`;
  ctx.fillStyle = '#A5B4FC';
  ctx.fillText('Báo cáo tiến bộ 1-kèm-1 dành cho Học viên & Phụ huynh', paddingX, 282);

  // 3. KPI Row (3 crisp cards)
  let cursorY = headerHeight + 28;
  const kpiGap = 22;
  const kpiWidth = (contentWidth - kpiGap * 2) / 3;

  const kpiCards = [
    {
      label: 'BÀI LUYỆN TUẦN QUA',
      value: `${card.volume.completedTasksCount} bài`,
      sub: `${card.volume.answeredQuestionsCount} câu hỏi đã làm`,
      accent: '#4F46E5',
      bgTint: '#EEF2FF',
    },
    {
      label: 'TỪ VỰNG GHI NHỚ',
      value: `${card.volume.vocabReviewedThisWeekCount} từ`,
      sub: `${card.volume.vocabOnScheduleTotal} từ giữ đúng lịch`,
      accent: '#0D9488',
      bgTint: '#CCFBF1',
    },
    {
      label: 'ĐỘ ĐỀU ĐẶN',
      value: `${card.volume.activeDaysCount}/7 ngày`,
      sub:
        card.volume.streakDays > 1
          ? `Chuỗi ${card.volume.streakDays} ngày liên tiếp`
          : 'Mỗi ngày 15 phút tập trung',
      accent: '#D97706',
      bgTint: '#FEF3C7',
    },
  ];

  kpiCards.forEach((kpi, idx) => {
    const x = paddingX + idx * (kpiWidth + kpiGap);
    drawRoundedRect(ctx, x, cursorY, kpiWidth, kpiHeight, 24);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#E2E8F0';
    ctx.stroke();

    // Accent strip top
    drawRoundedRect(ctx, x + 22, cursorY + 20, 56, 8, 4);
    ctx.fillStyle = kpi.accent;
    ctx.fill();

    ctx.font = `700 20px ${FONT_FAMILY}`;
    ctx.fillStyle = '#64748B';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(kpi.label, x + 22, cursorY + 64);

    ctx.font = `800 44px ${FONT_FAMILY}`;
    ctx.fillStyle = '#0F172A';
    ctx.fillText(kpi.value, x + 22, cursorY + 124);

    ctx.font = `600 22px ${FONT_FAMILY}`;
    ctx.fillStyle = '#475569';
    ctx.fillText(kpi.sub, x + 22, cursorY + 168);
  });

  cursorY += kpiHeight + 28;

  // 4. Highlights Section
  drawRoundedRect(ctx, paddingX, cursorY, contentWidth, highlightsBodyHeight, 26);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#A7F3D0';
  ctx.stroke();

  ctx.font = `800 26px ${FONT_FAMILY}`;
  ctx.fillStyle = '#065F46';
  ctx.fillText('✨  ĐIỂM SÁNG TIẾN BỘ TUẦN QUA', paddingX + 32, cursorY + 52);

  let lineY = cursorY + 102;
  highlightBlocks.forEach((lines) => {
    // Check badge circle
    ctx.beginPath();
    ctx.arc(paddingX + 46, lineY - 9, 13, 0, Math.PI * 2);
    ctx.fillStyle = '#D1FAE5';
    ctx.fill();
    ctx.font = `800 18px ${FONT_FAMILY}`;
    ctx.fillStyle = '#059669';
    ctx.fillText('✓', paddingX + 39, lineY - 3);

    ctx.font = `500 28px ${FONT_FAMILY}`;
    ctx.fillStyle = '#1E293B';
    lines.forEach((line, lIdx) => {
      ctx.fillText(line, paddingX + 78, lineY + lIdx * 40);
    });
    lineY += lines.length * 40 + 22;
  });

  cursorY += highlightsBodyHeight + 28;

  // 5. Next Week Focus Section
  drawRoundedRect(ctx, paddingX, cursorY, contentWidth, focusBodyHeight, 26);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#DDD6FE';
  ctx.stroke();

  ctx.font = `800 26px ${FONT_FAMILY}`;
  ctx.fillStyle = '#4C1D95';
  ctx.fillText('🎯  TRỌNG TÂM TUẦN TỚI (1–2 MỤC TIÊU)', paddingX + 32, cursorY + 52);

  lineY = cursorY + 102;
  focusBlocks.forEach((lines, idx) => {
    ctx.beginPath();
    ctx.arc(paddingX + 46, lineY - 9, 14, 0, Math.PI * 2);
    ctx.fillStyle = '#EDE9FE';
    ctx.fill();
    ctx.font = `800 19px ${FONT_FAMILY}`;
    ctx.fillStyle = '#6D28D9';
    ctx.fillText(String(idx + 1), paddingX + 41, lineY - 3);

    ctx.font = `600 28px ${FONT_FAMILY}`;
    ctx.fillStyle = '#1E293B';
    lines.forEach((line, lIdx) => {
      ctx.fillText(line, paddingX + 78, lineY + lIdx * 40);
    });
    lineY += lines.length * 40 + 22;
  });

  cursorY += focusBodyHeight + 28;

  // 6. Motivation Quote Strip
  drawRoundedRect(ctx, paddingX, cursorY, contentWidth, quoteBoxHeight, 22);
  ctx.fillStyle = '#EEF2FF';
  ctx.fill();
  ctx.font = `italic 600 26px ${FONT_FAMILY}`;
  ctx.fillStyle = '#312E81';
  quoteLines.forEach((line, lIdx) => {
    ctx.fillText(line, paddingX + 36, cursorY + 46 + lIdx * 36);
  });

  // 7. Footer
  const footerY = totalHeight - 46;
  ctx.font = `700 22px ${FONT_FAMILY}`;
  ctx.fillStyle = '#64748B';
  ctx.fillText('TOEIC 1-1 Coach Studio · Đồng hành từng bước tiến bộ', paddingX, footerY);

  const dateText = `Xuất ngày ${new Date(card.generatedAtIso).toLocaleDateString('vi-VN')}`;
  const dateWidth = ctx.measureText(dateText).width;
  ctx.fillText(dateText, width - paddingX - dateWidth, footerY);
}

export function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        reject(new Error('Không thể tạo ảnh PNG từ Canvas.'));
        return;
      }
      resolve(blob);
    }, 'image/png');
  });
}

export async function downloadWeeklyCardPng(
  canvas: HTMLCanvasElement,
  filename: string
): Promise<void> {
  const blob = await canvasToPngBlob(canvas);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export async function copyWeeklyCardImageToClipboard(
  canvas: HTMLCanvasElement
): Promise<'copied' | 'unsupported'> {
  if (
    typeof navigator === 'undefined' ||
    !navigator.clipboard ||
    typeof navigator.clipboard.write !== 'function' ||
    typeof ClipboardItem === 'undefined'
  ) {
    return 'unsupported';
  }
  const blob = await canvasToPngBlob(canvas);
  const item = new ClipboardItem({ 'image/png': blob });
  await navigator.clipboard.write([item]);
  return 'copied';
}
