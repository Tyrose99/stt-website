// GET /api/availability?service=private&month=2027-01: which times are open. Never says who booked.
import { SERVICES } from './_lib/settings.js';
import { monthAvailability } from './_lib/slots.js';
import { json } from './_lib/http.js';

export async function GET(request) {
  const q = new URL(request.url).searchParams;
  const service = SERVICES.find((s) => s.id === q.get('service'));
  const month = q.get('month') || '';
  if (!service?.calendar || !/^20\d\d-(0[1-9]|1[0-2])$/.test(month)) return json({ error: 'Bad request' }, 400);
  try {
    return json({ days: await monthAvailability(service.calendar, month) });
  } catch (e) {
    console.error('[availability]', e.message);
    return json({ error: 'Times could not be loaded.' }, 500);
  }
}
