import { pinyin } from "pinyin-pro";

export interface SearchContext {
  offeringCollege?: string;
  school?: string;
  term?: string;
  courseNature?: string;
  assessmentMethod?: string;
  credit?: number;
}

export interface SearchTitleEvidence {
  title: string;
  kind: "course" | "material";
  source: string;
}

export interface SearchCourse {
  code: string;
  name: string;
  hasMaterial: boolean;
  aliases?: readonly string[];
  relatedTitles?: readonly SearchTitleEvidence[];
  offeringColleges?: readonly string[];
  schools?: readonly string[];
  terms?: readonly string[];
  contexts?: readonly SearchContext[];
  fileCount?: number;
  bytes?: number;
  repoId?: string;
  attributeLabels?: readonly string[];
  resourceStatus?: "pending_resources";
}

export interface SearchOptions {
  offeringCollege?: string;
  school?: string;
  term?: string;
  courseNature?: string;
  assessmentMethod?: string;
  credit?: number;
  material?: "all" | "available" | "missing";
  sort?: "relevance" | "name" | "credit-desc" | "credit-asc";
  limit?: number;
}

export type SearchTier = "code" | "exact-name" | "substring" | "pinyin" | "subsequence" | "fuzzy" | "all";
export interface SearchHit<T> {
  course: T;
  tier: SearchTier;
  score: number;
  reason: string;
  matchedText?: string;
  editDistance?: number;
  effectiveCredit?: number;
}
export interface SearchSuggestion<T> {
  course: T;
  strength: "weak";
  evidence: SearchTitleEvidence;
  matchTier: SearchTier;
  score: number;
  reason: string;
  editDistance?: number;
  effectiveCredit?: number;
}
export interface CourseSearchEngine<T> {
  search(query: string, options?: SearchOptions): T[];
  searchDetailed(query: string, options?: SearchOptions): SearchHit<T>[];
  suggestRelated(query: string, options?: SearchOptions): SearchSuggestion<T>[];
}

interface NameKey {
  compact: string;
  pinyin?: { full: string; initials: string };
}
interface IndexedName { original: string; alias: boolean; key: NameKey }
interface IndexedTitle { evidence: SearchTitleEvidence; names: IndexedName[] }
interface Entry<T> { course: T; order: number; code: string; compactCode: string; names: IndexedName[]; relatedTitles?: IndexedTitle[] }
interface Ranked<T> { entry: Entry<T>; match: Match; credit?: number; evidence?: SearchTitleEvidence }
interface Match { tier: SearchTier; score: number; reason: string; matchedText?: string; editDistance?: number }
interface EditPart { edits: number; start: number; end: number; text: string }
interface Query {
  compact: string; folded: string; tokens: string[]; bigrams: Set<string>; latin: boolean; digits: string[];
  chars: string[]; han: boolean; phonetic?: string;
  approximations?: Map<NameKey, { part: EditPart; sameSound: boolean } | undefined>;
}

const collator = new Intl.Collator("zh-CN", { numeric: true, sensitivity: "base" });
const contextKeys = ["offeringCollege", "school", "term", "courseNature", "assessmentMethod", "credit"] as const;
const tierValue: Record<SearchTier, number> = {
  code: 6, "exact-name": 5, substring: 4, pinyin: 3, subsequence: 2, fuzzy: 1, all: 0,
};

function fold(text: string): string {
  return text.normalize("NFKC").toLowerCase().replace(/[üǖǘǚǜ]/g, "v")
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim();
}
function compact(text: string): string { return fold(text).replace(/[\p{P}\p{S}\s]+/gu, ""); }
function identity(code: string): string { return code.normalize("NFKC").trim().toUpperCase(); }
function makeMatch(tier: SearchTier, quality: number, reason: string, matchedText?: string, editDistance?: number): Match {
  return { tier, score: tierValue[tier] * 1_000_000 + quality, reason, matchedText, editDistance };
}
function better(current: Match | undefined, next: Match): Match {
  return !current || next.score > current.score ? next : current;
}
function queryOf(text: string): Query {
  const folded = fold(text);
  const value = compact(text);
  const chars = Array.from(value);
  const bigrams = new Set<string>();
  for (let i = 1; i < chars.length; i++) bigrams.add(chars[i - 1] + chars[i]);
  return {
    folded, compact: value, chars, han: /\p{Script=Han}/u.test(value), tokens: folded.split(/[^\p{L}\p{N}]+/u).filter(Boolean).map(compact), bigrams,
    latin: /^[a-z0-9]+$/.test(value) && /[a-z]/.test(value), digits: [...new Set(value.match(/[0-9]/g) ?? [])],
  };
}
function subsequence(query: string, text: string): { start: number; gaps: number } | undefined {
  let cursor = 0, start = -1;
  for (const char of query) {
    const position = text.indexOf(char, cursor);
    if (position < 0) return undefined;
    if (start < 0) start = position;
    cursor = position + char.length;
  }
  return { start, gaps: cursor - start - query.length };
}

