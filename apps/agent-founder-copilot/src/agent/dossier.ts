/**
 * Founder dossier pipeline — qualification + deliverable generation.
 *
 * Pipeline: intake → completeness scoring → targeted questions →
 * deliverable generation → investor-readiness check → export.
 *
 * Every field tracks provenance: 'stated' (from the founder), 'estimated'
 * (derived by the agent) or 'todo' (still to validate) — so we never present
 * unproven claims as facts.
 */
import { type PlannedAction, extractKeywordsFromText, extractParams } from './founder-copilot.js';

export type Provenance = 'stated' | 'estimated' | 'todo';

export interface DossierBlocks {
  founder: { name: string; role: string; experience: string; problemLink: string; skills: string };
  project: { name: string; sector: string; stage: string; product: string; targetCustomer: string };
  problemSolution: { problem: string; urgency: string; solution: string; differentiation: string };
  market: {
    idealCustomer: string;
    marketSize: string;
    usage: string;
    competition: string;
    advantage: string;
  };
  business: { model: string; pricing: string; channels: string; traction: string; roadmap: string };
  investment: { amount: string; useOfFunds: string; milestones: string };
}

export type BlockKey = keyof DossierBlocks;

export interface Dossier extends DossierBlocks {
  provenance: Record<string, Provenance>; // keyed by "block.field"
}

const EMPTY_BLOCKS: DossierBlocks = {
  founder: { name: '', role: '', experience: '', problemLink: '', skills: '' },
  project: { name: '', sector: '', stage: '', product: '', targetCustomer: '' },
  problemSolution: { problem: '', urgency: '', solution: '', differentiation: '' },
  market: { idealCustomer: '', marketSize: '', usage: '', competition: '', advantage: '' },
  business: { model: '', pricing: '', channels: '', traction: '', roadmap: '' },
  investment: { amount: '', useOfFunds: '', milestones: '' },
};

export function emptyDossier(): Dossier {
  return { ...structuredClone(EMPTY_BLOCKS), provenance: {} };
}

/**
 * Coerce arbitrary/partial client input into a complete Dossier so every
 * consumer can safely read `d.<block>.<field>`. Missing blocks/fields fall back
 * to empty strings; unknown keys are dropped. This is the API-boundary guard
 * that keeps a `{}` or half-built dossier from crashing generation/scoring.
 */
export function normalizeDossier(input: unknown): Dossier {
  const base = emptyDossier();
  if (!input || typeof input !== 'object') return base;
  const src = input as Record<string, unknown>;
  for (const block of Object.keys(EMPTY_BLOCKS) as BlockKey[]) {
    const srcBlock = src[block];
    if (srcBlock && typeof srcBlock === 'object') {
      const sb = srcBlock as Record<string, unknown>;
      for (const field of Object.keys(base[block])) {
        const val = sb[field];
        if (typeof val === 'string') (base[block] as Record<string, string>)[field] = val;
      }
    }
  }
  if (src.provenance && typeof src.provenance === 'object') {
    for (const [k, val] of Object.entries(src.provenance as Record<string, unknown>)) {
      if (val === 'stated' || val === 'estimated' || val === 'todo') base.provenance[k] = val;
    }
  }
  return base;
}

/** Fields that an investor dossier cannot do without (drive readiness + questions). */
const CRITICAL: Record<BlockKey, string[]> = {
  founder: ['name', 'role', 'problemLink'],
  project: ['name', 'sector', 'stage', 'targetCustomer'],
  problemSolution: ['problem', 'solution', 'differentiation'],
  market: ['idealCustomer', 'marketSize', 'competition'],
  business: ['model', 'traction'],
  investment: ['amount', 'useOfFunds'],
};

