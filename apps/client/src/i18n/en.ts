import type { Dictionary } from './he.ts';

const ME = 'Me';
const You = (who: string) => (who === ME ? 'You' : who);
const you = (who: string) => (who === ME ? 'you' : who);
const Your = (who: string) => (who === ME ? 'Your' : `${who}’s`);
const plural = (n: number, one: string, many: string) => (n === 1 ? `1 ${one}` : `${n} ${many}`);

export const en: Dictionary = {
  ingredients: { dough: 'Dough', sauce: 'Sauce', cheese: 'Cheese', onion: 'Onion', mushroom: 'Mushrooms', olive: 'Olives', feta: 'Feta', chili: 'Chili', pineapple: 'Pineapple', tuna: 'Tuna', artichoke: 'Artichoke', sweetpotato: 'Sweet potato' },
  levels: { easy: 'Easy', normal: 'Normal', hard: 'Hard' },
  people: {
    boy: 'Curious Ethan', girl: 'Mika', teen: 'DJ Ron', student: 'Jordan from the library', grandma: 'Grandma Ruth', grandpa: 'Grandpa Moe', tourist: 'Emma the tourist', business: 'Mr. Barak', artist: 'Colette the painter', chef: 'Chef Antonio', surfer: 'Shir from the waves', professor: 'Professor Ziv',
    musician: 'Sol the musician', gardener: 'Gil the gardener', runner: 'Naomi the runner', diva: 'Carla the diva', detective: 'Detective Max', baker: 'Dahlia the baker', sailor: 'Captain Benny', pilot: 'Maya the pilot', gamer: 'Lee the gamer', florist: 'Rose the florist', twin: 'Omer', magician: 'Felix the magician',
  },
  cards: {
    'gain-ingredient': { title: 'Express delivery', text: 'One ingredient from the bank goes straight to your shelf.' },
    'steal-ingredient': { title: 'The raccoon is here', text: 'Take one ingredient from a rival’s shelf.' },
    'swap-number-rival': { title: 'Swap numbers', text: 'Swap a number of one of your suppliers with a number of a rival’s supplier.' },
    'swap-customer-rival': { title: 'Swap customers', text: 'Your customer and a rival’s customer change places.' },
    'swap-number-bank': { title: 'Number from the bag', text: 'Draw a new number for one of your suppliers, then decide whether to keep it.' },
    'swap-customer-bank': { title: 'Customer from the street', text: 'A new customer walks in. Decide whether to swap yours for them.' },
    expired: { title: 'Past its date', text: 'One ingredient of a rival has gone off. All of it goes back to the bank.' },
    shutdown: { title: 'Closed for repairs', text: 'A rival’s pizzeria is closed for one turn.' },
    'happy-customer': { title: 'Happy customer', text: 'One more happy customer counts for you, without making a pizza.' },
    'steal-supplier': { title: 'The van is gone', text: 'A rival’s topping supplier comes to you with its numbers. Their stock stays.' },
    'steal-card': { title: 'A card is gone', text: 'One hidden card of a rival comes to you, drawn at random.' },
  },
  errors: {
    offline: 'No connection to the server. Trying again.',
    'game-over': 'The game is over.', 'not-your-turn': 'It is somebody else’s turn.', 'roll-first': 'Roll the dice first.', 'already-rolled': 'The dice were already rolled this turn.', 'choose-first': 'Make your choice first.', 'nothing-to-choose': 'There is nothing to choose now.', 'not-enough-coins': 'Not enough coins.', 'bank-empty': 'The bank has run out.', 'sold-out': 'Sold out.',
    'already-owned': 'You already have this supplier.', 'not-owned': 'You do not have this supplier.', 'supplier-full': 'This supplier is full.', 'duplicate-number': 'This supplier already has that number.', 'no-number': 'No numbers left.', 'hand-full': 'Your hand is full. Play a card first.', 'not-enough-ingredients': 'Some ingredients are missing.', 'same-ingredient': 'Choose a different ingredient.', 'unknown-ingredient': 'This ingredient is not in the game.',
    'unknown-player': 'Player not found.', 'unknown-card': 'You do not have this card.', 'empty-trade': 'Offer something and ask for something.', 'trade-open': 'There is already an open offer.', 'no-trade': 'The offer is no longer valid.', 'trade-limit': 'No more offers this turn.', 'rival-lacks': 'They do not have these ingredients.', 'already-served': 'This customer already got a pizza this turn.', 'not-eligible': 'You cannot serve this customer yet.', 'no-customer': 'There is no customer here.',
    'no-draft': 'Choose an order first.', 'not-needed': 'This ingredient is not in the order.', 'already-placed': 'This ingredient is already on the pizza.', 'wrong-order': 'Dough, sauce and cheese come first.', 'not-complete': 'The pizza is not ready yet.', 'card-limit': 'No more cards this turn.', 'card-too-new': 'You can play this card from your next turn.', 'no-target': 'There is nobody to play this card on.', 'already-closed': 'This pizzeria is already closed.', protected: 'Base suppliers are protected.',
    'bad-request': 'Something went wrong. Please try again.', 'too-many-requests': 'Too many requests. Wait a moment and try again.', 'not-signed-in': 'The session has ended. Connecting again.', 'server-error': 'The server has a problem. Please try again.', 'room-not-found': 'There is no room with this code.', 'room-full': 'The room is full.', 'room-started': 'The game in this room has already started.', 'not-in-room': 'You have left the room.', 'not-host': 'Only the host can change this.',
    'already-in-game': 'You have a game in progress.', 'not-enough-players': 'At least two players are needed.', 'no-game': 'This game no longer exists.', 'time-up': 'Time is up.', 'not-friends': 'You can only invite friends.', 'friend-offline': 'This friend is not online.', 'friend-busy': 'This friend is in a game.', 'already-invited': 'The invitation was already sent.', 'invite-expired': 'The invitation is no longer valid.', 'user-not-found': 'We could not find this player.', 'already-friends': 'You are already friends.',
    'username-taken': 'This name is taken.', 'link-expired': 'This link is no longer valid. You can ask for a new one.', unavailable: 'This option is not available.',
  },
  common: { ok: 'OK', cancel: 'Cancel', close: 'Close', back: 'Back', on: 'On', off: 'Off', loading: 'One moment…', retry: 'Try again', save: 'Save', copied: 'Copied', you: ME, coins: 'Coins', reconnecting: 'Reconnecting…', coinsCount: (n) => plural(n, 'coin', 'coins'), bot: 'Computer', guest: 'Guest', menu: 'Menu', skip: 'Skip', reload: 'Reload', broken: 'Something went wrong. Reload the page and the game goes on from the same place. If it happens again, please update your browser.' },
  rotate: { title: 'Turn your device', text: 'The game is played sideways', turn: 'Turn it for me', locked: 'It does not turn? Switch off the rotation lock of your device.', widen: 'Make the window wider' },
  home: {
    play: 'Play now', create: 'Create room', join: 'Join room', options: 'Change settings', resume: 'Back to the game', resumeRoom: 'Back to the room', friends: 'Friends', settings: 'Settings', profile: 'Profile',
    summary: (rivals, level, edition) => `${plural(rivals, 'rival', 'rivals')} · ${level} · ${edition}`, install: 'To add it to your home screen: Share, then “Add to Home Screen”', newGame: 'New game', leaveOld: 'You have a game in progress. Starting a new one ends it.',
  },
  options: { title: 'Against the computer', level: 'Difficulty', rivals: 'Number of rivals', edition: 'Edition', classic: 'Classic', expanded: 'Expanded', expandedHint: '4 new toppings and special cards', start: 'Start', timer: 'Time per turn', noTimer: 'None', seconds: (n) => `${n}s`, trading: 'Trading', scores: 'Show rivals’ scores', bots: 'Computer fills empty seats', players: 'Players', quick: 'Quick game' },
  create: { title: 'New room', create: 'Open the room', name: 'Your name' },
  join: { title: 'Join a room', code: 'Room code', placeholder: '6 digits', paste: 'Paste', join: 'Join' },
  lobby: {
    title: 'Waiting room', code: 'Room code', copy: 'Copy link', whatsapp: 'Share on WhatsApp', invite: 'Invite friends', vacant: 'Vacant', addBot: 'Add computer', remove: 'Remove', start: 'Start game', waiting: 'Waiting for the host', online: 'Online', offline: 'Offline', host: 'Host', leave: 'Leave the room', settings: 'Game settings', message: (url) => `Come and play Dough District with me! ${url}`,
    fills: 'The computer takes the empty seats', alone: 'At least one more player is needed', removed: 'The host removed you from the room.',
  },
  friends: {
    title: 'Friends', add: 'Add a friend', placeholder: 'Username or exact email', send: 'Send request', requests: 'Requests', sent: 'Request sent', maybe: 'If this address has an account, the request was sent.', accepted: 'You are friends now!', accept: 'Accept', reject: 'Decline', invite: 'Invite to play', invited: 'Invited', remove: 'Remove', block: 'Block', unblock: 'Unblock', blocked: 'Blocked',
    first: 'Add friends by their username, then invite them to a game with one tap.', yours: 'Your username:', pending: 'Waiting for an answer', online: 'Online', playing: 'In a game', offline: 'Offline', wants: 'wants to be your friend', invites: (name) => `${name} invites you to play`, joinInvite: 'Join', declineInvite: 'Not now', declined: 'The invitation was declined.', confirmRemove: (name) => `Remove ${name} from your friends?`, confirmBlock: (name) => `Block ${name}? You will not be able to invite each other.`,
  },
  profile: {
    title: 'My profile', name: 'Name in the game', username: 'Username', usernameHint: 'This is how friends find you', avatar: 'Character', games: 'Games', wins: 'Wins', signIn: 'Keep your profile', signInText: 'Sign in to keep your profile and friends on other devices too.', google: 'Sign in with Google', email: 'Sign in by email', emailPlaceholder: 'Your email', sendLink: 'Send link', linkSent: 'We sent a sign-in link. It is valid for 15 minutes.',
    signedAs: 'Signed in as', logout: 'Sign out', logoutGuest: 'Without a saved account, signing out deletes your profile and friends from this device.', signedIn: 'You are signed in!', failed: 'Signing in did not work. Please try again.', guestNote: 'You are playing as a guest. Your profile is kept in this browser.', saved: 'Saved',
  },
  settings: { title: 'Settings', music: 'Music', sounds: 'Sounds', motion: 'Fewer animations', language: 'Language', fullscreen: 'Full screen', hints: 'First-turn hints', hintsAgain: 'Show again', rules: 'How to play' },
  rules: {
    title: 'How to play',
    lines: [
      'The goal: make 10 customers happy before anybody else. Every customer is worth one point.',
      'Before the first turn everybody takes one face-up and two hidden numbers, puts them on the base ingredients and gets one ingredient as a gift.',
      'Roll the dice. Every supplier with that number brings one ingredient, also on other players’ turns.',
      'Rolled a 7? Take one coin or one ingredient.',
      'Got everything for an order? Make the pizza and serve it. The customer pays.',
      'Coins buy suppliers, extra numbers and action cards.',
      'At the bank, swap 3 equal base ingredients or 2 equal toppings for another ingredient.',
      'The customer in the middle is there for everybody. Whoever serves first gets the point.',
    ],
    note: 'Some prices and amounts are temporary and may change.',
  },
  game: {
    yourTurn: 'Your turn!', skipped: 'Closed for repairs: you miss this turn', turnOf: (name) => `${Your(name)} turn`, roll: 'Roll dice', serve: 'Serve', make: 'Make pizza', endTurn: 'End turn', shop: 'Shop', exchange: 'Bank', trade: 'Trade', cards: 'Cards', central: 'Public order', mine: 'My order', order: 'Order', pays: 'Pays', undo: 'Undo last', clear: 'Start over', next: (what) => `Add ${what.toLowerCase()}`, missing: 'Missing', have: 'Have', ready: 'All set!',
    chooseOrder: 'Choose an order to make a pizza', served: 'Happy customers', hidden: 'Hidden', hand: 'Cards in hand', closed: 'Closed', closedFor: 'Misses the next turn', away: 'Offline', round: (n) => `Round ${n}`, supplierNumbers: 'Supplier numbers', noSupplier: 'No supplier', bank: 'The bank', left: (n) => `${n} left`, seven: 'A 7! What do you take?', oneCoin: 'One coin', leave: 'Leave the game',
    leaveText: 'The computer plays on for you, and you cannot come back to this game.', leaveSolo: 'This game will end.', stay: 'Keep playing', timeLeft: 'Time left', details: (name) => `${name}’s pizzeria`, keepNumber: 'Keep the new number?', keepCustomer: 'Swap for the new customer?', keep: 'Swap', decline: 'Keep the old one', now: 'Now', offered: 'New', waitingFor: (name) => `Waiting for ${name}`,
  },
  setup: {
    chooses: (who) => `${Your(who)} choice`, take: 'Choose one face-up number (or a hidden one)', draw: (n) => (n > 1 ? 'Now choose 2 hidden numbers' : 'And one more hidden number'), place: 'Which ingredient gets this number?', placeTwo: 'Choose a number, then its ingredient', gift: 'Opening gift: choose one ingredient',
    title: 'Opening numbers', order: 'Order of choosing, by the dice', rolled: (n) => `Rolled: ${n}`, open: 'Face-up numbers', closed: 'Hidden numbers', closedNumber: 'Hidden number', taken: 'Chosen numbers',
  },
  shop: {
    title: 'Shop', suppliers: 'Topping suppliers', numbers: 'Extra number', card: 'Action card', price: 'Price', buy: 'Buy', pickNumber: 'Choose a number', chance: (n) => `${n} of 36 rolls`, supplierText: (what) => `Brings ${what.toLowerCase()} every time its number is rolled.`, numberText: 'Another number on a supplier you have: more rolls bring ingredients.', cardText: 'A hidden card: deliveries, swaps, a raccoon and more surprises.',
    left: (n) => (n ? `${n} left` : 'Sold out'), full: 'Full', owned: 'Yours', temporary: 'Temporary prices', cardsLeft: (n) => `${n} cards in the deck`, brings: (n, what) => `Brings ${n} ${what.toLowerCase()} each time`,
  },
  exchange: { title: 'Swap at the bank', give: 'Give', get: 'Get', confirm: 'Swap', none: 'You need 3 equal base ingredients or 2 equal toppings.', rate: (n) => `${n} for 1` },
  trade: { title: 'Trade', withWhom: 'With whom?', give: (name) => `I give ${name}`, get: (name) => `${name} gives me`, send: 'Send offer', offers: (name) => `${name} offers a trade`, counters: (name) => `${name} suggests something else`, accept: 'Agree', reject: 'No, thanks', counter: 'Counter-offer', withdraw: 'Withdraw', waiting: (name) => `Waiting for ${name}`, nothing: 'No ingredients' },
  hand: { title: 'My cards', empty: 'No cards in your hand. You can buy some in the shop.', play: 'Play card', pickRival: 'Choose a rival', pickIngredient: 'Choose an ingredient', pickSupplier: 'Choose a supplier', pickMine: 'My number', pickTheirs: 'Their number', secret: 'Only you can see these cards' },
  finish: { won: 'You won!', lost: (name) => `${name} wins!`, served: 'Customers', pizzas: 'Pizzas', earned: 'Coins', trades: 'Trades', cards: 'Cards', again: 'Play again', waiting: 'Waiting for the others…', home: 'Main screen', wants: 'wants another game', startNow: 'Start now' },
  coach: {
    roll: 'Roll the dice', received: 'You got ingredients! A supplier with the rolled number brings them to your shelf.', customer: 'This is your customer, and this is the pizza they like.', missing: (what) => `You still need: ${what}`, buy: 'You have enough coins for a supplier or a number in the shop.', exchange: 'You can swap spare ingredients at the bank.', make: 'You have everything! Make the pizza.', add: 'Tap the marked ingredients, or drag them onto the pizza.',
    serve: 'The pizza is ready to serve!', central: 'The customer in the middle waits for everybody. Whoever serves first gets the point.', end: 'Done? Pass the turn.', skip: 'No hints',
  },
  said: {
    rolled: (who, n) => `${You(who)}: rolled ${n}`, nobody: 'No supplier has this number', took: (who, what) => `${You(who)}: ${what.toLowerCase()} from the bank`, bought: (who, what) => `${You(who)}: new supplier, ${what.toLowerCase()}`, number: (who, what, n) => `${You(who)}: added ${n} to ${what.toLowerCase()}`, card: (who) => `${You(who)}: new action card`, exchanged: (who, n, give, get) => `${You(who)}: ${n} ${give.toLowerCase()} for ${get.toLowerCase()}`,
    offered: (who, whom) => `${You(who)}: a trade offer for ${you(whom)}`, countered: (who) => `${You(who)}: a counter-offer`, agreed: (who, whom) => `${You(who)} and ${you(whom)} made a deal!`, refused: (who) => `${You(who)}: no, thanks`, cancelled: 'The offer was withdrawn', baking: (who) => `${You(who)}: making a pizza`, served: (who, n) => `${You(who)}: pizza served for ${n} coins!`, played: (who, card) => `${You(who)}: ${card}`,
    stolen: (who, what, whom) => `${You(who)}: took ${what.toLowerCase()} from ${you(whom)}`, expired: (what, whom) => `${Your(whom)} ${what.toLowerCase()} went off`, gained: (who, what) => `${You(who)}: a delivery of ${what.toLowerCase()}`, swapped: (who, whom) => `${You(who)} and ${you(whom)} swapped`, closed: (whom) => `${Your(whom)} pizzeria is closed for one turn`, happy: (who) => `One more happy customer for ${you(who)}`,
    supplier: (who, what, whom) => `The ${what.toLowerCase()} supplier moved from ${you(whom)} to ${you(who)}`, hidden: (who, whom) => `A hidden card moved from ${you(whom)} to ${you(who)}`, timeUp: (who) => `${You(who)}: out of time`, skipped: (who) => `${You(who)}: closed for one turn`, kept: (who) => `${You(who)}: kept the new one`, declined: (who) => `${You(who)}: kept the old one`,
    left: (who) => `The computer now plays for ${who}`, arrived: 'A new customer has arrived', began: 'The game begins!', numberTaken: (who, n) => `${who}: number ${n}`,
  },
};
