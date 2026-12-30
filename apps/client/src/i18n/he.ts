import type { ActionKind, BotLevel, IngredientId } from '@dough/game-config';
import type { ErrorCode } from '@dough/shared';

/** How the player who is reading is called; the other forms below depend on it. */
const ME = 'אני';
const to = (who: string) => (who === ME ? 'לי' : `ל${who}`);
const from = (who: string) => (who === ME ? 'ממני' : `מ${who}`);
const at = (who: string) => (who === ME ? 'אצלי' : `אצל ${who}`);
const of = (who: string) => (who === ME ? 'שלי' : `של ${who}`);
const toward = (who: string) => (who === ME ? 'אליי' : `אל ${who}`);

const ingredients: Record<IngredientId, string> = {
  dough: 'בצק', sauce: 'רוטב', cheese: 'גבינה', onion: 'בצל', mushroom: 'פטריות', olive: 'זיתים', feta: 'בולגרית', chili: 'צ׳ילי',
  pineapple: 'אננס', tuna: 'טונה', artichoke: 'ארטישוק', sweetpotato: 'בטטה',
};
const levels: Record<BotLevel, string> = { easy: 'קל', normal: 'בינוני', hard: 'קשה' };
const people: Record<string, string> = {
  boy: 'איתי הסקרן', girl: 'מיקה', teen: 'רון עם האוזניות', student: 'ירדן מהספרייה', grandma: 'סבתא רות', grandpa: 'סבא משה', tourist: 'אמה התיירת', business: 'ברק מהעסקים',
  artist: 'קולט הציירת', chef: 'השף אנטוניו', surfer: 'שיר מהגלים', professor: 'פרופסור זיו', musician: 'סול המוזיקאי', gardener: 'גיל הגנן', runner: 'נעמה הרצה', diva: 'קרלה הדיווה',
  detective: 'הבלש מקס', baker: 'דליה מהמאפייה', sailor: 'רב־חובל בני', pilot: 'מאיה הטייסת', gamer: 'לי הגיימרית', florist: 'שושנה מהפרחים', twin: 'עומר', magician: 'הקוסם פליקס',
};
const cards: Record<ActionKind, { title: string; text: string }> = {
  'gain-ingredient': { title: 'משלוח אקספרס', text: 'מצרך אחד מהקופה מגיע ישר למדף שלך.' },
  'steal-ingredient': { title: 'הדביבון הגיע', text: 'לוקחים מצרך אחד מהמדף של יריב.' },
  'swap-number-rival': { title: 'החלפת מספרים', text: 'מחליפים מספר של ספק שלך במספר של ספק אצל יריב.' },
  'swap-customer-rival': { title: 'החלפת לקוחות', text: 'הלקוח שלך והלקוח של יריב מתחלפים.' },
  'swap-number-bank': { title: 'מספר מהשק', text: 'שולפים מספר חדש לאחד הספקים, ומחליטים אם להשאיר אותו.' },
  'swap-customer-bank': { title: 'לקוח מהרחוב', text: 'מגיע לקוח חדש, ומחליטים אם להחליף בו את הלקוח שלך.' },
  expired: { title: 'פג תוקף', text: 'מצרך אחד אצל יריב התקלקל. כל היחידות שלו חוזרות לקופה.' },
  shutdown: { title: 'סגור לשיפוצים', text: 'הפיצרייה של יריב נסגרת לתור אחד.' },
  'happy-customer': { title: 'לקוח מרוצה', text: 'עוד לקוח מרוצה נכנס לחשבון, בלי להכין פיצה.' },
  'steal-supplier': { title: 'המשאית נעלמה', text: 'ספק תוספת של יריב עובר אליך עם המספרים שלו. המלאי נשאר אצלו.' },
  'steal-card': { title: 'קלף נעלם', text: 'קלף מוסתר אחד של יריב עובר אליך, בהגרלה.' },
};
const errors: Record<ErrorCode | 'offline', string> = {
  offline: 'אין חיבור לשרת. מנסים שוב.',
  'game-over': 'המשחק הסתיים.', 'not-your-turn': 'עכשיו תור של מישהו אחר.', 'roll-first': 'קודם מטילים קוביות.', 'already-rolled': 'הקוביות כבר הוטלו בתור הזה.', 'choose-first': 'קודם צריך לבחור.',
  'nothing-to-choose': 'אין מה לבחור עכשיו.', 'not-enough-coins': 'אין מספיק מטבעות.', 'bank-empty': 'נגמר בקופה.', 'sold-out': 'אזל מהמלאי.', 'already-owned': 'כבר יש לך את הספק הזה.', 'not-owned': 'אין לך את הספק הזה.',
  'supplier-full': 'אין מקום לעוד מספר אצל הספק הזה.', 'duplicate-number': 'המספר הזה כבר אצל הספק.', 'no-number': 'לא נשארו מספרים.', 'hand-full': 'היד מלאה. קודם משחקים קלף.', 'not-enough-ingredients': 'חסרים מצרכים.',
  'same-ingredient': 'צריך לבחור מצרך אחר.', 'unknown-ingredient': 'המצרך הזה לא במשחק.', 'unknown-player': 'השחקן לא נמצא.', 'unknown-card': 'הקלף הזה לא אצלך.', 'empty-trade': 'צריך להציע משהו ולבקש משהו.', 'trade-open': 'יש כבר הצעה פתוחה.',
  'no-trade': 'ההצעה כבר לא בתוקף.', 'trade-limit': 'אי אפשר להציע עוד עסקאות בתור הזה.', 'rival-lacks': 'אין לצד השני את המצרכים האלה.', 'already-served': 'הלקוח הזה כבר קיבל פיצה בתור הזה.', 'not-eligible': 'עדיין אי אפשר לשרת את הלקוח הזה.',
  'no-customer': 'אין כאן לקוח.', 'no-draft': 'קודם בוחרים הזמנה.', 'not-needed': 'המצרך הזה לא בהזמנה.', 'already-placed': 'המצרך הזה כבר על הפיצה.', 'wrong-order': 'קודם בצק, רוטב וגבינה.', 'not-complete': 'הפיצה עוד לא מוכנה.',
  'card-limit': 'כבר שוחקו מספיק קלפים בתור הזה.', 'card-too-new': 'את הקלף הזה אפשר לשחק מהתור הבא.', 'no-target': 'אין על מי לשחק את הקלף.', 'already-closed': 'הפיצרייה הזאת כבר סגורה.', protected: 'ספקי הבסיס מוגנים.',
  'bad-request': 'משהו השתבש. אפשר לנסות שוב.', 'too-many-requests': 'יותר מדי בקשות. מחכים רגע ומנסים שוב.', 'not-signed-in': 'החיבור הסתיים. מתחברים מחדש.', 'server-error': 'תקלה בשרת. אפשר לנסות שוב.',
  'room-not-found': 'לא מצאנו חדר עם הקוד הזה.', 'room-full': 'החדר מלא.', 'room-started': 'המשחק בחדר הזה כבר התחיל.', 'not-in-room': 'יצאת מהחדר.', 'not-host': 'רק מי שפתח את החדר יכול לשנות.', 'already-in-game': 'יש לך משחק פתוח.',
  'not-enough-players': 'צריך לפחות שני שחקנים.', 'no-game': 'המשחק הזה כבר לא קיים.', 'time-up': 'הזמן נגמר.', 'not-friends': 'אפשר להזמין רק חברים.', 'friend-offline': 'החבר הזה לא מחובר עכשיו.', 'friend-busy': 'החבר הזה באמצע משחק.',
  'already-invited': 'ההזמנה כבר נשלחה.', 'invite-expired': 'ההזמנה כבר לא בתוקף.', 'user-not-found': 'לא מצאנו שחקן כזה.', 'already-friends': 'אתם כבר חברים.', 'username-taken': 'השם הזה כבר תפוס.', 'link-expired': 'הקישור כבר לא בתוקף. אפשר לבקש חדש.', unavailable: 'האפשרות הזאת לא פעילה.',
};