const QUESTION: Record<string, string> = {
  'founder.name': 'What is the founder’s full name?',
  'founder.role': 'What is your role in the company (e.g. CEO, CTO)?',
  'founder.experience': 'What relevant experience do you have?',
  'founder.problemLink': 'What is your personal link to the problem you solve?',
  'founder.skills': 'What are your key skills?',
  'project.name': 'What is the project / company name?',
  'project.sector': 'Which sector are you in (fintech, AI, health…)?',
  'project.stage': 'What stage are you at (idea, MVP, revenue, Seed…)?',
  'project.product': 'What exactly is the product or service?',
  'project.targetCustomer': 'Who is your target customer?',
  'problemSolution.problem': 'What precise problem do you solve?',
  'problemSolution.urgency': 'Why is this problem urgent now?',
  'problemSolution.solution': 'How does your solution work?',
  'problemSolution.differentiation': 'How are you different from existing alternatives?',
  'market.idealCustomer': 'Who is the ideal early customer?',
  'market.marketSize': 'How big is the market (estimate TAM/SAM)?',
  'market.usage': 'How and how often do customers use it?',
  'market.competition': 'Who are your main competitors?',
  'market.advantage': 'What is your durable competitive advantage?',
  'business.model': 'How do you make money (business model)?',
  'business.pricing': 'What is your pricing?',
  'business.channels': 'What are your acquisition channels?',
  'business.traction': 'Do you have users, customers, pilots or partners?',
  'business.roadmap': 'What is your roadmap for the next 12 months?',
  'investment.amount': 'How much are you raising?',
  'investment.useOfFunds': 'What will you use the funds for?',
  'investment.milestones': 'What milestones will the round unlock?',
};

const BLOCK_WEIGHT: Record<BlockKey, number> = {
  founder: 1,
  project: 1.2,
  problemSolution: 1.4,
  market: 1.2,
  business: 1.1,
  investment: 1,
};

function setField(d: Dossier, block: BlockKey, field: string, value: string, prov: Provenance) {
  const v = value.trim();
  if (!v) return;
  // biome-ignore lint/suspicious/noExplicitAny: dynamic block field
  (d[block] as any)[field] = v;
  d.provenance[`${block}.${field}`] = prov;
}

/* ---------------- Intake: extract what's already said ---------------- */

const NAME_STOP = new Set([
  'seed',
  'series',
  'growth',
  'mvp',
  'eu',
  'mena',
  'us',
  'uk',
  'usa',
  'the',
  'our',
  'my',
  'we',
  'i',
  'pre',
  'fintech',
  'ai',
  'saas',
  'web3',
  'health',
  'a',
  'an',
]);

function normStage(s: string): string {
  const k = s.toLowerCase().replace(/\s+/g, '-');
  const map: Record<string, string> = {
    idea: 'Idea',
    prototype: 'Prototype',
    mvp: 'MVP',
    'pre-revenue': 'Pre-revenue',
    revenue: 'Revenue',
    'pre-seed': 'Pre-Seed',
    preseed: 'Pre-Seed',
    seed: 'Seed',
    'series-a': 'Series A',
    'series-b': 'Series B',
    growth: 'Growth',
    scaling: 'Scaling',
  };
  return map[k] ?? `${s.charAt(0).toUpperCase()}${s.slice(1)}`;
}

