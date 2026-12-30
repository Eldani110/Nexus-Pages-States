import type { DuplicateCheckResult, DuplicateMatch, StatusCategory } from '../../shared/types.js';

const STOPWORDS = new Set([
  'de', 'la', 'el', 'en', 'y', 'a', 'los', 'las', 'del', 'un', 'una', 'unos', 'unas',
  'por', 'para', 'con', 'sin', 'sobre', 'como', 'que', 'se', 'su', 'sus', 'al', 'lo',
  'es', 'son', 'tu', 'tus', 'mi', 'mis', 'mas', 'muy', 'the', 'of', 'and', 'to', 'in',
  'for', 'on', 'with', 'how', 'is', 'are', 'a', 'an',
]);

export function normalizeText(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function tokenize(normalized: string): string[] {
  if (!normalized) return [];
  const raw = normalized.split(' ').filter((w) => w.length >= 2);
  const filtered = raw.filter((w) => !STOPWORDS.has(w));
  return filtered.length > 0 ? filtered : raw;
}

function jaccardTokens(aTokens: string[], bTokens: string[]): number {
  if (aTokens.length === 0 || bTokens.length === 0) return 0;
  const setA = new Set(aTokens);
  const setB = new Set(bTokens);
  let intersection = 0;
  for (const t of setA) {
    if (setB.has(t)) intersection++;
  }
  const union = setA.size + setB.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

function diceBigrams(a: string, b: string): number {
  const s1 = a.replace(/\s+/g, '');
  const s2 = b.replace(/\s+/g, '');
  if (s1.length < 2 || s2.length < 2) return s1 === s2 ? 1 : 0;
  const bigramsA = new Map<string, number>();
  for (let i = 0; i < s1.length - 1; i++) {
    const bg = s1.slice(i, i + 2);
    bigramsA.set(bg, (bigramsA.get(bg) ?? 0) + 1);
  }
  let intersection = 0;
  for (let i = 0; i < s2.length - 1; i++) {
    const bg = s2.slice(i, i + 2);
    const count = bigramsA.get(bg) ?? 0;
    if (count > 0) {
      intersection++;
      bigramsA.set(bg, count - 1);
    }
  }
  return (2 * intersection) / (s1.length - 1 + s2.length - 1);
}

export function computeTitleSimilarity(rawA: string, rawB: string): number {
  const a = normalizeText(rawA);
  const b = normalizeText(rawB);
  if (!a || !b) return 0;
  if (a === b) return 1;

  const tokensA = tokenize(a);
  const tokensB = tokenize(b);
  const jaccard = jaccardTokens(tokensA, tokensB);
  const dice = diceBigrams(a, b);

  // Containment boost if one title is a clear subset of another with at least 3 meaningful tokens
  let containment = 0;
  if (tokensA.length >= 3 && tokensB.length >= 3) {
    const setA = new Set(tokensA);
    const setB = new Set(tokensB);
    let shared = 0;
    for (const t of setA) {
      if (setB.has(t)) shared++;
    }
    const minLen = Math.min(setA.size, setB.size);
    const ratio = minLen > 0 ? shared / minLen : 0;
    if (ratio >= 0.85) {
      containment = 0.82;
    }
  }

  return Number(Math.max(jaccard, dice * 0.92, containment).toFixed(4));
}

export interface HistoricalItemRef {
  id: string;
  title: string;
  normalizedTitle: string;
  statusId: string;
  statusLabel: string;
  statusCategory: StatusCategory;
  rejectionReason: string | null;
  sessionId: string | null;
  fields: Record<string, unknown>;
}

export function evaluateDuplicate(
  candidate: string,
  historical: HistoricalItemRef[],
  options?: { duplicateThreshold?: number; similarThreshold?: number }
): DuplicateCheckResult {
  const dupThreshold = options?.duplicateThreshold ?? 0.8;
  const simThreshold = options?.similarThreshold ?? 0.58;
  const normCandidate = normalizeText(candidate);

  let bestScore = 0;
  let bestMatch: HistoricalItemRef | null = null;

  for (const item of historical) {
    if (normCandidate && item.normalizedTitle === normCandidate) {
      bestScore = 1;
      bestMatch = item;
      break;
    }
    const score = computeTitleSimilarity(candidate, item.title);
    if (score > bestScore) {
      bestScore = score;
      bestMatch = item;
    }
  }

  const isDuplicate = bestScore >= dupThreshold;
  const isSimilar = bestScore >= simThreshold;

  const match: DuplicateMatch | null =
    bestMatch && isSimilar
      ? {
          id: bestMatch.id,
          title: bestMatch.title,
          status: bestMatch.statusId,
          statusLabel: bestMatch.statusLabel,
          statusCategory: bestMatch.statusCategory,
          rejectionReason: bestMatch.rejectionReason,
          sessionId: bestMatch.sessionId,
          fields: bestMatch.fields,
        }
      : null;

  return {
    candidate,
    isDuplicate,
    isSimilar,
    score: bestScore,
    match,
  };
}
