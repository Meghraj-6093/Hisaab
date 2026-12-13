import { MAX_BILL_PAISE, parseRupeesToPaise } from '../../lib/money';
import { adminDb } from '../_lib/admin';
import { requireUser } from '../_lib/auth';
import { ApiError, handle, json, mustEnv, readJson, UUID_RE } from '../_lib/http';

export const maxDuration = 30;

const DAILY_LIMIT = 30;
const MAX_BYTES = 5 * 1024 * 1024;
const FILE_RE = /^[0-9a-f-]{36}[.](jpg|png|webp)$/;
const MIME: Record<string, string> = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };

const PROMPT = `You read photos of Indian shop and restaurant bills. Reply with JSON only, matching the given schema.

Rules:
1. All money is in Indian rupees. Write amounts as plain numbers with at most 2 decimals. No rupee sign, no commas. Example: 1250.5
2. items: one entry for each line that was charged. name is the item name as printed, cleaned up, at most 80 characters. qty is the quantity, or 1 if no quantity is printed. amount is the line total for that item (quantity times unit price), not the unit price.
3. Never put tax, GST, CGST, SGST, VAT, cess, service charge, tip, discount, round off, subtotal or total lines in items.
4. tax: the sum of all tax lines (GST, CGST, SGST, VAT, cess). 0 if none.
5. service: service charge plus tip. 0 if none.
6. discount: the sum of all discounts, as a positive number. 0 if none.
7. Ignore round off lines.
8. total: the final amount to pay as printed (Grand Total, Net Payable, Amount Due). null if you cannot read it.
9. merchant: the shop or restaurant name, or null.
10. Do not invent anything that is not printed. If the photo is not a bill or cannot be read, reply with {"merchant": null, "items": [], "tax": 0, "service": 0, "discount": 0, "total": null}.`;

const RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    merchant: { type: 'STRING', nullable: true },
    items: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: { name: { type: 'STRING' }, qty: { type: 'NUMBER' }, amount: { type: 'NUMBER' } },
        required: ['name', 'qty', 'amount'],
      },
    },
    tax: { type: 'NUMBER' },
    service: { type: 'NUMBER' },
    discount: { type: 'NUMBER' },
    total: { type: 'NUMBER', nullable: true },
  },
  required: ['merchant', 'items', 'tax', 'service', 'discount', 'total'],
};

function toPaise(v: unknown): number | null {
  if (typeof v !== 'number' || !Number.isFinite(v) || v < 0) return null;
  return parseRupeesToPaise(v.toFixed(2));
}

export const POST = handle(async (request) => {
  const { userId } = await requireUser(request);
  const body = await readJson<{ room_id?: string; path?: string }>(request);
  const roomId = String(body.room_id ?? '');
  const path = String(body.path ?? '');
  if (!UUID_RE.test(roomId)) throw new ApiError(400, 'invalid_input', 'room_id is missing.');
  const [folder, file, ...rest] = path.split('/');
  if (folder !== roomId || rest.length || !file || !FILE_RE.test(file)) {
    throw new ApiError(400, 'bad_receipt_path', 'That photo path is not valid.');
  }

  const db = adminDb();
  const { data: member } = await db
    .from('room_members')
    .select('user_id')
    .eq('room_id', roomId)
    .eq('user_id', userId)
    .maybeSingle();
  if (!member) throw new ApiError(403, 'not_a_member', 'You are not in this room.');
  const { data: room } = await db.from('rooms').select('archived_at').eq('id', roomId).single();
  if (room?.archived_at) throw new ApiError(409, 'room_archived', 'This room is archived.');

  const { data: pro } = await db.rpc('is_pro', { p_user: userId });
  if (pro !== true) throw new ApiError(403, 'pro_required', 'Receipt scan is a Pro feature.');

  const { data: claimData, error: claimErr } = await db
    .rpc('claim_receipt_scan', {
      p_user: userId,
      p_room_id: roomId,
      p_limit: DAILY_LIMIT,
    })
    .single();
  if (claimErr) {
    if (claimErr.message === 'scan_limit_reached') {
      throw new ApiError(
        429,
        'scan_limit_reached',
        "You have used today's 30 receipt scans. Try again tomorrow."
      );
    }
    console.error('[scan] claim', claimErr);
    throw new ApiError(500, 'db_error', 'Could not check scan limit. Please try again.');
  }
  const claim = claimData as { scan_id: number; scans_left: number } | null;

  const { data: blob, error: dlErr } = await db.storage.from('receipts').download(path);
  if (dlErr || !blob) {
    throw new ApiError(404, 'receipt_not_found', 'Could not find the photo. Please upload it again.');
  }
  if (blob.size > MAX_BYTES) throw new ApiError(413, 'receipt_too_large', 'Photo is bigger than 5 MB.');
  const base64 = Buffer.from(await blob.arrayBuffer()).toString('base64');
  const mime = MIME[file.split('.')[1]];

  const parsed = await askGemini(base64, mime);
  const result = validate(parsed);

  if (claim?.scan_id) await db.from('receipt_scans').update({ ok: true }).eq('id', claim.scan_id);
  return json(200, { ...result, scans_left_today: claim?.scans_left ?? 0 });
});