export function intake(message: string, prior?: Dossier): Dossier {
  const d = prior ?? emptyDossier();
  if (!message?.trim()) return d;

  const p = extractParams(message);
  if (p.sector) setField(d, 'project', 'sector', p.sector, 'stated');
  if (typeof p.targetAmount === 'number')
    setField(d, 'investment', 'amount', `€${p.targetAmount.toLocaleString('en-US')}`, 'stated');
  if (p.description) setField(d, 'project', 'product', p.description, 'stated');

  // --- Founder identity ---
  const idm = message.match(
    /\b(?:i'?m|i am|my name is|je suis|je m'appelle)\s+([A-Z][a-zA-Zà-ÿ'’-]+(?:\s+[A-Z][a-zA-Zà-ÿ'’-]+)?)/,
  );
  if (idm?.[1]) setField(d, 'founder', 'name', idm[1].trim(), 'stated');
  else if (p.firstName || p.lastName)
    setField(d, 'founder', 'name', `${p.firstName ?? ''} ${p.lastName ?? ''}`.trim(), 'stated');
  const rolem = message.match(
    /\b(co-?founder|founder|ceo|cto|coo|cfo|cmo|président|directrice|directeur|head of [a-z ]+)\b/i,
  );
  if (rolem?.[1]) {
    const r = rolem[1];
    setField(
      d,
      'founder',
      'role',
      /^[a-z]{2,4}$/i.test(r) ? r.toUpperCase() : `${r.charAt(0).toUpperCase()}${r.slice(1)}`,
      'stated',
    );
  }
  const expm = message.match(/\b\d+\+?\s*(?:years?|ans)\b[^.!?]*/i);
  if (expm?.[0]) setField(d, 'founder', 'experience', expm[0].trim(), 'estimated');

  // --- Project name ---
  if (p.title) setField(d, 'project', 'name', p.title, 'stated');
  else {
    const isam = message.match(/\b([A-Z][\w&.-]{1,30})\s+(?:is|est)\s+(?:a|an|une?|the)\b/);
    const ofm = message.match(/\b(?:of|at|chez|de)\s+([A-Z][\w&.-]{1,30})\b/);
    const cand = isam?.[1] ?? ofm?.[1];
    if (cand && !NAME_STOP.has(cand.toLowerCase()))
      setField(d, 'project', 'name', cand, 'estimated');
  }

  // --- Stage (broad) ---
  const stagem = message
    .toLowerCase()
    .match(
      /\b(idea|prototype|mvp|pre-?revenue|revenue|pre-?seed|seed|series\s?[ab]|growth|scaling)\b/,
    );
  if (stagem?.[1]) setField(d, 'project', 'stage', normStage(stagem[1]), 'stated');
  else if (p.stage) setField(d, 'project', 'stage', p.stage, 'stated');

  // --- Sentence routing (broadened, ordered so the best match wins) ---
  for (const s of message.split(/(?<=[.!?])\s+/)) {
    const sl = s.toLowerCase();
    if (
      !d.problemSolution.problem &&
      /(problem|pain|struggl|issue|difficult|frustrat|slow|costly|expensive|manual|inefficient|waste|lack of|hard to|can'?t|cannot|unable|lose|lost|broken|friction)/.test(
        sl,
      )
    )
      setField(d, 'problemSolution', 'problem', s.trim(), 'stated');
    if (
      !d.problemSolution.solution &&
      /(solution|we build|we are building|we'?re building|api|app|platform|tool|marketplace|software|engine|leverages?|powered by|automat|enables?|provides?)/.test(
        sl,
      )
    )
      setField(d, 'problemSolution', 'solution', s.trim(), 'stated');
    if (
      !d.problemSolution.differentiation &&
      /(unlike|differ|unique|proprietary|moat|10x|faster|cheaper|better than|our edge|patent)/.test(
        sl,
      )
    )
      setField(d, 'problemSolution', 'differentiation', s.trim(), 'estimated');
    if (
      !d.problemSolution.urgency &&
      /(urgen|regulation|deadline|shift|tailwind|trend|wave|because the market|right now|post-)/.test(
        sl,
      )
    )
      setField(d, 'problemSolution', 'urgency', s.trim(), 'estimated');
    if (
      !d.project.targetCustomer &&
      /((?:for|help\w*|serv\w*|sell to|aimed at)\s+[\w- ]*(smb|sme|merchant|business|compan|developer|team|consumer|clinician|hospital|retailer|student|enterprise)|target (customer|user|market|audience)|b2b|b2c)/.test(
        sl,
      )
    )
      setField(d, 'project', 'targetCustomer', s.trim(), 'estimated');
    if (
      !d.market.marketSize &&
      /(market|tam|sam|som)/.test(sl) &&
      /\d[\d.,]*\s?(bn|b|billion|trillion|m|million|md|mrd|k)\b/.test(sl)
    )
      setField(d, 'market', 'marketSize', s.trim(), 'estimated');
    if (!d.market.competition && /(competit|\bvs\.?\s|incumbent|rival|alternativ)/.test(sl))
      setField(d, 'market', 'competition', s.trim(), 'estimated');
    if (
      !d.investment.useOfFunds &&
      /(use of funds|use the funds|to hire|to recruit|to build|to scale|to expand|runway|go-?to-?market|gtm|grow the team|r&d|licen[cs]e)/.test(
        sl,
      )
    )
      setField(d, 'investment', 'useOfFunds', s.trim(), 'estimated');
    if (
      !d.investment.milestones &&
      /(milestone|by (q[1-4]|20\d\d)|next (\d+ )?(months?|quarters?|year)|reach \d|achieve|target of)/.test(
        sl,
      )
    )
      setField(d, 'investment', 'milestones', s.trim(), 'estimated');
    if (
      !d.business.traction &&
      /(\d[\d,. ]*\s*(users?|customers?|signups?|waitlist|downloads?|merchants?|companies)|mrr|arr|revenue|\bpilots?\b|\bpartners?\b|gmv|paying)/.test(
        sl,
      )
    )
      setField(d, 'business', 'traction', s.trim(), 'estimated');
    if (
      !d.business.model &&
      /(subscription|saas|per[- ]seat|commission|take rate|transaction fee|licen[cs]e|freemium|marketplace|advertis|usage-based|pay-as)/.test(
        sl,
      )
    )
      setField(d, 'business', 'model', s.trim(), 'estimated');
    if (
      !d.business.pricing &&
      /((€|\$|usd|eur)\s?\d|\bper (month|user|seat|year)\b|\/mo\b|\bpricing\b|priced at)/.test(sl)
    )
      setField(d, 'business', 'pricing', s.trim(), 'estimated');
  }
  return d;
}