/** A small reusable banded Levenshtein workspace; never computes an unbounded distance. */
class EditDistance {
  private previous = new Uint16Array(0);
  private current = new Uint16Array(0);
  private previousStarts = new Uint32Array(0);
  private currentStarts = new Uint32Array(0);
  within(a: string, b: string, bound: number): number | undefined {
    const astral = /[\uD800-\uDBFF]/.test(a) || /[\uD800-\uDBFF]/.test(b);
    const aa: string | string[] = astral ? Array.from(a) : a;
    const bb: string | string[] = astral ? Array.from(b) : b;
    const m = aa.length, n = bb.length;
    if (Math.abs(m - n) > bound) return undefined;
    if (this.previous.length < n + 1) {
      this.previous = new Uint16Array(n + 1);
      this.current = new Uint16Array(n + 1);
    }
    let previous = this.previous, current = this.current;
    const infinity = bound + 1;
    previous.fill(infinity, 0, n + 1);
    for (let j = 0; j <= Math.min(n, bound); j++) previous[j] = j;
    for (let i = 1; i <= m; i++) {
      current.fill(infinity, 0, n + 1);
      current[0] = i <= bound ? i : infinity;
      let rowMinimum = current[0];
      for (let j = Math.max(1, i - bound); j <= Math.min(n, i + bound); j++) {
        const distance = Math.min(previous[j] + 1, current[j - 1] + 1, previous[j - 1] + (aa[i - 1] === bb[j - 1] ? 0 : 1));
        current[j] = Math.min(infinity, distance);
        rowMinimum = Math.min(rowMinimum, current[j]);
      }
      [previous, current] = [current, previous];
      if (rowMinimum > bound) return undefined;
    }
    return previous[n] <= bound ? previous[n] : undefined;
  }

  part(a: string, b: string, bound: number, prefixOnly = false): EditPart | undefined {
    const astral = /[\uD800-\uDBFF]/.test(a) || /[\uD800-\uDBFF]/.test(b);
    const aa: string | string[] = astral ? Array.from(a) : a;
    const bb: string | string[] = astral ? Array.from(b) : b;
    const m = aa.length, n = prefixOnly ? Math.min(bb.length, m + bound) : bb.length;
    if (n < m - bound) return undefined;
    if (this.previous.length < n + 1) {
      this.previous = new Uint16Array(n + 1); this.current = new Uint16Array(n + 1);
    }
    if (this.previousStarts.length < n + 1) {
      this.previousStarts = new Uint32Array(n + 1); this.currentStarts = new Uint32Array(n + 1);
    }
    let previous = this.previous, current = this.current;
    let previousStarts = this.previousStarts, currentStarts = this.currentStarts;
    const infinity = bound + 1;
    for (let j = 0; j <= n; j++) { previous[j] = prefixOnly ? Math.min(infinity, j) : 0; previousStarts[j] = prefixOnly ? 0 : j; }
    for (let i = 1; i <= m; i++) {
      current[0] = Math.min(infinity, i); currentStarts[0] = 0;
      let minimum = current[0];
      for (let j = 1; j <= n; j++) {
        let value = previous[j - 1] + (aa[i - 1] === bb[j - 1] ? 0 : 1), start = previousStarts[j - 1];
        if (previous[j] + 1 < value || (previous[j] + 1 === value && previousStarts[j] < start)) { value = previous[j] + 1; start = previousStarts[j]; }
        if (current[j - 1] + 1 < value || (current[j - 1] + 1 === value && currentStarts[j - 1] < start)) { value = current[j - 1] + 1; start = currentStarts[j - 1]; }
        current[j] = Math.min(infinity, value); currentStarts[j] = start;
        minimum = Math.min(minimum, current[j]);
      }
      [previous, current] = [current, previous]; [previousStarts, currentStarts] = [currentStarts, previousStarts];
      if (minimum > bound) return undefined;
    }
    let end = -1, start = 0, edits = infinity, lengthGap = infinity;
    for (let j = 1; j <= n; j++) {
      const gap = Math.abs(j - previousStarts[j] - m);
      if (previous[j] < edits || (previous[j] === edits && (gap < lengthGap || (gap === lengthGap && previousStarts[j] < start)))) {
        edits = previous[j]; start = previousStarts[j]; end = j; lengthGap = gap;
      }
    }
    if (edits > bound || end < 0) return undefined;
    return { edits, start, end, text: typeof bb === "string" ? bb.slice(start, end) : bb.slice(start, end).join("") };
  }
}

