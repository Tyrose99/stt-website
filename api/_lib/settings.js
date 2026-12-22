/* =====================================================================
   STT BOOKING SETTINGS
   This is the one place to set prices, days, hours, locations and policies.
   Everything marked PLACEHOLDER is waiting on Anthony's real answer.
   ===================================================================== */

export const BUSINESS = {
  name: 'Set The Tone Lacrosse',
  instagram: '@setthetonelacrosse',
  instagramUrl: 'https://www.instagram.com/setthetonelacrosse/',
  timezone: 'America/New_York',
};

/* ---------------------------------------------------------------------
   PAYMENTS
   'test' = only Stripe TEST keys are accepted. No real money can move.
   'live' = real payments. Change this only when it is time to go live.
   --------------------------------------------------------------------- */
export const PAYMENT_MODE = 'test';

/* While a service has no price yet (price: null) the site shows $XX.
   In test mode a checkout for it is charged this pretend amount, clearly
   labelled as a test. In live mode a service with no price cannot be sold. */
export const TEST_AMOUNT = 1;

/* ---------------------------------------------------------------------
   SERVICES AND PRICES
   price      dollars, for example 75 or 49.99. null shows as $XX.   PLACEHOLDER
   calendar   which calendar below it books from. null = no date step.
   location   shown on the confirmation and in the emails.           PLACEHOLDER
   bring      "what to bring" line in the customer email.            PLACEHOLDER
   --------------------------------------------------------------------- */
const TBD_LOCATION = 'Location to be confirmed by STT';
const TBD_BRING = 'STT will let you know what to bring before your session.';

export const SERVICES = [
  { id: 'private',   name: 'Private Training',            price: null, calendar: 'coach',    location: TBD_LOCATION, bring: TBD_BRING, blurb: 'One-on-one work built around your goals.' },
  { id: 'group',     name: 'Group / Line Training',       price: null, calendar: 'coach',    location: TBD_LOCATION, bring: TBD_BRING, blurb: 'Small groups, high intensity, big impact.' },
  { id: 'online',    name: 'Online Training',             price: null, calendar: 'coach',    location: 'Online',     bring: TBD_BRING, blurb: 'Train from anywhere.' },
  { id: 'packets',   name: 'Training Packets',            price: null, calendar: null,       location: null,         bring: null,      blurb: 'Drills, plans, and systems.' },
  { id: 'seminars',  name: 'Recruitment Seminars',        price: null, calendar: 'seminars', location: 'Online',     bring: TBD_BRING, blurb: 'Know the path.' },
  { id: 'clinics',   name: 'Clinics and 3v3 Tournaments', price: null, calendar: 'clinics',  location: TBD_LOCATION, bring: TBD_BRING, blurb: 'Compete and get better in a single afternoon.' },
  { id: 'camps',     name: 'Camps',                       price: null, calendar: 'camps',    location: TBD_LOCATION, bring: TBD_BRING, blurb: 'More touches, more reps, more fun.' },
  { id: 'stringing', name: 'Custom Stringing',            price: null, calendar: null,       location: null,         bring: null,      blurb: 'Custom pockets built for your position and your style.' },
];

/* ---------------------------------------------------------------------
   DAYS AND HOURS                                            ALL PLACEHOLDER
   weekly     start times for each day, 24-hour clock ('16:00' = 4:00 PM).
              Leave a day out if there is nothing that day.
   minutes    how long one session lasts. Keep start times at least this
              far apart so two sessions never overlap.
   spots      how many people can book the same start time.
   daysOff    dates with no bookings, for example ['2027-01-01'].
   Private, Group and Online share the "coach" calendar, so one booking
   takes that time for all three.
   --------------------------------------------------------------------- */
export const CALENDARS = {
  coach: {
    minutes: 60, spots: 1, daysOff: [],
    weekly: {
      mon: ['16:00', '17:00', '18:00'],
      tue: ['16:00', '17:00', '18:00'],
      wed: ['16:00', '17:00', '18:00'],
      thu: ['16:00', '17:00', '18:00'],
      fri: ['16:00', '17:00', '18:00'],
      sat: ['09:00', '10:00', '11:00'],
    },
  },
  seminars: { minutes: 60,  spots: 20, daysOff: [], weekly: { wed: ['20:00'] } },
  clinics:  { minutes: 180, spots: 20, daysOff: [], weekly: { sun: ['09:00'] } },
  camps:    { minutes: 180, spots: 20, daysOff: [], weekly: { sun: ['13:00'] } },
};

export const BOOKING_RULES = {
  minHoursAhead: 12,   // PLACEHOLDER: the soonest someone can book
  maxDaysAhead: 60,    // PLACEHOLDER: the furthest ahead someone can book
};

/* ---------------------------------------------------------------------
   POLICIES                                                  ALL PLACEHOLDER
   --------------------------------------------------------------------- */
export const POLICIES = {
  waiver: 'Placeholder: Anthony\'s waiver goes here before launch.',
  media: 'Placeholder: Anthony\'s photo and video consent wording goes here before launch.',
  cancellation: 'Placeholder: Anthony\'s cancellation and reschedule policy goes here. To make a change, message STT on Instagram.',
};

/* Choices in Step 1 */
export const POSITIONS = ['Attack', 'Midfield', 'Defense', 'Goalie', 'Not sure'];
export const LEVELS = ['Just starting', 'Beginner', 'Intermediate', 'Advanced'];