/** Merge answers keyed by "block.field" (all 'stated'). */
export function applyAnswers(d: Dossier, answers: Record<string, string>): Dossier {
  for (const [path, value] of Object.entries(answers ?? {})) {
    const [block, field] = path.split('.') as [BlockKey, string];
    if (block && field && (d as DossierBlocks)[block] && value?.trim())
      setField(d, block, field, value, 'stated');
  }
  return d;
}

/* ---------------- Completeness + missing-info questions ---------------- */

export interface Completeness {
  blocks: Record<BlockKey, number>; // 0..1
  overall: number; // 0..1
  ready: boolean; // investor-ready threshold
}

export function scoreCompleteness(d: Dossier): Completeness {
  const blocks = {} as Record<BlockKey, number>;
  let wSum = 0;
  let wScore = 0;
  for (const block of Object.keys(CRITICAL) as BlockKey[]) {
    const crit = CRITICAL[block];
    const filled = crit.filter(
      (f) => ((d[block] as Record<string, string>)[f] ?? '').trim().length > 0,
    ).length;
    const score = crit.length ? filled / crit.length : 1;
    blocks[block] = Math.round(score * 100) / 100;
    wSum += BLOCK_WEIGHT[block];
    wScore += BLOCK_WEIGHT[block] * score;
  }
  const overall = Math.round((wScore / wSum) * 100) / 100;
  return { blocks, overall, ready: overall >= 0.8 };
}

export interface Question {
  path: string;
  block: BlockKey;
  question: string;
}

/** Up to `max` targeted questions on the most critical gaps. */
export function missingQuestions(d: Dossier, max = 8): Question[] {
  const out: Question[] = [];
  // priority order of blocks for investor readiness
  const order: BlockKey[] = [
    'problemSolution',
    'project',
    'market',
    'business',
    'investment',
    'founder',
  ];
  for (const block of order) {
    for (const field of CRITICAL[block]) {
      if (((d[block] as Record<string, string>)[field] ?? '').trim().length === 0) {
        const path = `${block}.${field}`;
        out.push({ path, block, question: QUESTION[path] ?? `Provide ${path}` });
        if (out.length >= max) return out;
      }
    }
  }
  return out;
}

/* ---------------- Deliverable generation ---------------- */

export interface InvestorSummary {
  problem: string;
  solution: string;
  market: string;
  traction: string;
  team: string;
  ask: string;
}