export const he = {
  ingredients, levels, people, cards, errors,
  common: {
    ok: 'אישור', cancel: 'ביטול', close: 'סגירה', back: 'חזרה', on: 'פועל', off: 'כבוי', loading: 'רק רגע…', retry: 'לנסות שוב', save: 'שמירה', copied: 'הועתק', you: ME, coins: 'מטבעות', reconnecting: 'מתחברים מחדש…',
    coinsCount: (n: number) => (n === 1 ? 'מטבע אחד' : `${n} מטבעות`), bot: 'מחשב', guest: 'אורח', menu: 'תפריט', skip: 'דילוג', reload: 'רענון', broken: 'משהו השתבש. רעננו את הדף, והמשחק ימשיך מאותו מקום. אם זה חוזר, כדאי לעדכן את הדפדפן.',
  },
  rotate: { title: 'סובבו את המכשיר', text: 'המשחק משוחק לרוחב', turn: 'לסובב בשבילי', locked: 'המסך לא מסתובב? בטלו את נעילת הסיבוב במכשיר.', widen: 'הרחיבו את החלון' },
  home: {
    play: 'שחק עכשיו', create: 'צור חדר', join: 'הצטרף לחדר', options: 'שינוי הגדרות', resume: 'חזרה למשחק', resumeRoom: 'חזרה לחדר', friends: 'חברים', settings: 'הגדרות', profile: 'פרופיל',
    summary: (rivals: number, level: string, edition: string) => `${rivals === 1 ? 'יריב אחד' : `${rivals} יריבים`} · ${level} · ${edition}`, install: 'להוספה למסך הבית: שיתוף ואז "הוספה למסך הבית"', newGame: 'משחק חדש', leaveOld: 'יש לך משחק פתוח. התחלת משחק חדש תסיים אותו.',
  },
  options: {
    title: 'נגד המחשב', level: 'רמת קושי', rivals: 'מספר יריבים', edition: 'גרסה', classic: 'רגילה', expanded: 'מורחבת', expandedHint: '4 תוספות חדשות וקלפים מיוחדים', start: 'מתחילים',
    timer: 'זמן לתור', noTimer: 'ללא', seconds: (n: number) => `${n} שנ׳`, trading: 'מסחר', scores: 'ניקוד יריבים גלוי', bots: 'מחשב במקומות פנויים', players: 'שחקנים', quick: 'משחק מהיר',
  },
  create: { title: 'חדר חדש', create: 'פתיחת החדר', name: 'השם שלך' },
  join: { title: 'הצטרפות לחדר', code: 'קוד החדר', placeholder: '6 ספרות', paste: 'הדבקה', join: 'כניסה' },
  lobby: {
    title: 'חדר המתנה', code: 'קוד החדר', copy: 'העתקת קישור', whatsapp: 'שיתוף בוואטסאפ', invite: 'הזמנת חברים', vacant: 'מקום פנוי', addBot: 'הוספת מחשב', remove: 'הוצאה', start: 'התחלת משחק', waiting: 'ממתינים למארח', online: 'מחובר', offline: 'מנותק',
    host: 'מארח', leave: 'יציאה מהחדר', settings: 'הגדרות המשחק', message: (url: string) => `בואו לשחק איתי ב־Dough District! ${url}`, fills: 'המחשב ימלא את המקומות הפנויים', alone: 'צריך עוד שחקן אחד לפחות', removed: 'המארח הוציא אותך מהחדר.',
  },
  friends: {
    title: 'חברים', add: 'הוספת חבר', placeholder: 'שם משתמש או אימייל מדויק', send: 'שליחת בקשה', requests: 'בקשות', sent: 'בקשה נשלחה', maybe: 'אם יש חשבון עם הכתובת הזאת, הבקשה נשלחה.', accepted: 'עכשיו אתם חברים!', accept: 'אישור', reject: 'דחייה', invite: 'הזמן למשחק', invited: 'הוזמן',
    remove: 'הסרה', block: 'חסימה', unblock: 'ביטול חסימה', blocked: 'חסומים', first: 'מוסיפים חברים לפי שם המשתמש שלהם, ואז מזמינים אותם למשחק בלחיצה אחת.', yours: 'שם המשתמש שלך:', pending: 'ממתין לאישור', online: 'מחובר', playing: 'במשחק', offline: 'לא מחובר', wants: 'בקשת חברות',
    invites: (name: string) => `הזמנה למשחק ${from(name)}`, joinInvite: 'הצטרף', declineInvite: 'לא עכשיו', declined: 'ההזמנה נדחתה.', confirmRemove: (name: string) => `להסיר את ${name} מהחברים?`, confirmBlock: (name: string) => `לחסום את ${name}? לא תוכלו להזמין זה את זה.`,
  },
  profile: {
    title: 'הפרופיל שלי', name: 'שם במשחק', username: 'שם משתמש', usernameHint: 'כך חברים מוצאים אותך', avatar: 'דמות', games: 'משחקים', wins: 'ניצחונות', signIn: 'שמירת הפרופיל', signInText: 'כניסה עם חשבון תשמור את הפרופיל והחברים גם במכשירים אחרים.', google: 'כניסה עם Google',
    email: 'כניסה עם אימייל', emailPlaceholder: 'האימייל שלך', sendLink: 'שליחת קישור', linkSent: 'שלחנו קישור כניסה. הוא תקף ל־15 דקות.', signedAs: 'החשבון שלך:', logout: 'יציאה מהחשבון', logoutGuest: 'בלי חשבון שמור, יציאה תמחק את הפרופיל והחברים מהמכשיר הזה.', signedIn: 'נכנסת בהצלחה!', failed: 'הכניסה לא הצליחה. אפשר לנסות שוב.',
    guestNote: 'משחקים כאורח. הפרופיל נשמר בדפדפן הזה.', saved: 'נשמר',
  },
  settings: { title: 'הגדרות', music: 'מוזיקה', sounds: 'צלילים', motion: 'פחות אנימציות', language: 'שפה', fullscreen: 'מסך מלא', hints: 'הסברים בתור הראשון', hintsAgain: 'להציג שוב', rules: 'איך משחקים' },
  rules: {
    title: 'איך משחקים',
    lines: [
      'המטרה: לשמח 10 לקוחות לפני כולם. כל לקוח שווה נקודה אחת.',
      'לפני התור הראשון כל אחד בוחר מספר גלוי אחד ושני מספרים סגורים, מצמיד אותם למצרכי הבסיס ומקבל מצרך אחד במתנה.',
      'מטילים קוביות. כל ספק עם המספר שיצא מביא מצרך אחד, גם בתורות של אחרים.',
      'יצא 7? בוחרים מטבע אחד או מצרך אחד.',
      'יש כל המצרכים להזמנה? מכינים פיצה ומגישים. הלקוח משלם.',
      'במטבעות קונים ספקים, מספרים נוספים וקלפי פעולה.',
      'בקופה מחליפים 3 מצרכי בסיס זהים או 2 תוספות זהות במצרך אחר.',
      'הלקוח המרכזי פתוח לכולם. מי שמגיש ראשון זוכה.',
    ],
    note: 'חלק מהמחירים והכמויות זמניים ועשויים להשתנות.',
  },
  game: {
    yourTurn: 'התור שלך!', skipped: 'סגור לשיפוצים: התור שלך עובר', turnOf: (name: string) => `התור ${of(name)}`, roll: 'הטל קוביות', serve: 'הגש פיצה', make: 'הכן פיצה', endTurn: 'סיים תור', shop: 'חנות', exchange: 'קופה', trade: 'מסחר', cards: 'קלפים', central: 'הלקוח המרכזי', mine: 'ההזמנה שלי', order: 'הזמנה', pays: 'משלם',
    undo: 'ביטול האחרון', clear: 'התחלה מחדש', next: (what: string) => `הוסף ${what}`, missing: 'חסר', have: 'יש', ready: 'הכול מוכן!', chooseOrder: 'בחרו הזמנה כדי להכין פיצה', served: 'לקוחות מרוצים', hidden: 'מוסתר', hand: 'קלפים ביד', closed: 'סגור', closedFor: 'מדלג על התור הבא', away: 'מנותק', round: (n: number) => `סבב ${n}`,
    supplierNumbers: 'מספרי ספק', noSupplier: 'בלי ספק', bank: 'הקופה', left: (n: number) => `נשארו ${n}`, seven: 'יצא 7! מה לקחת?', oneCoin: 'מטבע אחד', leave: 'יציאה מהמשחק', leaveText: 'המחשב ימשיך במקומך, ולא יהיה אפשר לחזור למשחק הזה.', leaveSolo: 'המשחק הזה יסתיים.', stay: 'ממשיכים לשחק', timeLeft: 'זמן שנותר', details: (name: string) => `הפיצרייה של ${name}`,
    keepNumber: 'להשאיר את המספר החדש?', keepCustomer: 'להחליף ללקוח החדש?', keep: 'להחליף', decline: 'להשאיר את הקיים', now: 'עכשיו', offered: 'חדש', waitingFor: (name: string) => `ממתינים ל${name}`,
  },
  setup: {
    chooses: (who: string) => `${who}: בוחרים מספרים`, take: 'בחרו מספר גלוי אחד (או מספר סגור)', draw: (n: number): string => (n > 1 ? 'עכשיו בחרו 2 מספרים סגורים' : 'ועוד מספר סגור אחד'), place: 'לאיזה מצרך להצמיד את המספר?', placeTwo: 'בחרו מספר, ואז מצרך להצמיד אליו', gift: 'מתנת פתיחה: בחרו מצרך אחד',
    title: 'מספרי הפתיחה', order: 'סדר הבחירה לפי הקוביות', rolled: (n: string) => `יצא בקוביות: ${n}`, open: 'מספרים גלויים', closed: 'מספרים סגורים', closedNumber: 'מספר סגור', taken: 'המספרים שנבחרו',
  },
  shop: {
    title: 'החנות', suppliers: 'ספקי תוספות', numbers: 'מספר נוסף', card: 'קלף פעולה', price: 'מחיר', buy: 'קנייה', pickNumber: 'בחירת מספר', chance: (n: number) => `${n} מתוך 36 הטלות`, supplierText: (what: string) => `הספק מביא ${what} בכל פעם שהמספר יוצא.`, numberText: 'עוד מספר אצל ספק קיים: יותר הטלות מביאות מצרכים.',
    cardText: 'קלף סמוי: משלוח, החלפה, דביבון ועוד הפתעות.', left: (n: number) => (n ? `במלאי: ${n}` : 'אזל'), full: 'מלא', owned: 'שלך', temporary: 'מחירים זמניים', cardsLeft: (n: number) => `${n} קלפים בחפיסה`, brings: (n: number, what: string) => `מביא ${n} ${what} בכל פעם`,
  },
  exchange: { title: 'החלפה בקופה', give: 'נותנים', get: 'מקבלים', confirm: 'החלפה', none: 'צריך 3 מצרכי בסיס זהים או 2 תוספות זהות.', rate: (n: number) => `${n} תמורת 1` },
  trade: {
    title: 'מסחר', withWhom: 'עם מי?', give: (name: string) => `ממני אל ${name}`, get: (name: string) => `מ${name} אליי`, send: 'שליחת הצעה', offers: (name: string) => `הצעת עסקה מ${name}`, counters: (name: string) => `הצעה נגדית מ${name}`, accept: 'מסכים', reject: 'לא תודה', counter: 'הצעה נגדית', withdraw: 'ביטול ההצעה', waiting: (name: string) => `מחכים לתשובה של ${name}`, nothing: 'אין מצרכים',
  },
  hand: { title: 'הקלפים שלי', empty: 'אין קלפים ביד. אפשר לקנות בחנות.', play: 'שחק קלף', pickRival: 'בחירת יריב', pickIngredient: 'בחירת מצרך', pickSupplier: 'בחירת ספק', pickMine: 'המספר שלי', pickTheirs: 'המספר של היריב', secret: 'רק אתם רואים את הקלפים האלה' },
  finish: { won: 'ניצחת!', lost: (name: string) => `הניצחון של ${name}!`, served: 'לקוחות', pizzas: 'פיצות', earned: 'מטבעות', trades: 'עסקאות', cards: 'קלפים', again: 'משחק חוזר', waiting: 'ממתינים לאחרים…', home: 'למסך הראשי', wants: 'רוצה עוד משחק', startNow: 'להתחיל עכשיו' },
  coach: {
    roll: 'הטל את הקוביות', received: 'קיבלת מצרכים! ספק עם המספר שיצא מביא אותם למדף.', customer: 'זה הלקוח שלך. ככה הוא אוהב את הפיצה.', missing: (what: string) => `חסר לך: ${what}`, buy: 'יש לך מספיק מטבעות לקנות ספק או מספר בחנות.', exchange: 'אפשר להחליף מצרכים מיותרים בקופה.', make: 'יש לך הכול! אפשר להכין את הפיצה.', add: 'הקישו על המצרכים המסומנים, או גררו אותם לפיצה.',
    serve: 'הפיצה מוכנה להגשה!', central: 'הלקוח המרכזי מחכה לכולם. מי שמגיש ראשון זוכה.', end: 'סיימת? מעבירים את התור.', skip: 'בלי הסברים',
  },
  said: {
    rolled: (who: string, n: number) => `${who}: יצא ${n}`, nobody: 'הפעם אין ספקים עם המספר הזה', took: (who: string, what: string) => `${who}: ${what} מהקופה`, bought: (who: string, what: string) => `${who}: ספק ${what} חדש`, number: (who: string, what: string, n: number) => `${who}: המספר ${n} נוסף לספק ${what}`, card: (who: string) => `${who}: קלף פעולה חדש`,
    exchanged: (who: string, n: number, give: string, get: string) => `${who}: ${n} ${give} תמורת ${get}`, offered: (who: string, whom: string) => `${who}: הצעת עסקה ${to(whom)}`, countered: (who: string) => `${who}: הצעה נגדית`, agreed: (who: string, whom: string) => `${who} ו${whom}: יש עסקה!`, refused: (who: string) => `${who}: לא תודה`, cancelled: 'ההצעה בוטלה', baking: (who: string) => `${who}: פיצה בהכנה`,
    served: (who: string, n: number) => `${who}: הפיצה הוגשה! ${n} מטבעות`, played: (who: string, card: string) => `${who}: ${card}`, stolen: (who: string, what: string, whom: string) => `${who}: לקיחת ${what} ${from(whom)}`, expired: (what: string, whom: string) => `פג תוקף ${at(whom)}: ${what}`, gained: (who: string, what: string) => `${who}: משלוח של ${what}`, swapped: (who: string, whom: string) => `${who} ו${whom}: החלפה`,
    closed: (whom: string) => `הפיצרייה ${of(whom)} נסגרה לתור אחד`, happy: (who: string) => `עוד לקוח מרוצה ${at(who)}`, supplier: (who: string, what: string, whom: string) => `ספק ${what} עבר ${from(whom)} ${toward(who)}`, hidden: (who: string, whom: string) => `קלף סמוי עבר ${from(whom)} ${toward(who)}`, timeUp: (who: string) => `נגמר הזמן ${of(who)}`, skipped: (who: string) => `${who}: סגור לתור אחד`,
    kept: (who: string) => `${who}: החדש נשאר`, declined: (who: string) => `${who}: הקיים נשאר`, left: (who: string) => `המחשב משחק מעכשיו במקום ${who}`, arrived: 'לקוח חדש הגיע', began: 'המשחק מתחיל!', numberTaken: (who: string, n: number) => `${who}: המספר ${n}`,
  },
};

export type Dictionary = typeof he;
