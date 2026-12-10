const MAX_PATH_VERTICES = 240;
const DEFAULT_MIN_LABEL_GAP = 48;

// Evenly distribute axis labels from first to last point while guaranteeing enough horizontal space to avoid overlap.
const pickLabelPoints = (points, maxLabels, minLabelGap) => {
  if (points.length <= 1) return points;
  const lastIndex = points.length - 1;
  if (points[lastIndex].x - points[0].x < minLabelGap) return [points[0]];
  const maxCount = Math.min(points.length, Math.max(2, maxLabels));
  for (let count = maxCount; count >= 2; count -= 1) {
    const indices = [];
    for (let step = 0; step < count; step += 1) {
      const index = Math.round((step * lastIndex) / (count - 1));
      if (indices[indices.length - 1] !== index) indices.push(index);
    }
    if (indices.length < 2) continue;
    let fits = true;
    for (let i = 1; i < indices.length; i += 1) {
      if (points[indices[i]].x - points[indices[i - 1]].x < minLabelGap) {
        fits = false;
        break;
      }
    }
    if (fits) return indices.map((index) => points[index]);
  }
  return [points[0], points[lastIndex]];
};

// Preserve visual peaks and valleys while bounding SVG polyline/polygon vertex count on multi-year series.
const samplePathPoints = (points, maxVertices = MAX_PATH_VERTICES) => {
  if (points.length <= maxVertices || maxVertices < 4) return points;
  const interior = points.slice(1, -1);
  const bucketCount = Math.max(1, Math.floor((maxVertices - 2) / 2));
  const bucketSize = interior.length / bucketCount;
  const sampled = [points[0]];

  for (let bucket = 0; bucket < bucketCount; bucket += 1) {
    const start = Math.floor(bucket * bucketSize);
    const end = Math.min(interior.length, Math.floor((bucket + 1) * bucketSize));
    if (start >= end) continue;
    let minPoint = interior[start];
    let maxPoint = interior[start];
    let minIndex = start;
    let maxIndex = start;
    for (let index = start + 1; index < end; index += 1) {
      const candidate = interior[index];
      if (candidate.y < minPoint.y) {
        minPoint = candidate;
        minIndex = index;
      }
      if (candidate.y > maxPoint.y) {
        maxPoint = candidate;
        maxIndex = index;
      }
    }
    if (minIndex === maxIndex) {
      sampled.push(minPoint);
    } else if (minIndex < maxIndex) {
      sampled.push(minPoint, maxPoint);
    } else {
      sampled.push(maxPoint, minPoint);
    }
  }

  sampled.push(points[points.length - 1]);
  return sampled;
};

// Geometry only: Web pointer events and native touch events stay in their platform views.
export const buildTrendChart = (days, {
  width = 760,
  height = 300,
  padding = { top: 24, right: 22, bottom: 48, left: 12 },
  maxLabels = 7,
  maxPathVertices = MAX_PATH_VERTICES,
  minLabelGap = DEFAULT_MIN_LABEL_GAP
} = {}) => {
  const chartWidth = Math.max(1, width - padding.left - padding.right);
  const chartHeight = Math.max(1, height - padding.top - padding.bottom);
  let maxAmount = 1;
  for (const day of days) {
    const amountCents = Number(day.amountCents || 0);
    if (amountCents > maxAmount) maxAmount = amountCents;
  }
  const points = days.map((day, index) => ({
    ...day,
    x: padding.left + chartWidth * (days.length <= 1 ? 0.5 : index / (days.length - 1)),
    y: padding.top + chartHeight * (1 - Number(day.amountCents || 0) / maxAmount)
  }));
  const pathPoints = samplePathPoints(points, maxPathVertices);
  const linePoints = pathPoints.map(({ x, y }) => `${x},${y}`).join(' ');
  const labelStep = Math.max(1, Math.ceil((days.length - 1) / Math.max(1, maxLabels - 1)));
  const labelPoints = pickLabelPoints(points, maxLabels, minLabelGap);
  return {
    width,
    height,
    padding,
    chartWidth,
    chartHeight,
    points,
    linePoints,
    areaPoints: pathPoints.length
      ? `${pathPoints[0].x},${padding.top + chartHeight} ${linePoints} ${pathPoints[pathPoints.length - 1].x},${padding.top + chartHeight}`
      : '',
    labelStep,
    labelPoints
  };
};

export const findNearestTrendPoint = (points, x) => {
  if (!points.length) return null;
  let nearest = 0;
  let minDistance = Math.abs(points[0].x - x);
  for (let index = 1; index < points.length; index += 1) {
    const distance = Math.abs(points[index].x - x);
    if (distance < minDistance) {
      minDistance = distance;
      nearest = index;
    }
  }
  return nearest;
};