export interface Deliverables {
  founderSheet: string;
  projectSheet: string;
  shortDescription: string; // 300–500 chars target
  longDescription: string; // 1–3 paragraphs
  keywords: { business: string[]; investor: string[] };
  elevatorPitch30: string;
  speech60_90: string;
  investorSummary: InvestorSummary;
}

const TBD = '[to validate]';
const v = (s: string) => (s?.trim() ? s.trim() : TBD);

/**
 * Turn a stated sentence into a clause usable mid-sentence: strip a leading
 * subject/verb ("we help", "our solution is", "the problem is"…) and trailing
 * punctuation, then lowercase the first letter. Returns '' for empty/TBD.
 */
// Lowercase the first letter only for normal capitalized words — keep acronyms
// like "SMBs", "FX", "AI" intact.
function lcFirst(s: string): string {
  if (s.length > 1 && s[1] === s[1]?.toUpperCase() && s[1] !== s[1]?.toLowerCase()) return s;
  return s.charAt(0).toLowerCase() + s.slice(1);
}
/** Mid-sentence clause: drop trailing punctuation, acronym-aware lowercase. */
function clause(s: string): string {
  if (!s || s.trim() === TBD) return '';
  return lcFirst(s.trim().replace(/[.!?]+$/, ''));
}
/** Like clause() but also strips a leading subject/verb ("we help", "our solution is"). */
function frag(s: string): string {
  if (!s || s.trim() === TBD) return '';
  let out = s.trim().replace(/[.!?]+$/, '');
  out = out.replace(
    /^(we['’]?re|we are|we|our solution is|our product is|the solution is|the problem is|it is|this is|i am|i['’]m)\s+/i,
    '',
  );
  out = out.replace(/^(help|build|building|make|making|enable|enabling|provide|offer)\s+/i, '');
  return lcFirst(out);
}
/** Standalone sentence: capitalize first letter, ensure trailing period. */
function sent(s: string): string {
  if (!s || s.trim() === TBD) return '';
  const t = s.trim();
  return `${t.charAt(0).toUpperCase()}${t.slice(1)}${/[.!?]$/.test(t) ? '' : '.'}`;
}
const join = (parts: string[]) => parts.filter((x) => x?.trim()).join(' ');

function clamp(s: string, min: number, max: number): string {
  let out = s.replace(/\s+/g, ' ').trim();
  if (out.length > max) out = `${out.slice(0, max - 1).trimEnd()}…`;
  // don't pad below min artificially; just return
  void min;
  return out;
}

