/** Shorten a radial label to fit between the hub and rim. */
function fitLabel(ctx: CanvasRenderingContext2D, text: string, width: number) {
  if (ctx.measureText(text).width <= width) return text;
  let label = text;
  while (label && ctx.measureText(label + '…').width > width) label = label.slice(0, -1);
  return label + '…';
}

export function drawWheel(
  ctx: CanvasRenderingContext2D,
  options: string[],
  colors: string[],
  size: number,
  weights: number[],
) {
  const radius = size / 2;
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  ctx.clearRect(0, 0, size, size);
  ctx.save();
  ctx.translate(radius, radius);

  let start = 0;
  for (let i = 0; i < options.length && total > 0; i++) {
    const weight = weights[i] ?? 0;
    if (weight <= 0) continue;
    const arc = 2 * Math.PI * weight / total;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, radius, start, start + arc);
    ctx.closePath();
    ctx.fillStyle = colors[i] ?? '#c6becd';
    ctx.fill();
    if (arc < Math.PI * 2) {
      ctx.lineWidth = size / 480;
      ctx.strokeStyle = 'rgba(255, 249, 246, 0.7)';
      ctx.stroke();
    }

    const fontSize = Math.min(size * 0.036, arc * radius * 0.52);
    if (fontSize >= size * 0.021) {
      const middle = start + arc / 2;
      const leftSide = Math.cos(middle) < 0;
      ctx.save();
      ctx.rotate(middle);
      ctx.translate(radius * 0.88, 0);
      if (leftSide) ctx.rotate(Math.PI);
      ctx.fillStyle = '#332f3c';
      ctx.textAlign = leftSide ? 'left' : 'right';
      ctx.textBaseline = 'middle';
      ctx.font = `600 ${fontSize}px system-ui, sans-serif`;
      ctx.fillText(fitLabel(ctx, options[i] ?? '', radius * 0.63), 0, 0);
      ctx.restore();
    }
    start += arc;
  }

  // A fine inner rule defines the face; tick marks stay distinct from sector boundaries.
  ctx.beginPath();
  ctx.arc(0, 0, radius * 0.95, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(79, 61, 80, 0.18)';
  ctx.lineWidth = size / 650;
  ctx.stroke();
  for (let tick = 0; tick < 60; tick++) {
    ctx.save();
    ctx.rotate(tick * Math.PI / 30);
    ctx.beginPath();
    ctx.moveTo(radius * (tick % 5 === 0 ? 0.958 : 0.974), 0);
    ctx.lineTo(radius * 0.989, 0);
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();
}
