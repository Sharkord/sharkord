/**
 * Builds a small, believable community in apps/server/data-release for recording
 * release demos, with hand-written conversations instead of faker filler since every row
 * can end up on camera.
 *
 *   bun run seed:release
 *
 * Only ever touches apps/server/data-release. The marketing tooling copies this script
 * into an export of a release tag and runs it there, so it seeds through that release's
 * own migrations and default seed instead of hard-coding columns that drift between
 * versions. Keep it to tables and columns that rarely change.
 *
 * Log in as alex with password123. Every member shares that password.
 */
import { eq } from 'drizzle-orm';
import fs from 'fs/promises';
import path from 'path';

const RELEASE_DATA_PATH = path.resolve(import.meta.dir, '../data-release');
const MIGRATIONS_PATH = path.resolve(import.meta.dir, '../src/db/migrations');
const PASSWORD = 'password123';

// the server's modules resolve their data path when first imported, and importing the
// config even writes config.ini, so the path has to be pinned before any of them load or
// they fall back to the dev data directory
if (!RELEASE_DATA_PATH.endsWith(path.join('apps', 'server', 'data-release'))) {
  throw new Error(`Refusing to wipe '${RELEASE_DATA_PATH}'.`);
}

process.env.SHARKORD_DATA_PATH = RELEASE_DATA_PATH;

await fs.rm(RELEASE_DATA_PATH, { recursive: true, force: true });
await fs.mkdir(RELEASE_DATA_PATH, { recursive: true });

const { ChannelType, OWNER_ROLE_ID } = await import('@sharkord/shared');
const { DRIZZLE_PATH, PUBLIC_PATH } = await import('../src/helpers/paths');

// loadDb migrates from the data directory, which the server normally fills on boot
await fs.cp(MIGRATIONS_PATH, DRIZZLE_PATH, { recursive: true });

const database = await import('../src/db');
const schema = await import('../src/db/schema');

await database.loadDb();

const { db } = database;
const now = Date.now();
const minutes = (count: number) => now - count * 60_000;
const password = await Bun.password.hash(PASSWORD);

await db.update(schema.settings).set({
  name: 'The Reef',
  description: 'A home for our crew to plan trips, share work and hang out.',
  showWelcomeDialog: false
});

// the default seed creates two categories and four channels, ids 1 to 4
await db
  .update(schema.categories)
  .set({ name: 'Community' })
  .where(eq(schema.categories.id, 1));
await db
  .update(schema.categories)
  .set({ name: 'Voice' })
  .where(eq(schema.categories.id, 2));

const renames: [number, string, string | null][] = [
  [1, 'general', 'Say hi and catch up'],
  [2, 'design', 'Mockups, feedback and inspiration'],
  [3, 'Lounge', null],
  [4, 'Stand-up', null]
];

for (const [id, name, topic] of renames) {
  await db
    .update(schema.channels)
    .set({ name, topic })
    .where(eq(schema.channels.id, id));
}

const extraChannels = await db
  .insert(schema.channels)
  .values(
    [
      ['planning', 'Trips, dates and who brings what'],
      ['gallery', 'Photos from our adventures'],
      ['random', 'Anything goes']
    ].map(([name = '', topic = ''], index) => ({
      type: ChannelType.TEXT,
      name,
      topic,
      position: index + 2,
      categoryId: 1,
      createdAt: now
    }))
  )
  .returning();
const [planning, gallery, random] = extraChannels.map(({ id }) => id);

await db.delete(schema.messages);
await fs.mkdir(PUBLIC_PATH, { recursive: true });

// stores a downloaded picture the way uploads end up, so avatars and attachments render
// like real ones. offline seeding still works, just without pictures
const download = async (url: string, extension: string, userId: number) => {
  let response: Response;

  try {
    response = await fetch(url, { signal: AbortSignal.timeout(10_000) });
  } catch {
    return null;
  }

  if (!response.ok) return null;

  const bytes = new Uint8Array(await response.arrayBuffer());
  const hasher = new Bun.CryptoHasher('md5');
  hasher.update(bytes);
  const name = `${Bun.randomUUIDv7()}.${extension}`;

  await Bun.write(path.join(PUBLIC_PATH, name), bytes);

  const [file] = await db
    .insert(schema.files)
    .values({
      name,
      originalName: `${name.slice(0, 8)}.${extension}`,
      md5: hasher.digest('hex'),
      userId,
      size: bytes.length,
      mimeType: extension === 'png' ? 'image/png' : 'image/jpeg',
      // the client matches image extensions with their dot, as path.extname returns them
      extension: `.${extension}`,
      createdAt: now
    })
    .returning();

  return file!.id;
};