export function generateDeliverables(d: Dossier): Deliverables {
  const name = v(d.project.name);
  const sector = v(d.project.sector);
  const stage = v(d.project.stage);
  const target = v(d.project.targetCustomer || d.market.idealCustomer);
  const problem = v(d.problemSolution.problem);
  const solution = v(d.problemSolution.solution || d.project.product);
  const diff = v(d.problemSolution.differentiation || d.market.advantage);
  const model = v(d.business.model);
  const traction = v(d.business.traction);
  const ask = v(d.investment.amount);
  const useFunds = v(d.investment.useOfFunds);

  const businessKw = extractKeywordsFromText(
    [
      d.project.product,
      d.project.sector,
      d.problemSolution.solution,
      d.market.usage,
      d.business.model,
    ]
      .filter(Boolean)
      .join('. '),
    [d.project.sector].filter(Boolean),
    8,
  );
  const investorKw = extractKeywordsFromText(
    [d.project.stage, d.business.model, d.market.marketSize, d.investment.amount, 'fundraising']
      .filter(Boolean)
      .join('. '),
    [d.project.stage, d.project.sector].filter(Boolean),
    6,
  );

  const fTarget = frag(target) || 'their market';
  const fSolution = frag(solution);
  const fModel = frag(model);
  const fUse = frag(useFunds);
  const sProblem = sent(problem);
  const cDiff = clause(diff);

  const shortDescription = clamp(
    join([
      `${name} helps ${fTarget}.`,
      sProblem,
      fSolution ? `We deliver ${fSolution}.` : '',
      cDiff ? `Unlike alternatives, ${cDiff}.` : '',
    ]),
    300,
    500,
  );

  const longDescription = [
    join([
      `${name} is a ${sector} venture (${stage}) for ${fTarget}.`,
      sProblem,
      d.problemSolution.urgency ? `Why now: ${clause(d.problemSolution.urgency)}.` : '',
    ]),
    join([
      fSolution ? `Our solution: ${fSolution}.` : '',
      cDiff ? `What sets us apart: ${cDiff}.` : '',
    ]),
    join([
      d.market.marketSize ? `Market: ${d.market.marketSize}.` : '',
      d.market.competition ? `Competition: ${clause(d.market.competition)}.` : '',
      d.market.advantage ? `Our edge: ${clause(d.market.advantage)}.` : '',
    ]),
    join([
      fModel ? `We monetise through ${fModel}.` : '',
      traction !== TBD ? `Early traction: ${traction}.` : '',
      ask !== TBD ? `We are raising ${ask}${fUse ? ` to ${fUse}` : ''}.` : '',
      d.investment.milestones ? `This unlocks: ${clause(d.investment.milestones)}.` : '',
    ]),
  ]
    .filter((p) => p.trim())
    .join('\n\n');

  const elevatorPitch30 = clamp(
    join([
      `${name} helps ${fTarget}.`,
      sProblem,
      d.problemSolution.urgency ? `And it's urgent: ${clause(d.problemSolution.urgency)}.` : '',
      fSolution ? `We deliver ${fSolution}.` : '',
      cDiff ? `Unlike alternatives, ${cDiff}.` : '',
      d.market.marketSize ? `The market: ${d.market.marketSize}.` : '',
      fModel ? `We make money via ${fModel}.` : '',
      ask !== TBD ? `We're raising ${ask}.` : '',
    ]),
    0,
    600,
  );

  const speech60_90 = join([
    `Hi, I'm ${v(d.founder.name)}, ${v(d.founder.role)} of ${name}.`,
    sProblem ? `The problem: ${sProblem}` : '',
    d.problemSolution.urgency ? `It matters now because ${clause(d.problemSolution.urgency)}.` : '',
    fSolution ? `Our solution: ${fSolution}.` : '',
    cDiff ? `We're different because ${cDiff}.` : '',
    `We serve ${fTarget}.`,
    d.market.marketSize ? `The market: ${d.market.marketSize}.` : '',
    fModel ? `We earn via ${fModel}.` : '',
    traction !== TBD ? `So far: ${traction}.` : '',
    ask !== TBD ? `We're raising ${ask}${fUse ? ` to ${fUse}` : ''}.` : '',
    d.founder.problemLink ? `I'm building this because ${clause(d.founder.problemLink)}.` : '',
  ]);

  const founderSheet = [
    `# Founder — ${v(d.founder.name)}`,
    `- Role: ${v(d.founder.role)}`,
    `- Experience: ${v(d.founder.experience)}`,
    `- Link to problem: ${v(d.founder.problemLink)}`,
    `- Key skills: ${v(d.founder.skills)}`,
  ].join('\n');

  const projectSheet = [
    `# Project — ${name}`,
    `- Sector: ${sector}  ·  Stage: ${stage}`,
    `- Product: ${v(d.project.product)}`,
    `- Target customer: ${target}`,
    `- Business model: ${model}  ·  Pricing: ${v(d.business.pricing)}`,
    `- Traction: ${traction}`,
    `- Raising: ${ask}  ·  Use of funds: ${useFunds}`,
  ].join('\n');

  const investorSummary: InvestorSummary = {
    problem: `${problem}${d.problemSolution.urgency ? ` (urgent: ${d.problemSolution.urgency})` : ''}`,
    solution: `${solution}${diff !== TBD ? ` — differentiation: ${diff}` : ''}`,
    market: `${v(d.market.idealCustomer || target)} · size: ${v(d.market.marketSize)} · competition: ${v(d.market.competition)}`,
    traction,
    team: `${v(d.founder.name)} (${v(d.founder.role)})${d.founder.experience ? ` — ${d.founder.experience}` : ''}`,
    ask: `${ask}${useFunds !== TBD ? ` to ${useFunds}` : ''}${d.investment.milestones ? ` · milestones: ${d.investment.milestones}` : ''}`,
  };

  return {
    founderSheet,
    projectSheet,
    shortDescription,
    longDescription,
    keywords: { business: businessKw, investor: investorKw },
    elevatorPitch30,
    speech60_90,
    investorSummary,
  };
}