function eligibleContext(course: SearchCourse, options: SearchOptions): { eligible: boolean; credit?: number } {
  const active = contextKeys.filter(key => options[key] !== undefined && options[key] !== "");
  if (!active.length && options.sort !== "credit-asc" && options.sort !== "credit-desc") return { eligible: true };
  const contexts = course.contexts ?? [];
  let minimum = Infinity, maximum = -Infinity, matches = 0;
  for (const context of contexts) {
    if (!active.every(key => key === "credit" ? context.credit === options.credit
      : typeof context[key] === "string" && fold(context[key]!) === fold(options[key]!))) continue;
    matches++;
    if (typeof context.credit === "number" && Number.isFinite(context.credit)) {
      minimum = Math.min(minimum, context.credit);
      maximum = Math.max(maximum, context.credit);
    }
  }
  if (contexts.length && active.length && !matches) return { eligible: false };
  if (!contexts.length && active.length) {
    if (active.length !== 1) return { eligible: false };
    const key = active[0];
    const aggregate = key === "offeringCollege" ? course.offeringColleges : key === "school" ? course.schools : key === "term" ? course.terms : undefined;
    if (!aggregate?.some(value => fold(value) === fold(String(options[key])))) return { eligible: false };
  }
  return {
    eligible: true,
    credit: minimum === Infinity ? undefined : options.sort === "credit-asc" ? minimum : maximum,
  };
}

