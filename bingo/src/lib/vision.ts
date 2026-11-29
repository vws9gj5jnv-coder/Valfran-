import 'server-only';

import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { z } from 'zod';

/**
 * Reconnaissance visuelle facultative : lit sur la photo le type d'objet, la marque et la
 * référence imprimée (plaque signalétique, étiquette). Activée seulement si ANTHROPIC_API_KEY
 * est définie ; sinon Bingo conserve la photo et demande le nom ou la référence.
 */
export const visionEnabled = (): boolean => Boolean(process.env.ANTHROPIC_API_KEY);

const MODEL = process.env.BINGO_VISION_MODEL || 'claude-opus-5-5';

export const RecognitionSchema = z.object({
  identifiable: z.boolean().describe('false si la photo ne montre pas clairement un objet'),
  category: z.enum(['outillage', 'musique', 'vetements', 'photo', 'maison', 'autre']),
  object_name: z.string().describe('Nom courant de l’objet en français, ex. « Boulonneuse sans fil »'),
  brand: z.string().nullable().describe('Marque lisible ou reconnaissable, sinon null'),
  reference: z.string().nullable().describe('Référence du modèle telle qu’imprimée, ex. « DTW285 », sinon null'),
  confidence: z.enum(['haute', 'moyenne', 'faible']),
});

export type Recognition = z.infer<typeof RecognitionSchema>;

const SYSTEM = `Tu aides des particuliers qui vendent un objet d'occasion sur Bingo, un site français.
On t'envoie une photo prise avec un téléphone : souvent l'objet entier, parfois sa plaque signalétique ou son étiquette.
Identifie l'objet, sa marque et la référence exacte du modèle si elle est lisible sur la photo.
Recopie la référence telle qu'elle est imprimée, sans la compléter ni la deviner : si elle n'est pas lisible, renvoie null.
La confiance est « haute » seulement si la référence est nettement lisible.`;

let client: Anthropic | null = null;
function getClient(): Anthropic {
  if (!client) client = new Anthropic({ timeout: 30_000, maxRetries: 1 });
  return client;
}

export type RecognitionOutcome =
  | { ok: true; result: Recognition }
  | { ok: false; reason: 'disabled' | 'refused' | 'unreadable' | 'unavailable' };

export async function recognizeObject(jpegBase64: string): Promise<RecognitionOutcome> {
  if (!visionEnabled()) return { ok: false, reason: 'disabled' };
  try {
    const response = await getClient().beta.messages.parse({
      model: MODEL,
      max_tokens: 4096,
      betas: ['server-side-fallback-2026-07-01'],
      // En cas de refus par un filtre de sécurité, l'API rejoue la requête sur le modèle recommandé.
      fallbacks: 'default',
      output_config: { effort: 'low', format: zodOutputFormat(RecognitionSchema) },
      system: SYSTEM,
      messages: [
        {
          role: 'user',
          content: [
            { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: jpegBase64 } },
            { type: 'text', text: 'Quel est cet objet ? Lis la marque et la référence si elles sont visibles.' },
          ],
        },
      ],
    });
    if (response.stop_reason === 'refusal') return { ok: false, reason: 'refused' };
    const parsed = response.parsed_output;
    if (!parsed || !parsed.identifiable) return { ok: false, reason: 'unreadable' };
    return { ok: true, result: parsed };
  } catch (error) {
    if (error instanceof Anthropic.APIConnectionTimeoutError) {
      console.warn('reconnaissance : délai dépassé');
    } else if (error instanceof Anthropic.RateLimitError) {
      console.warn('reconnaissance : limite de débit atteinte');
    } else if (error instanceof Anthropic.APIError) {
      console.error(`reconnaissance : erreur API ${error.status}`, error.message);
    } else {
      console.error('reconnaissance : erreur inattendue', error);
    }
    return { ok: false, reason: 'unavailable' };
  }
}