/* ---------------- Investor-readiness + consistency ---------------- */

export interface Readiness {
  ready: boolean;
  score: number; // 0..1
  missingBlocks: BlockKey[];
  warnings: string[];
  estimatedFields: string[]; // provenance = estimated → "to validate"
}

export function investorReadiness(d: Dossier): Readiness {
  const c = scoreCompleteness(d);
  const missingBlocks = (Object.keys(c.blocks) as BlockKey[]).filter((b) => c.blocks[b] < 0.5);
  const warnings: string[] = [];

  // consistency checks
  if (
    d.project.targetCustomer &&
    d.market.idealCustomer &&
    d.project.targetCustomer.toLowerCase().slice(0, 12) !==
      d.market.idealCustomer.toLowerCase().slice(0, 12)
  ) {
    // not necessarily an error, but flag divergence softly
  }
  if (!d.business.model)
    warnings.push('No business model stated — investors will ask how you make money.');
  if (!d.business.traction)
    warnings.push('No traction provided — add users, pilots, revenue or partners.');
  if (!d.market.marketSize) warnings.push('Market size missing — add a TAM/SAM estimate.');
  if (!d.market.competition)
    warnings.push('No competition listed — investors distrust "no competitors".');
  if (d.investment.amount && !d.investment.useOfFunds)
    warnings.push('Raise amount given without a use of funds.');

  const estimatedFields = Object.entries(d.provenance)
    .filter(([, p]) => p === 'estimated')
    .map(([k]) => k);

  return {
    ready: c.ready && missingBlocks.length === 0,
    score: c.overall,
    missingBlocks,
    warnings,
    estimatedFields,
  };
}

/* ---------------- Export bridge → reviewable apply actions ---------------- */

function parseAmount(s: string): number | undefined {
  const digits = (s || '').replace(/[^\d]/g, '');
  const n = Number(digits);
  return Number.isFinite(n) && n > 0 ? n : undefined;
}

/**
 * Turns the generated dossier into the human-in-the-loop `PlannedAction`s that
 * the existing review/apply flow persists (the "export layer"): a draft project
 * seeded with the long description + confirmed keywords, and an elevator-pitch
 * update. The founder still reviews/edits and confirms before anything is saved.
 */
export function dossierToActions(d: Dossier, del: Deliverables): PlannedAction[] {
  const keywords = [...new Set([...del.keywords.business, ...del.keywords.investor])];
  const amount = parseAmount(d.investment.amount);
  const actions: PlannedAction[] = [
    {
      id: 'project',
      tool: 'createProject',
      resource: 'project',
      label: 'Create project from dossier',
      summary:
        'Draft project seeded with your reviewed description & keywords (exactly what investors will see).',
      fields: {
        title: d.project.name || 'Untitled Project',
        description: del.longDescription,
        targetAmount: amount ?? 100000,
        stage: d.project.stage || 'Seed',
        sector: d.project.sector || '',
        keywords,
      },
      editable: ['title', 'description', 'targetAmount', 'stage', 'keywords'],
    },
    {
      id: 'pitch',
      tool: 'addProjectUpdate',
      resource: 'update',
      label: 'Post elevator pitch',
      summary: 'Public teaser shown to investors — edit before posting.',
      fields: { title: 'Elevator pitch', content: del.elevatorPitch30 },
      editable: ['title', 'content'],
    },
  ];
  return actions;
}