/** No links, storage, DOM access, course-name dictionary or repository inference. */
export function createSearchEngine<T extends SearchCourse>(courses: readonly T[]): CourseSearchEngine<T> {
  const nameKeys = new Map<string, NameKey>();
  const groups = new Map<string, Entry<T>[]>();
  const distance = new EditDistance();
  const titleKeys = new Map<string, IndexedTitle>();
  const noTitles: readonly IndexedTitle[] = [];
  courses.forEach((course, order) => {
    const code = identity(course.code);
    const names: IndexedName[] = [];
    const seen = new Set<string>();
    [course.name, ...(course.aliases ?? [])].forEach((original, index) => {
      const value = compact(original);
      if (!value || seen.has(value)) return;
      seen.add(value);
      let key = nameKeys.get(value);
      if (!key) { key = { compact: value }; nameKeys.set(value, key); }
      names.push({ original, alias: index > 0, key });
    });
    const relatedTitles = course.relatedTitles?.flatMap(evidence => {
      const value = compact(evidence.title);
      if (!value) return [];
      const id = `${evidence.kind}\0${evidence.source}\0${value}`;
      let indexed = titleKeys.get(id);
      if (!indexed) {
        let key = nameKeys.get(value);
        if (!key) { key = { compact: value }; nameKeys.set(value, key); }
        indexed = { evidence, names: [{ original: evidence.title, alias: false, key }] };
        titleKeys.set(id, indexed);
      }
      return [indexed];
    });
    const entry = { course, order, code, compactCode: compact(course.code), names, relatedTitles };
    const existing = groups.get(code);
    if (existing) existing.push(entry); else groups.set(code, [entry]);
  });

  function pinyinOf(name: IndexedName): { full: string; initials: string } {
    if (!name.key.pinyin) {
      const syllables = pinyin(name.original, { type: "array", toneType: "none", nonZh: "consecutive" });
      const parts = syllables.flatMap(part => fold(part).split(/\s+/).filter(Boolean));
      name.key.pinyin = { full: compact(parts.join("")), initials: compact(parts.map(part => Array.from(part)[0] ?? "").join("")) };
    }
    return name.key.pinyin;
  }

  function match(entry: Entry<T>, query: Query, names = entry.names, includeCode = true): Match | undefined {
    const q = query.compact;
    if (includeCode) {
      if (fold(entry.code) === query.folded) return makeMatch("code", 99_000, "完整课号精确匹配", entry.course.code);
      if (entry.compactCode === q) return makeMatch("code", 95_000, "规范化课号匹配", entry.course.code);
      if (entry.compactCode.startsWith(q)) return makeMatch("code", 90_000 - entry.compactCode.length, "课号前缀匹配", entry.course.code);
      const codePosition = entry.compactCode.indexOf(q);
      if (codePosition >= 0) return makeMatch("code", 80_000 - codePosition * 20 - entry.compactCode.length, "课号包含匹配", entry.course.code);
    }

    let best: Match | undefined;
    for (const name of names) {
      if (name.key.compact === q) best = better(best, makeMatch("exact-name", name.alias ? 85_000 : 90_000, name.alias ? "别名精确匹配" : "课名精确匹配", name.original));
    }
    if (best) return best;
    for (const name of names) {
      const text = name.key.compact;
      const position = text.indexOf(q);
      if (position >= 0) best = better(best, makeMatch("substring", 80_000 - position * 100 - (text.length - q.length) * 20, "名称连续子串匹配", name.original));
      else if (query.tokens.length > 1 && query.tokens.every(token => text.includes(token))) {
        best = better(best, makeMatch("substring", 70_000 - Math.abs(text.length - q.length) * 20, "名称分词全部匹配", name.original));
      } else if (query.bigrams.size >= 3) {
        let overlap = 0;
        for (const gram of query.bigrams) if (text.includes(gram)) overlap++;
        const coverage = overlap / query.bigrams.size;
        if (overlap >= 2 && coverage >= 0.65) best = better(best, makeMatch("substring", 50_000 + Math.floor(coverage * 10_000) - Math.abs(text.length - q.length) * 10, "名称 bigram 相关匹配", name.original));
      }
    }
    if (best) return best;

    const pinyinNames = query.latin ? names.filter(name => query.digits.every(digit => name.key.compact.includes(digit))) : [];
    for (const name of pinyinNames) {
      const forms = pinyinOf(name);
      for (const [text, label] of [[forms.full, "全拼"], [forms.initials, "拼音首字母"]] as const) {
        const position = text.indexOf(q);
        if (position >= 0) {
          const quality = text === q ? 90_000 : position === 0 ? 80_000 - text.length : 70_000 - position * 100 - text.length;
          best = better(best, makeMatch("pinyin", quality, `${label}${text === q ? "精确" : position === 0 ? "前缀" : "包含"}匹配`, name.original));
        }
      }
    }
    if (best) return best;

    for (const name of names) {
      const sequence = subsequence(q, name.key.compact);
      if (sequence) best = better(best, makeMatch("subsequence", 60_000 - sequence.gaps * 100 - sequence.start * 10, "课名有序子序列匹配", name.original));
    }
    for (const name of pinyinNames) {
      const forms = pinyinOf(name);
      for (const text of [forms.full, forms.initials]) {
        const sequence = subsequence(q, text);
        if (sequence) best = better(best, makeMatch("subsequence", 50_000 - sequence.gaps * 100 - sequence.start * 10, "拼音有序子序列匹配", name.original));
      }
    }
    if (best) return best;

    if (query.chars.length < 3 || query.chars.length > 48) return undefined;
    const bound = query.chars.length >= 6 ? 2 : 1;
    const checkDistance = (text: string, original: string, label: string, fragments = false) => {
      const part = fragments && query.chars.length >= 4 ? distance.part(q, text, bound) : undefined;
      const edits = part?.edits ?? distance.within(q, text, bound);
      if (edits !== undefined) best = better(best, makeMatch("fuzzy", 60_000 - edits * 10_000 - (part ? part.start * 20 : Math.abs(query.chars.length - text.length) * 100), `${label}${part ? part.start === 0 ? "前缀" : "子串" : ""}容错匹配（编辑距离 ${edits}）`, original, edits));
    };
    if (includeCode) checkDistance(entry.compactCode, entry.course.code, "课号");
    const approximations = (query.approximations ??= new Map());
    for (const name of names) {
      if (!approximations.has(name.key)) {
        let shared = 0;
        for (const char of query.chars) if (name.key.compact.includes(char)) shared++;
        const part = shared >= query.chars.length - bound ? distance.part(q, name.key.compact, bound, query.chars.length < 4) : undefined;
        const sameSound = Boolean(part && query.han && compact(pinyin(part.text, { toneType: "none", nonZh: "consecutive" })) === (query.phonetic ??= compact(pinyin(q, { toneType: "none", nonZh: "consecutive" }))));
        approximations.set(name.key, part ? { part, sameSound } : undefined);
      }
      const approximation = approximations.get(name.key);
      if (!approximation) continue;
      const { part, sameSound } = approximation;
      const quality = 65_000 - part.edits * 10_000 - part.start * 20 - Math.abs(part.end - part.start - query.chars.length) * 100 - Math.max(0, name.key.compact.length - (part.end - part.start)) + (sameSound ? 2_000 : 0);
      best = better(best, makeMatch("fuzzy", quality, `课名${part.start === 0 ? "前缀" : "子串"}容错匹配（编辑距离 ${part.edits}${sameSound ? "，读音一致" : ""}）`, name.original, part.edits));
    }
    for (const name of pinyinNames) {
      const forms = pinyinOf(name);
      checkDistance(forms.full, name.original, "全拼", true);
      checkDistance(forms.initials, name.original, "拼音首字母", true);
    }
    return best;
  }

  function run(queryText: string, options: SearchOptions, related = false): Ranked<T>[] {
    const query = queryOf(queryText);
    const all = !query.compact;
    if (related && all) return [];
    const found: Ranked<T>[] = [];
    for (const entries of groups.values()) {
      let selected: Ranked<T> | undefined;
      for (const entry of entries) {
        if (options.material === "available" && !entry.course.hasMaterial) continue;
        if (options.material === "missing" && entry.course.hasMaterial) continue;
        const context = eligibleContext(entry.course, options);
        if (!context.eligible) continue;
        let result: Match | undefined, evidence: SearchTitleEvidence | undefined;
        if (related) {
          for (const title of entry.relatedTitles ?? noTitles) {
            const candidate = match(entry, query, title.names, false);
            if (candidate && (!result || candidate.score > result.score)) { result = candidate; evidence = title.evidence; }
          }
        } else result = all ? makeMatch("all", 0, "全部符合筛选的课程") : match(entry, query);
        if (!result) continue;
        const value = { entry, match: result, credit: context.credit, evidence };
        if (!selected || result.score > selected.match.score || (result.score === selected.match.score && entry.course.hasMaterial && !selected.entry.course.hasMaterial)) selected = value;
      }
      if (selected) found.push(selected);
    }
    const relevance = (a: Ranked<T>, b: Ranked<T>) => b.match.score - a.match.score
      || Number(b.entry.course.hasMaterial) - Number(a.entry.course.hasMaterial)
      || (all ? a.entry.order - b.entry.order : collator.compare(a.entry.course.name, b.entry.course.name) || collator.compare(a.entry.code, b.entry.code) || a.entry.order - b.entry.order);
    found.sort((a, b) => {
      if (options.sort === "name") return collator.compare(a.entry.course.name, b.entry.course.name) || relevance(a, b);
      if (options.sort === "credit-asc" || options.sort === "credit-desc") {
        if (a.credit === undefined && b.credit !== undefined) return 1;
        if (b.credit === undefined && a.credit !== undefined) return -1;
        if (a.credit !== undefined && b.credit !== undefined && a.credit !== b.credit) return options.sort === "credit-asc" ? a.credit - b.credit : b.credit - a.credit;
      }
      return relevance(a, b);
    });
    return options.limit === undefined ? found : found.slice(0, Math.max(0, Number.isFinite(options.limit) ? Math.floor(options.limit) : found.length));
  }

  return {
    search(query, options = {}) { return run(query, options).map(hit => hit.entry.course); },
    searchDetailed(query, options = {}) {
      return run(query, options).map(hit => ({ course: hit.entry.course, ...hit.match, effectiveCredit: hit.credit }));
    },
    suggestRelated(query, options = {}) {
      return run(query, options, true).map(hit => ({ course: hit.entry.course, strength: "weak" as const, evidence: hit.evidence!, matchTier: hit.match.tier, score: hit.match.score, reason: `关联${hit.evidence!.kind === "material" ? "资料" : "课程"}标题：${hit.match.reason.replace(/^(课名|名称)/, "标题")}；仅作线索，不代表课程同义`, editDistance: hit.match.editDistance, effectiveCredit: hit.credit }));
    },
  };
}
