// Server-side check of everything the visitor typed. The browser checks too, but only this one counts.
import { SERVICES, POSITIONS, LEVELS } from './settings.js';

const digits = (s) => s.replace(/\D/g, '');
const isEmail = (s) => /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]{2,}$/.test(s);
const isPhone = (s) => digits(s).length >= 10 && digits(s).length <= 15;

export function validateOrder(raw) {
  const input = raw && typeof raw === 'object' ? raw : {};
  const text = (k, max = 100) => (typeof input[k] === 'string' ? input[k].replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, max) : '');
  const fields = {};
  const need = (k, ok, msg) => { if (!ok) fields[k] = msg; };

  const d = {
    playerName: text('playerName'), playerAge: Number(text('playerAge', 3)), position: text('position'), level: text('level'),
    parentName: text('parentName'), email: text('email', 200), phone: text('phone', 30),
    emergencyName: text('emergencyName'), emergencyPhone: text('emergencyPhone', 30),
  };
  need('playerName', d.playerName, 'Enter the player\'s name.');
  need('playerAge', Number.isInteger(d.playerAge) && d.playerAge >= 4 && d.playerAge <= 99, 'Enter an age from 4 to 99.');
  need('position', POSITIONS.includes(d.position), 'Pick a position.');
  need('level', LEVELS.includes(d.level), 'Pick an experience level.');
  need('parentName', d.parentName || d.playerAge >= 18, 'A parent or guardian is required for players under 18.');
  need('email', isEmail(d.email), 'Enter a valid email.');
  need('phone', isPhone(d.phone), 'Enter a phone number with area code.');
  need('emergencyName', d.emergencyName, 'Enter an emergency contact.');
  need('emergencyPhone', isPhone(d.emergencyPhone), 'Enter a phone number with area code.');

  const service = SERVICES.find((s) => s.id === input.service);
  need('service', service, 'Pick a service.');
  need('waiver', input.waiver === true, 'Please agree to the waiver to continue.');
  need('media', input.media === true, 'Please agree to the photo and video consent to continue.');
  return { fields, ok: Object.keys(fields).length === 0, details: d, service };
}