async function askGemini(base64: string, mime: string): Promise<any> {
  const model = mustEnv('GEMINI_MODEL');
  let res: globalThis.Response;
  try {
    res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': mustEnv('GEMINI_API_KEY') },
        body: JSON.stringify({
          contents: [
            {
              role: 'user',
              parts: [{ text: PROMPT }, { inline_data: { mime_type: mime, data: base64 } }],
            },
          ],
          generationConfig: {
            temperature: 0,
            responseMimeType: 'application/json',
            responseSchema: RESPONSE_SCHEMA,
          },
        }),
        signal: AbortSignal.timeout(18_000),
      }
    );
  } catch (e: any) {
    if (e?.name === 'TimeoutError' || e?.name === 'AbortError') {
      throw new ApiError(
        504,
        'scan_timeout',
        'Reading the bill took too long. Try again or type it in.'
      );
    }
    throw new ApiError(502, 'scan_failed', 'Could not read the bill right now.');
  }
  if (!res.ok) {
    console.error('[scan] gemini', res.status, await res.text().catch(() => ''));
    throw new ApiError(502, 'scan_failed', 'Could not read the bill right now.');
  }
  const out: any = await res.json();
  const text = out?.candidates?.[0]?.content?.parts?.[0]?.text;
  try {
    return JSON.parse(String(text));
  } catch {
    throw new ApiError(
      422,
      'receipt_unreadable',
      'Could not read this bill. Try a clearer photo or type it in.'
    );
  }
}

function validate(g: any) {
  const unreadable = () =>
    new ApiError(
      422,
      'receipt_unreadable',
      'Could not read this bill. Try a clearer photo or type it in.'
    );
  if (!g || !Array.isArray(g.items)) throw unreadable();
  const warnings: string[] = [];
  let lines: any[] = g.items;
  if (lines.length > 60) {
    lines = lines.slice(0, 60);
    warnings.push('items_trimmed');
  }

  const items: { name: string; qty: number; amount_paise: number }[] = [];
  let skipped = false;
  for (const it of lines) {
    const name = String(it?.name ?? '').replace(/ +/g, ' ').trim().slice(0, 80);
    const amount = toPaise(it?.amount);
    if (!name || !amount) {
      skipped = true;
      continue;
    }
    const q = Number(it?.qty);
    items.push({
      name,
      qty: Number.isFinite(q) && q > 0 ? Math.round(q * 100) / 100 : 1,
      amount_paise: amount,
    });
  }
  if (skipped) warnings.push('skipped_lines');
  if (items.length === 0) throw unreadable();

  const itemsTotal = items.reduce((a, i) => a + i.amount_paise, 0);
  const tax = toPaise(g.tax) ?? 0;
  const service = toPaise(g.service) ?? 0;
  const discount = toPaise(g.discount) ?? 0;
  const computed = itemsTotal + tax + service - discount;
  let total = g.total == null ? null : toPaise(g.total);
  if (!total) {
    total = computed;
    warnings.push('total_missing');
  } else if (Math.abs(total - computed) >= 100) {
    warnings.push('totals_differ');
  }
  if (total < 1 || total > MAX_BILL_PAISE) throw unreadable();

  return {
    merchant:
      typeof g.merchant === 'string' && g.merchant.trim()
        ? g.merchant.trim().slice(0, 80)
        : null,
    items,
    items_total_paise: itemsTotal,
    tax_paise: tax,
    service_paise: service,
    discount_paise: discount,
    extra_paise: total - itemsTotal,
    total_paise: total,
    warnings,
  };
}
