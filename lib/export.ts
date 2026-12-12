import type { SupabaseClient } from '@supabase/supabase-js';
import { File, Paths } from 'expo-file-system';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';
import { formatINR, settleUp } from '@/lib/money';

export type ExportRow = {
  kind: 'bill' | 'payment';
  happened_on: string;
  title: string;
  category: string | null;
  amount_paise: number;
  paid_by_name: string;
  to_name: string | null;
  my_share_paise: number | null;
  status: string | null;
  created_at: string;
};

function paiseToDecimal(paise: number): string {
  const sign = paise < 0 ? '-' : '';
  const abs = Math.abs(Math.trunc(paise));
  return `${sign}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, '0')}`;
}

function csvCell(value: string | number | null | undefined): string {
  let s = value === null || value === undefined ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(s)) {
    s = `'${s}`;
  }
  if (/[",\r\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function escHtml(value: string | null | undefined): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function safeSlug(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
  return slug || 'room';
}

function todayDateStr(): string {
  const ist = new Date(Date.now() + 330 * 60 * 1000);
  const y = ist.getUTCFullYear();
  const m = String(ist.getUTCMonth() + 1).padStart(2, '0');
  const d = String(ist.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

async function fetchExportRows(
  supabase: SupabaseClient,
  roomId: string
): Promise<ExportRow[]> {
  const { data, error } = await supabase.rpc('get_room_export', { p_room_id: roomId });
  if (error) throw error;
  return ((data ?? []) as ExportRow[]).map((r) => ({
    ...r,
    amount_paise: Number(r.amount_paise),
    my_share_paise: r.my_share_paise === null ? null : Number(r.my_share_paise),
  }));
}

export async function exportRoomCsv(
  supabase: SupabaseClient,
  roomId: string,
  roomName: string
): Promise<void> {
  const rows = await fetchExportRows(supabase, roomId);
  const header = [
    'Date',
    'Type',
    'Title',
    'Category',
    'Amount (INR)',
    'Paid by',
    'To',
    'My share (INR)',
    'Status',
  ];
  const lines = [
    header.map(csvCell).join(','),
    ...rows.map((r) =>
      [
        r.happened_on,
        r.kind,
        r.title,
        r.category ?? '',
        paiseToDecimal(r.amount_paise),
        r.paid_by_name,
        r.to_name ?? '',
        r.my_share_paise === null ? '' : paiseToDecimal(r.my_share_paise),
        r.status ?? '',
      ]
        .map(csvCell)
        .join(',')
    ),
  ];
  const csv = '\uFEFF' + lines.join('\r\n');
  const filename = `hisaab-${safeSlug(roomName)}-${todayDateStr()}.csv`;

  if (Platform.OS === 'web') {
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    return;
  }

  const file = new File(Paths.cache, filename);
  file.create({ overwrite: true });
  file.write(csv);
  await Sharing.shareAsync(file.uri, {
    mimeType: 'text/csv',
    UTI: 'public.comma-separated-values-text',
  });
}

export async function exportRoomPdf(
  supabase: SupabaseClient,
  roomId: string,
  roomName: string
): Promise<void> {
  const [rows, balRes, peopleRes] = await Promise.all([
    fetchExportRows(supabase, roomId),
    supabase.from('room_balances').select('user_id, net_paise').eq('room_id', roomId),
    supabase.rpc('room_people', { p_room_id: roomId }),
  ]);

  const nameById = new Map<string, string>();
  for (const p of (peopleRes.data ?? []) as { user_id: string; display_name: string }[]) {
    nameById.set(p.user_id, p.display_name);
  }

  const nets: Record<string, number> = {};
  for (const b of (balRes.data ?? []) as { user_id: string; net_paise: number }[]) {
    nets[b.user_id] = Number(b.net_paise);
  }

  let transfers: ReturnType<typeof settleUp> = [];
  try {
    transfers = settleUp(nets);
  } catch {
    transfers = [];
  }

  const bills = rows.filter((r) => r.kind === 'bill');
  const payments = rows.filter((r) => r.kind === 'payment' && r.status === 'confirmed');
  const totalBillsPaise = bills.reduce((s, r) => s + r.amount_paise, 0);
  const myTotalSharePaise = bills.reduce((s, r) => s + (r.my_share_paise ?? 0), 0);
  const totalPaymentsPaise = payments.reduce((s, r) => s + r.amount_paise, 0);

  const firstDate = rows[0]?.happened_on ?? todayDateStr();
  const lastDate = rows[rows.length - 1]?.happened_on ?? todayDateStr();

  const tableRowsHtml = rows
    .map(
      (r) => `
      <tr>
        <td>${escHtml(r.happened_on)}</td>
        <td>${escHtml(r.kind === 'bill' ? 'Bill' : 'Payment')}</td>
        <td>${escHtml(r.title)}</td>
        <td>${escHtml(r.paid_by_name)}${r.to_name ? ` → ${escHtml(r.to_name)}` : ''}</td>
        <td style="text-align:right">${escHtml(formatINR(r.amount_paise))}</td>
        <td style="text-align:right">${r.my_share_paise !== null ? escHtml(formatINR(r.my_share_paise)) : '—'}</td>
      </tr>`
    )
    .join('');

  const settleHtml =
    transfers.length === 0
      ? '<p>Everyone is settled up.</p>'
      : `<ul>${transfers
          .map(
            (t) =>
              `<li>${escHtml(nameById.get(t.from) ?? 'Member')} pays ${escHtml(
                nameById.get(t.to) ?? 'Member'
              )}: <strong>${escHtml(formatINR(t.amountPaise))}</strong></li>`
          )
          .join('')}</ul>`;

  const html = `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<style>
  body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; color: #1A1A1A; padding: 24px; font-size: 13px; }
  h1 { font-size: 20px; margin: 0 0 4px; }
  .sub { color: #5F5F5A; margin: 0 0 16px; }
  table { width: 100%; border-collapse: collapse; margin: 16px 0; }
  th, td { border-bottom: 1px solid #E3E3DE; padding: 8px 6px; text-align: left; }
  th { background: #F7F7F5; font-weight: 600; }
  .totals { margin-top: 12px; padding: 12px; background: #F7F7F5; border-radius: 8px; }
  h2 { font-size: 15px; margin: 20px 0 8px; }
</style>
</head>
<body>
  <h1>${escHtml(roomName)}</h1>
  <p class="sub">${escHtml(firstDate)} to ${escHtml(lastDate)}</p>
  <table>
    <thead>
      <tr>
        <th>Date</th>
        <th>Type</th>
        <th>Title</th>
        <th>Paid by</th>
        <th style="text-align:right">Amount</th>
        <th style="text-align:right">My share</th>
      </tr>
    </thead>
    <tbody>
      ${tableRowsHtml || '<tr><td colspan="6">No bills or payments yet.</td></tr>'}
    </tbody>
  </table>
  <div class="totals">
    <div>Total bills: <strong>${escHtml(formatINR(totalBillsPaise))}</strong> (${bills.length})</div>
    <div>Your total share: <strong>${escHtml(formatINR(myTotalSharePaise))}</strong></div>
    <div>Confirmed payments: <strong>${escHtml(formatINR(totalPaymentsPaise))}</strong></div>
  </div>
  <h2>Settle-up plan</h2>
  ${settleHtml}
</body>
</html>`;

  if (Platform.OS === 'web') {
    await new Promise<void>((resolve) => {
      const iframe = document.createElement('iframe');
      iframe.style.position = 'fixed';
      iframe.style.right = '0';
      iframe.style.bottom = '0';
      iframe.style.width = '0';
      iframe.style.height = '0';
      iframe.style.border = '0';
      iframe.onload = () => {
        try {
          iframe.contentWindow?.focus();
          iframe.contentWindow?.print();
        } finally {
          setTimeout(() => {
            iframe.remove();
            resolve();
          }, 500);
        }
      };
      iframe.srcdoc = html;
      document.body.appendChild(iframe);
    });
    return;
  }

  const { uri } = await Print.printToFileAsync({ html });
  await Sharing.shareAsync(uri, {
    mimeType: 'application/pdf',
    UTI: 'com.adobe.pdf',
  });
}