const people = [
  ['Alex', 'Keeps the reef running.'],
  ['Maya', 'Product designer, coffee first.'],
  ['Leo', 'Weekend climber.'],
  ['June', 'Plans every trip down to the minute.'],
  ['Noah', null],
  ['Emi', 'Photos or it did not happen.'],
  ['Sam', 'Synths, bikes and bad puns.'],
  ['Ivy', 'Backend by day, baker by night.'],
  ['Theo', 'Probably on a trail somewhere.'],
  ['Rosa', 'Illustrator. Cat person.'],
  ['Kai', null],
  ['Nina', 'Always down for board games.']
] as const;

const members = await db
  .insert(schema.users)
  .values(
    people.map(([name, bio], index) => ({
      name,
      identity: name.toLowerCase(),
      password,
      avatarId: null,
      bannerId: null,
      bio,
      createdAt: now - (90 - index * 5) * 86_400_000,
      lastLoginAt: minutes(index * 7)
    }))
  )
  .returning();
const id: Record<string, number> = {};

for (const member of members) id[member.identity] = member.id;

// one at a time, the avatar api drops some of a burst of parallel requests
for (const member of members) {
  const avatar = `https://api.dicebear.com/11.x/micah/png?size=256&backgroundColor=b6e3f4,c0aede,d1d4f9,ffd5dc,ffdfbf&seed=${member.name}`;
  const avatarId = await download(avatar, 'png', member.id);

  await db
    .update(schema.users)
    .set({ avatarId })
    .where(eq(schema.users.id, member.id));
}

// role 2 is the default member role from the server's own seed
await db.insert(schema.userRoles).values([
  { userId: id.alex!, roleId: OWNER_ROLE_ID, createdAt: now },
  ...members.map((member) => ({
    userId: member.id,
    roleId: 2,
    createdAt: now
  }))
]);

type TLine = {
  by: string;
  text: string;
  age: number;
  photos?: number[];
  reactions?: Record<string, string[]>;
  replyTo?: number;
  pinned?: boolean;
};

const photo = (picsumId: number) =>
  `https://picsum.photos/id/${picsumId}/1200/800.jpg`;
const link = (href: string) => `<a href="${href}">${href}</a>`;
const channelLink = (channelId: number, name: string) =>
  `<a href="/?channelId=${channelId}">#${name}</a>`;

