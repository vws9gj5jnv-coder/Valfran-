import { BotManager } from '../ai/manager';
import { BOT_NAMES, BOT_PROFILES, DIFFICULTY_MIX, type BotProfileId, type Difficulty } from '../ai/profiles';
import { Rng } from '../core/rng';
import type { CharacterId } from '../config/characters';
import type { MapDef } from '../config/maps/types';
import { INDUSTRIAL_ZERO } from '../config/maps/industrialZero';
import type { WeaponId } from '../config/weapons';
import type { WorldConfig } from '../config/balance';
import type { PlayerSetup } from '../sim/types';
import { World } from '../sim/world';

export interface MatchOptions {
  seed: number;
  difficulty: Difficulty;
  /** Number of players including the human (default 12). */
  players?: number;
  human?: { name: string; character: CharacterId; weapon: WeaponId } | null;
  map?: MapDef;
  config?: WorldConfig;
  sandbox?: boolean;
  /** Override the bot profile mix (training). */
  profiles?: BotProfileId[];
  /** Controlled experiments: cycle these loadouts across bots instead of profile picks. */
  forceWeapons?: WeaponId[];
  forceCharacters?: CharacterId[];
}

export interface MatchBundle {
  world: World;
  bots: BotManager;
  humanId: number;
  botProfiles: BotProfileId[];
}

export function createMatch(opts: MatchOptions): MatchBundle {
  const rng = new Rng(opts.seed ^ 0x5bd1e995);
  const total = opts.players ?? 12;
  const setups: PlayerSetup[] = [];
  let humanId = -1;
  if (opts.human) {
    setups.push({ name: opts.human.name, isBot: false, character: opts.human.character, weapon: opts.human.weapon });
    humanId = 0;
  }
  const names = rng.shuffle([...BOT_NAMES]);
  const mix = opts.profiles ?? DIFFICULTY_MIX[opts.difficulty];
  const botProfiles: BotProfileId[] = [];
  const botDefs: { id: number; profile: BotProfileId }[] = [];
  while (setups.length < total) {
    const id = setups.length;
    const profileId = mix[(id - (humanId >= 0 ? 1 : 0)) % mix.length]!;
    const prof = BOT_PROFILES[profileId];
    setups.push({
      name: names[(id) % names.length]!,
      isBot: true,
      character: opts.forceCharacters ? opts.forceCharacters[id % opts.forceCharacters.length]! : rng.pick(prof.characters),
      weapon: opts.forceWeapons ? opts.forceWeapons[Math.floor(id / (opts.forceCharacters?.length ?? 1)) % opts.forceWeapons.length]! : rng.pick(prof.weapons),
    });
    botProfiles.push(profileId);
    botDefs.push({ id, profile: profileId });
  }
  const world = new World(opts.map ?? INDUSTRIAL_ZERO, setups, { seed: opts.seed, config: opts.config, sandbox: opts.sandbox });
  const bots = new BotManager(world, botDefs, opts.difficulty, opts.seed);
  return { world, bots, humanId, botProfiles };
}
