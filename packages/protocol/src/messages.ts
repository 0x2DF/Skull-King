import { CURSED_CARDS, FULL_DECK_SIZE, type CursedCard } from '@skull-king/engine';
import { z } from 'zod';

export const PROTOCOL_VERSION = 1;

export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // no I, L, O, 0, 1
export const ROOM_CODE_LENGTH = 5;
export const MAX_NAME_LENGTH = 20;
export const MAX_CHAT_LENGTH = 200;

/** The faces players can wear (the web app has a picture for each). No two in a room share one. */
export const AVATARS = [
  'skull-king',
  'bendt',
  'harry',
  'juanita',
  'rascal',
  'rosie',
  'tigress',
  'alyra',
  'sirena',
  'jolly-roger',
] as const;
export const avatarSchema = z.enum(AVATARS);
export type Avatar = z.infer<typeof avatarSchema>;

const name = z.string().trim().min(1).max(MAX_NAME_LENGTH);
const code = z
  .string()
  .trim()
  .toUpperCase()
  .regex(new RegExp(`^[${ROOM_CODE_ALPHABET}]{${ROOM_CODE_LENGTH}}$`));
const seat = z.number().int().min(0).max(7);
const cardId = z.number().int().min(1).max(FULL_DECK_SIZE);

/** The Cursed Seas cards. All optional: settings saved before a card existed don't name it. */
const cursedSchema = z.strictObject(
  Object.fromEntries(CURSED_CARDS.map((card) => [card, z.boolean().optional()])) as Record<
    CursedCard,
    z.ZodOptional<z.ZodBoolean>
  >,
);

/** Room settings the host can change. `handSizes` defaults from the player count at start. */
export const roomConfigSchema = z.strictObject({
  handSizes: z.array(z.number().int().min(1).max(20)).min(1).max(20).optional(),
  scoring: z.enum(['classic', 'rascal']),
  cards: z.strictObject({
    tigress: z.boolean(),
    loot: z.boolean(),
    kraken: z.boolean(),
    whale: z.boolean(),
  }),
  cursed: cursedSchema.optional(),
  pirateAbilities: z.boolean(),
  cannon: z.boolean(),
  /** Bots taunt the table in chat. Not a game rule: the engine never sees it. */
  botChatter: z.boolean().optional(),
  timeouts: z.strictObject({
    bidMs: z.number().int().min(1000).max(600_000),
    playMs: z.number().int().min(1000).max(600_000),
    abilityMs: z.number().int().min(1000).max(600_000),
  }),
});
export type RoomConfig = z.infer<typeof roomConfigSchema>;

/** Bot difficulties, easiest first (the lobby lists them in this order). */
export const BOT_LEVELS = ['easy', 'medium', 'hard', 'veryHard'] as const;
export const botLevelSchema = z.enum(BOT_LEVELS);
export type BotLevel = z.infer<typeof botLevelSchema>;

export const abilityPayloadSchema = z.discriminatedUnion('ability', [
  z.strictObject({ ability: z.literal('rosie'), leader: seat }),
  z.strictObject({ ability: z.literal('bendt'), discard: z.tuple([cardId, cardId]) }),
  z.strictObject({ ability: z.literal('juanita') }),
  z.strictObject({
    ability: z.literal('harry'),
    delta: z.union([z.literal(-1), z.literal(0), z.literal(1)]),
  }),
]);

export const choicePayloadSchema = z.discriminatedUnion('choice', [
  z.strictObject({
    choice: z.literal('navigator'),
    suit: z.enum(['parrot', 'chest', 'map', 'roger']),
  }),
  z.strictObject({ choice: z.literal('lookout'), target: seat }),
  z.strictObject({ choice: z.literal('siren'), target: seat }),
  z.strictObject({ choice: z.literal('underTheTable'), target: seat }),
  z.strictObject({ choice: z.literal('look') }),
  z.strictObject({ choice: z.literal('swap'), card: cardId }),
]);

const env = <T extends string, P extends z.ZodType>(type: T, payload: P) =>
  z.strictObject({
    v: z.literal(PROTOCOL_VERSION),
    type: z.literal(type),
    seq: z.number().int().optional(),
    payload,
  });
const empty = z.strictObject({});

/** Client → server. Identity comes from the session cookie, never from a message. */
export const clientMessageSchema = z.discriminatedUnion('type', [
  env('createRoom', z.strictObject({ name, config: roomConfigSchema.optional() })),
  env('joinRoom', z.strictObject({ code, name })),
  env('leaveRoom', empty),
  env('setConfig', z.strictObject({ config: roomConfigSchema })),
  env('ready', z.strictObject({ ready: z.boolean() })),
  env('setAvatar', z.strictObject({ avatar: avatarSchema })),
  env('addBot', z.strictObject({ level: botLevelSchema })),
  env('start', empty),
  env('bid', z.strictObject({ n: z.number().int().min(0).max(20) })),
  env('cannon', z.strictObject({ load: z.enum(['cannonball', 'grapeshot']) })),
  env('wager', z.strictObject({ amount: z.union([z.literal(0), z.literal(10), z.literal(20)]) })),
  env('play', z.strictObject({ card: cardId, as: z.enum(['pirate', 'escape']).optional() })),
  env('ability', z.strictObject({ payload: abilityPayloadSchema })),
  env('choose', z.strictObject({ payload: choicePayloadSchema })),
  env('chat', z.strictObject({ text: z.string().trim().min(1).max(MAX_CHAT_LENGTH) })),
  env('mute', z.strictObject({ playerId: z.string().max(64), muted: z.boolean() })),
  env('kick', z.strictObject({ playerId: z.string().max(64) })),
  env('resync', empty),
  env('ping', z.strictObject({ clientTime: z.number().optional() })),
]);

export type ClientMessage = z.infer<typeof clientMessageSchema>;
export type ClientMessageType = ClientMessage['type'];

/** Payload type for a given client message type. */
export type ClientPayload<T extends ClientMessageType> = Extract<
  ClientMessage,
  { type: T }
>['payload'];

/** How long a finished trick stays on the table: the server waits, the page shows it. */
export const TRICK_HOLD_MS = 2800;
