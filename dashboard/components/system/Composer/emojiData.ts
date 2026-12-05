/**
 * The emoji the picker offers: a curated set that renders on every current phone and desktop, each with the
 * words it is found by. Written as "emoji words…" lines to stay compact and easy to extend.
 */

export interface Emoji {
  char: string;
  /** Lower-case words it is found by, its name first. */
  words: string[];
}

export interface EmojiCategory {
  id: string;
  label: string;
  emoji: Emoji[];
}

const parse = (lines: string): Emoji[] =>
  lines
    .trim()
    .split('\n')
    .map(line => {
      const [char, ...words] = line.trim().split(/\s+/);
      return { char, words: words.map(w => w.toLowerCase()) };
    });

export const EMOJI_CATEGORIES: EmojiCategory[] = [
  {
    id: 'smileys',
    label: 'Smileys',
    emoji: parse(`
      😀 grinning smile happy
      😃 smiley happy joy
      😄 smile happy laugh
      😁 grin beaming
      😆 laughing satisfied
      😅 sweat smile relief
      😂 joy tears laugh
      🤣 rofl rolling laugh
      🙂 slight smile
      😉 wink
      😊 blush smile happy
      😇 innocent halo angel
      🥰 love hearts adore
      😍 heart eyes love
      🤩 star struck excited
      😘 kiss blow
      😋 yum tasty delicious
      😎 cool sunglasses
      🤗 hug hugging
      🤔 thinking hmm
      🤫 shush quiet secret
      😐 neutral meh
      🙄 eye roll
      😌 relieved calm
      😴 sleeping tired
      🤤 drool
      😷 mask sick
      🤒 thermometer ill
      🥳 party celebrate birthday
      🥺 pleading please
      😢 cry sad tear
      😭 sob crying sad
      😮 wow surprised
      😱 scream shocked
      😤 triumph huff
      😡 angry mad
      🤯 mind blown exploding
      🥶 cold freezing winter
      🥵 hot heat summer
      🤑 money rich
      🤠 cowboy
      😺 cat smile
    `),
  },
  {
    id: 'people',
    label: 'People & gestures',
    emoji: parse(`
      👋 wave hello hi bye
      🤚 raised back hand
      ✋ hand stop high five
      👌 ok perfect
      🤌 pinched fingers
      ✌️ victory peace
      🤞 crossed fingers luck
      🤟 love you
      🤙 call me shaka
      👈 left point
      👉 right point
      👆 up point
      👇 down point
      ☝️ index up
      👍 thumbs up like yes good
      👎 thumbs down dislike no
      👏 clap applause bravo
      🙌 raising hands celebrate hooray
      🤝 handshake deal agreement
      🙏 pray thanks please
      💪 muscle strong flex
      💅 nail polish beauty
      👀 eyes look see
      🧠 brain smart
      👶 baby
      👧 girl
      👦 boy
      👩 woman
      👨 man
      👵 grandmother old woman
      👴 grandfather old man
      👪 family
      💁 information desk help
      🙋 raising hand question
      🤷 shrug
      🧑‍🍳 cook chef
      🧑‍🔧 mechanic repair
      🧑‍⚕️ health worker doctor
      🛍️ shopping bags
    `),
  },
  {
    id: 'hearts',
    label: 'Hearts & symbols',
    emoji: parse(`
      ❤️ red heart love
      🧡 orange heart
      💛 yellow heart
      💚 green heart
      💙 blue heart
      💜 purple heart
      🖤 black heart
      🤍 white heart
      💕 two hearts love
      💖 sparkling heart
      💯 hundred perfect
      ✨ sparkles new shine
      ⭐ star
      🌟 glowing star
      ⚡ zap lightning fast
      🔥 fire hot lit trending
      💥 boom collision
      🎯 target bullseye goal
      ✅ check done yes
      ☑️ ballot check
      ✔️ check mark
      ❌ cross no wrong
      ❗ exclamation important
      ❓ question
      ⚠️ warning caution
      🆕 new
      🆓 free
      🔝 top
      🔜 soon
      📢 loudspeaker announcement
      📣 megaphone announcement
      🔔 bell notification reminder
      ➡️ right arrow
      ⬅️ left arrow
      ⬆️ up arrow
      ⬇️ down arrow
      ♻️ recycle
      ℹ️ information
    `),
  },
  {
    id: 'nature',
    label: 'Nature & weather',
    emoji: parse(`
      🐶 dog puppy
      🐱 cat kitten
      🐻 bear
      🐼 panda
      🦊 fox
      🐰 rabbit bunny
      🐝 bee
      🦋 butterfly
      🌸 cherry blossom spring flower
      🌷 tulip flower
      🌹 rose flower
      🌻 sunflower
      🌼 blossom flower
      💐 bouquet flowers
      🌱 seedling grow plant
      🌿 herb leaf
      🍀 clover luck
      🍁 maple leaf autumn
      🍂 fallen leaf autumn fall
      🌲 evergreen tree
      🎄 christmas tree
      ☀️ sun sunny
      🌤️ sun cloud
      🌧️ rain
      ⛄ snowman winter
      ❄️ snowflake winter snow
      🌈 rainbow
      🌙 moon night
      🌊 wave sea ocean
      🌍 earth globe world
    `),
  },
  {
    id: 'food',
    label: 'Food & drink',
    emoji: parse(`
      🍎 apple
      🍊 orange tangerine
      🍋 lemon
      🍌 banana
      🍉 watermelon summer
      🍇 grapes wine
      🍓 strawberry
      🍒 cherries
      🍑 peach
      🥑 avocado
      🥕 carrot
      🌽 corn
      🍞 bread bakery
      🥐 croissant
      🧀 cheese
      🍕 pizza
      🍔 burger hamburger
      🍟 fries
      🌮 taco
      🥗 salad healthy
      🍝 pasta spaghetti
      🍣 sushi
      🍰 cake dessert
      🎂 birthday cake
      🧁 cupcake
      🍩 donut
      🍪 cookie
      🍫 chocolate
      🍦 ice cream
      ☕ coffee tea hot drink
      🍵 tea
      🧃 juice
      🍷 wine
      🍺 beer
      🥂 cheers toast celebrate
      🍾 champagne celebrate
    `),
  },
  {
    id: 'activities',
    label: 'Activities & travel',
    emoji: parse(`
      🎉 party tada celebrate
      🎊 confetti celebrate
      🎁 gift present
      🎈 balloon party
      🏆 trophy winner
      🥇 gold medal first
      ⚽ football soccer
      🏀 basketball
      🎾 tennis
      🏋️ weight lifting gym
      🧘 yoga
      🚴 cycling bike
      🎮 game controller
      🎨 art palette
      🎵 music note
      🎬 movie film
      🎟️ ticket admission event
      🚗 car
      🚕 taxi
      🚌 bus
      🚚 truck delivery
      🚀 rocket launch
      ✈️ plane flight travel
      🛫 departure flight
      🏖️ beach vacation holiday
      🏔️ mountain
      🏠 house home
      🏪 store shop
      🏥 hospital
      🗺️ map
      📍 pin location
    `),
  },
  {
    id: 'objects',
    label: 'Objects',
    emoji: parse(`
      📱 phone mobile
      💻 laptop computer
      ⌚ watch time
      📷 camera photo
      💡 idea bulb tip
      🔧 wrench tool repair
      🔑 key
      🛒 cart shopping
      💳 card payment
      💰 money bag
      💵 dollar money
      🏷️ tag label price sale
      🎫 ticket coupon
      📦 package box delivery
      ✉️ envelope mail
      📩 mail message
      📅 calendar date
      🗓️ calendar schedule
      ⏰ alarm clock reminder
      ⏳ hourglass time
      📌 pushpin
      📎 paperclip
      ✏️ pencil
      📝 memo note
      📖 book read
      🔒 lock secure
      🛡️ shield safe
      👗 dress fashion
      👟 shoe sneaker
      👜 handbag
      💎 gem diamond
      💄 lipstick beauty
      🧴 lotion
      🕯️ candle
    `),
  },
];

/** Every emoji by its character, to show recent ones and look them up. */
export const EMOJI_BY_CHAR = new Map(EMOJI_CATEGORIES.flatMap(c => c.emoji.map(e => [e.char, e] as const)));