const conversations: [number, TLine[]][] = [
  [
    1,
    [
      {
        by: 'june',
        text: 'Morning everyone! Who is around this weekend? ☀️',
        age: 180,
        reactions: { '👋': ['leo', 'emi', 'sam'] }
      },
      {
        by: 'leo',
        text: 'Me! Thinking about the coast if the weather holds.',
        age: 176,
        reactions: { '🌊': ['maya', 'theo'] }
      },
      {
        by: 'emi',
        text: 'Count me in, I want sunrise photos from the cliffs.',
        age: 171,
        reactions: { '📸': ['june', 'rosa'] }
      },
      {
        by: 'sam',
        text: 'If there is a campfire I am bringing the ukulele, you have been warned 🎶',
        age: 150,
        reactions: { '😂': ['nina', 'ivy', 'kai', 'leo'] }
      },
      { by: 'maya', text: 'Same. I can drive, the van fits five.', age: 120 },
      {
        by: 'june',
        text: `I started a list in ${channelLink(planning!, 'planning')}, add what you can bring.`,
        age: 96,
        reactions: { '🙌': ['alex', 'noah'] }
      },
      {
        by: 'ivy',
        text: 'I will bake something for the road. Cinnamon rolls or banana bread?',
        age: 70,
        reactions: { '🤤': ['sam', 'nina', 'rosa'] }
      },
      { by: 'nina', text: 'Cinnamon rolls, obviously.', age: 68, replyTo: 6 },
      { by: 'noah', text: 'I have the tent and two sleeping bags.', age: 31 },
      {
        by: 'alex',
        text: 'Nice. Voice call tonight at 8 to sort the details?',
        age: 12,
        reactions: { '👍': ['maya', 'leo', 'june', 'theo', 'kai'] }
      },
      { by: 'maya', text: 'Works for me 👍', age: 9 }
    ]
  ],
  [
    2,
    [
      {
        by: 'maya',
        text: 'Moodboard for the trip poster, feedback welcome before I start.',
        age: 300,
        photos: [1015, 1018],
        reactions: { '😍': ['rosa', 'emi', 'june'] }
      },
      {
        by: 'rosa',
        text: 'Love the first one. I can sketch a shark mascot for the corner if you want.',
        age: 290,
        reactions: { '🦈': ['maya', 'alex', 'sam'] }
      },
      { by: 'maya', text: 'Yes please!', age: 288, replyTo: 1 },
      { by: 'emi', text: 'Maybe a bit more contrast on the date?', age: 230 },
      {
        by: 'leo',
        text: `This is the tool I mentioned: ${link('https://github.com/Sharkord/sharkord')}`,
        age: 200,
        reactions: { '👀': ['ivy', 'kai'] }
      }
    ]
  ],
  [
    planning!,
    [
      {
        by: 'june',
        text: '<strong>Coast trip</strong>, Saturday 7:00 from the station. Packing list: tent, stove, headlamps, snacks, sunscreen.',
        age: 400,
        pinned: true,
        reactions: { '✅': ['leo', 'maya', 'noah', 'emi'] }
      },
      { by: 'noah', text: 'Tent and sleeping bags are covered.', age: 90 },
      {
        by: 'theo',
        text: 'I know a trail to the lighthouse, about two hours each way.',
        age: 60,
        reactions: { '🥾': ['leo', 'june'] }
      },
      {
        by: 'emi',
        text: 'I will bring the camera and spare batteries.',
        age: 20
      }
    ]
  ],
  [
    gallery!,
    [
      {
        by: 'emi',
        text: 'A few favourites from last month, more coming soon.',
        age: 2000,
        photos: [1036, 1039, 1043],
        reactions: { '🔥': ['maya', 'leo', 'rosa', 'theo', 'june'] }
      },
      {
        by: 'theo',
        text: 'The view from the ridge last Sunday.',
        age: 900,
        photos: [1016],
        reactions: { '😮': ['emi', 'kai'] }
      },
      {
        by: 'rosa',
        text: 'Wait, is that the waterfall from the spring trip?',
        age: 880,
        replyTo: 0
      }
    ]
  ],
  [
    random!,
    [
      {
        by: 'sam',
        text: 'Hot take: pineapple belongs on pizza.',
        age: 500,
        reactions: { '😡': ['nina', 'ivy'], '🍍': ['kai', 'sam'] }
      },
      {
        by: 'nina',
        text: 'Board game night next Friday? I just got Wingspan.',
        age: 240,
        reactions: { '🎲': ['ivy', 'kai', 'rosa'] }
      },
      { by: 'kai', text: 'In. I will bring snacks.', age: 235 },
      {
        by: 'ivy',
        text: 'Look who visited my balcony this morning',
        age: 45,
        photos: [1025],
        reactions: { '🥹': ['rosa', 'nina', 'maya', 'emi'] }
      }
    ]
  ]
];

for (const [channelId, lines] of conversations) {
  const ids: number[] = [];

  for (const line of lines) {
    const author = id[line.by]!;
    let replyToMessageId = null;

    if (line.replyTo !== undefined) replyToMessageId = ids[line.replyTo];

    const [message] = await db
      .insert(schema.messages)
      .values({
        channelId,
        userId: author,
        content: `<p>${line.text}</p>`,
        metadata: null,
        replyToMessageId,
        pinned: line.pinned ?? false,
        pinnedAt: line.pinned ? minutes(line.age) : null,
        pinnedBy: line.pinned ? author : null,
        createdAt: minutes(line.age)
      })
      .returning();
    const messageId = message!.id;

    ids.push(messageId);

    const files = await Promise.all(
      (line.photos ?? []).map((picsumId) =>
        download(photo(picsumId), 'jpg', author)
      )
    );

    for (const fileId of files) {
      if (fileId)
        await db
          .insert(schema.messageFiles)
          .values({ messageId, fileId, createdAt: now });
    }

    for (const [emoji, by] of Object.entries(line.reactions ?? {})) {
      await db.insert(schema.messageReactions).values(
        by.map((name) => ({
          messageId,
          userId: id[name]!,
          emoji,
          createdAt: now
        }))
      );
    }
  }
}

console.log(
  `Seeded ${RELEASE_DATA_PATH}\n\n  log in as  alex\n  password   ${PASSWORD}\n`
);

process.exit(0);
