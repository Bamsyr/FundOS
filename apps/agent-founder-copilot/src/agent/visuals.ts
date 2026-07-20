/**
 * AI visual proposals for a project.
 *
 * The text model (qwen2.5 / Claude / Gemini) acts as an art director: from the
 * project facts it writes several *distinct* image concepts. Each concept is
 * paired with a visual style and turned into an image URL via the image provider
 * (Pollinations by default). The founder is shown the proposals and picks one.
 */
import { createAgent, imageUrlFor, runAgent } from '@fundos/ai';

export interface ImageProposal {
  id: string;
  style: string;
  prompt: string;
  url: string;
}

export interface VisualsInput {
  title?: string | undefined;
  description?: string | undefined;
  sector?: string | undefined;
  keywords?: string[] | undefined;
}

// Distinct looks so the proposals feel genuinely different.
const STYLES = [
  'clean minimal flat vector illustration, brand-friendly, soft palette',
  'photorealistic cinematic hero shot, shallow depth of field, soft daylight',
  'modern 3D isometric render, vibrant, subtle gradient background',
  'bold editorial gradient poster, abstract geometric, high contrast',
];

// Distinct framings — used when the LLM concepts are unavailable so the four
// fallback proposals still differ in SUBJECT, not just style.
const FALLBACK_ANGLES = [
  'a hero product/scene that embodies',
  'people benefiting from',
  'an abstract symbolic representation of the mission of',
  'the real-world environment served by',
];

// Image models render text as gibberish — keep it purely visual; the app overlays
// the real title/keywords itself.
const NO_TEXT = 'no text, no words, no letters, no logo, no watermark';

function factsOf(p: VisualsInput): string {
  return [
    p.title && `Project name: ${p.title}`,
    p.sector && `Sector: ${p.sector}`,
    p.description && `About: ${p.description}`,
    p.keywords?.length && `Keywords: ${p.keywords.slice(0, 8).join(', ')}`,
  ]
    .filter(Boolean)
    .join('. ');
}

/** Best-effort parse of a JSON string array from a model reply. */
function parseConcepts(text: string): string[] {
  const match = text.match(/\[[\s\S]*\]/);
  if (!match) return [];
  try {
    const arr = JSON.parse(match[0]);
    return Array.isArray(arr) ? arr.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

/**
 * Produce `count` image proposals for a project. Uses the LLM to write concepts
 * when `AGENT_USE_LLM=1`; always falls back to deterministic prompts so the
 * feature works even with the model off.
 */
export async function generateImageProposals(
  input: VisualsInput,
  count = 4,
): Promise<ImageProposal[]> {
  const facts = factsOf(input);
  let concepts: string[] = [];

  if (process.env.AGENT_USE_LLM === '1' && facts) {
    try {
      const agent = createAgent({
        name: 'visual-director',
        system:
          'You are an art director for a crowdfunding platform. From the project facts, ' +
          `invent ${count} DISTINCT, vivid cover-image concepts that visually communicate the ` +
          'project — different subjects and compositions each. Each concept is one concrete ' +
          'visual sentence describing a scene/subject (no brand names, NO text in the image). ' +
          'Return STRICT JSON only: an array of exactly ' +
          `${count} strings. No markdown.`,
        tools: [],
        config: { temperature: 0.7, maxOutputTokens: 400 },
      });
      const res = await runAgent(agent, `Project facts: ${facts}\nReturn ${count} concepts.`);
      concepts = parseConcepts(res.text ?? '');
    } catch {
      concepts = [];
    }
  }

  const label = input.title ?? 'this startup';
  const context = input.sector ? ` in ${input.sector}` : '';
  const gist = input.description ? ` — ${input.description}` : '';

  const proposals: ImageProposal[] = [];
  for (let i = 0; i < count; i++) {
    const style = STYLES[i % STYLES.length] as string;
    // Prefer the model's distinct concept; else fall back to a distinct framing
    // so proposals still differ in subject, not just style.
    const angle = FALLBACK_ANGLES[i % FALLBACK_ANGLES.length];
    const concept = concepts[i] ?? `${angle} ${label}${context}${gist}`;
    const prompt = `${concept}. ${style}. ${NO_TEXT}`.replace(/\s{2,}/g, ' ').slice(0, 380);
    proposals.push({
      id: `img-${i + 1}`,
      style,
      prompt,
      // Distinct seeds → distinct images even when concepts overlap.
      url: imageUrlFor(prompt, { width: 1024, height: 576, seed: 1000 + i * 137 }),
    });
  }
  return proposals;
}
