import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase-server';
import { getBusinessMembership } from '@/lib/api-auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function conversationId(businessId: string, key: string) {
  const k = key === 'team' || !key ? 'team' : `dm:${key}`;
  return `busmo-team:${businessId}:${k}`;
}

async function ensureTeamConversation(
  supabase: ReturnType<typeof getSupabaseAdmin>,
  opts: {
    conversationId: string;
    businessId: string;
    userId: string;
    conversationKey: string;
  }
) {
  const { conversationId, businessId, userId, conversationKey } = opts;
  const title =
    conversationKey === 'team'
      ? 'Team group'
      : `Staff chat (${String(conversationKey).slice(0, 12)})`;

  const { data: existing } = await supabase
    .from('mo_conversations')
    .select('id')
    .eq('id', conversationId)
    .maybeSingle();
  if (existing?.id) return;

  const row: Record<string, unknown> = {
    id: conversationId,
    business_id: businessId,
    user_id: userId,
    title,
  };

  const { error } = await supabase.from('mo_conversations').insert(row);
  if (error) {
    if (String(error.code) === '23505' || /duplicate|unique/i.test(error.message || '')) {
      return;
    }
    console.warn('[team-chat] mo_conversations insert failed, retry minimal', error.message);
    const { error: e2 } = await supabase.from('mo_conversations').insert({
      id: conversationId,
      business_id: businessId,
      user_id: null,
      title,
    });
    if (e2 && String(e2.code) !== '23505' && !/duplicate|unique/i.test(e2.message || '')) {
      throw e2;
    }
  }
}

/**
 * Authorize owner or staff for a business from DB rows only
 * (businesses.owner_id, users.business_id, active staff row).
 * Auth user_metadata is self-editable and must never grant access
 * or an owner role (audit critical #3); removed staff are denied
 * even if users.business_id is stale (critical #5).
 */
async function assertMember(
  user: { id: string; email?: string | null },
  businessId: string
): Promise<{ allowed: boolean; role: 'owner' | 'staff'; name: string }> {
  const membership = await getBusinessMembership(user.id, businessId);
  const staffName = membership.staffRows.find((r) => r.name)?.name;
  const name = String(
    staffName ||
      membership.profile?.full_name ||
      user.email?.split('@')[0] ||
      'User'
  );
  return {
    allowed: membership.allowed,
    role: membership.role === 'owner' ? 'owner' : 'staff',
    name,
  };
}

/** Resolve the caller's business from DB rows only (never metadata). */
async function resolveBusinessId(
  supabase: ReturnType<typeof getSupabaseAdmin>,
  userId: string
): Promise<string> {
  const { data: profile } = await supabase
    .from('users')
    .select('business_id')
    .eq('id', userId)
    .maybeSingle();
  const fromProfile = String((profile as any)?.business_id || '').trim();
  if (fromProfile) return fromProfile;
  const { data: owned } = await supabase
    .from('businesses')
    .select('id')
    .eq('owner_id', userId)
    .limit(1)
    .maybeSingle();
  if (owned?.id) return String(owned.id);
  // Signup convention: business id === owner auth uid. assertMember
  // still verifies this against the DB before granting access.
  return userId;
}

// mo_messages has no metadata column in the base schema, so sender info is
// also carried in a small header at the start of `content`.
const HEADER_RE = /^\[\[bt:([^\]]*)\]\]/;

function encodeContent(
  text: string,
  sender: { id: string; name: string; type: 'owner' | 'staff' }
) {
  const head = encodeURIComponent(
    JSON.stringify({ i: sender.id, n: sender.name, t: sender.type })
  );
  return `[[bt:${head}]]${text}`;
}

function decodeContent(content: string): {
  text: string;
  sender?: { id?: string; name?: string; type?: string };
} {
  const m = HEADER_RE.exec(content || '');
  if (!m) return { text: content || '' };
  try {
    const j = JSON.parse(decodeURIComponent(m[1]));
    return {
      text: content.slice(m[0].length),
      sender: { id: j.i, name: j.n, type: j.t },
    };
  } catch {
    return { text: content.slice(m[0].length) };
  }
}

type NameBook = { byId: Map<string, string>; ownerIds: Set<string>; ownerName: string };

function mapRow(row: any, viewerId: string, book?: NameBook) {
  const meta =
    row.metadata && typeof row.metadata === 'object' ? row.metadata : {};
  const decoded = decodeContent(String(row.content || meta.text || ''));
  const senderId = String(
    decoded.sender?.id || meta.senderId || row.user_id || ''
  );
  const rawType =
    decoded.sender?.type ||
    meta.senderType ||
    (row.role === 'owner' || row.role === 'assistant' ? 'owner' : 'staff');
  const senderType: 'owner' | 'staff' =
    rawType === 'owner' || (book?.ownerIds.has(senderId) ?? false) ? 'owner' : 'staff';
  let senderName = String(decoded.sender?.name || meta.senderName || '').trim();
  if (!senderName || senderName === 'User' || senderName === 'Staff') {
    senderName =
      (book && book.byId.get(senderId)) ||
      (senderType === 'owner' ? book?.ownerName || 'Owner' : 'Staff');
  }
  return {
    id: String(row.id),
    senderId,
    senderName,
    senderType,
    text: decoded.text,
    timestamp: row.created_at ? new Date(row.created_at).getTime() : Date.now(),
    mine: !!viewerId && senderId === viewerId,
  };
}

/** Names for old rows + the set of ids that identify one staff member. */
async function loadNameBook(
  supabase: ReturnType<typeof getSupabaseAdmin>,
  businessId: string
): Promise<{ book: NameBook; staffRows: any[] }> {
  const book: NameBook = { byId: new Map(), ownerIds: new Set(), ownerName: 'Owner' };
  let staffRows: any[] = [];
  try {
    const { data } = await supabase.from('staff').select('*').eq('business_id', businessId).limit(500);
    staffRows = data || [];
    for (const r of staffRows) {
      const name = String(r.name || r.full_name || '').trim();
      if (!name) continue;
      for (const k of [r.id, r.user_id, r.userId, r.staff_id, r.staffId]) {
        if (k) book.byId.set(String(k), name);
      }
    }
  } catch (e) {
    console.warn('[team-chat] staff names', e);
  }
  try {
    const { data: biz } = await supabase.from('businesses').select('*').eq('id', businessId).maybeSingle();
    if (biz) {
      for (const k of [biz.owner_id, biz.ownerId, biz.user_id, biz.userId]) {
        if (k) book.ownerIds.add(String(k));
      }
      const on = String(biz.owner_name || biz.ownerName || '').trim();
      if (on) book.ownerName = on;
    }
  } catch (e) {
    console.warn('[team-chat] owner lookup', e);
  }
  return { book, staffRows };
}

function staffAliasesFor(
  user: { id: string; email?: string | null },
  staffRows: any[]
): Set<string> {
  // Aliases come from DB staff rows only. A client-supplied staffId or
  // self-editable metadata staffId would let staff read another
  // member's direct thread.
  const ids = new Set<string>([user.id]);
  const email = String(user.email || '').toLowerCase();
  for (const r of staffRows) {
    const rowIds = [r.id, r.user_id, r.userId, r.staff_id, r.staffId].filter(Boolean).map(String);
    const hit =
      rowIds.some((k) => ids.has(k)) ||
      (email && String(r.email || '').toLowerCase() === email);
    if (hit) rowIds.forEach((k) => ids.add(k));
  }
  return ids;
}

export async function GET(req: NextRequest) {
  try {
    const authHeader = req.headers.get('authorization') || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : '';
    if (!token) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const supabase = getSupabaseAdmin();
    const { data: userData, error: userErr } = await supabase.auth.getUser(token);
    if (userErr || !userData?.user) {
      return NextResponse.json({ error: 'Invalid session' }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    let businessId = String(searchParams.get('businessId') || '').trim();
    const conversationKey = String(searchParams.get('conversationKey') || '').trim();
    const mode = String(searchParams.get('mode') || 'thread').trim();

    if (!businessId) {
      businessId = await resolveBusinessId(supabase, userData.user.id);
    }

    if (!businessId) {
      return NextResponse.json({ error: 'businessId required' }, { status: 400 });
    }

    const membership = await assertMember(userData.user, businessId);
    if (!membership.allowed) {
      return NextResponse.json(
        { error: 'Forbidden', detail: 'Not a member of this business' },
        { status: 403 }
      );
    }

    const viewerId = userData.user.id;
    const { book, staffRows } = await loadNameBook(supabase, businessId);
    if (membership.role === 'owner') book.ownerIds.add(viewerId);

    if (mode === 'all') {
      const prefix = `busmo-team:${businessId}:`;
      const { data, error } = await supabase
        .from('mo_messages')
        .select('*')
        .eq('business_id', businessId)
        .like('conversation_id', `${prefix}%`)
        .order('created_at', { ascending: false })
        .limit(1000);

      if (error) {
        console.error('[team-chat GET all]', error);
        return NextResponse.json({ error: error.message }, { status: 500 });
      }

      const rows = (data || []).slice().reverse();
      const threads: Record<string, any[]> = { team: [] };
      const participants: Record<string, string[]> = {};
      for (const row of rows) {
        const cid = String(row.conversation_id || '');
        let key = 'team';
        if (cid.includes(':dm:')) key = cid.split(':dm:').pop() || 'team';
        if (!threads[key]) threads[key] = [];
        const msg = mapRow(row, viewerId, book);
        threads[key].push(msg);
        if (key !== 'team' && msg.senderType === 'staff') {
          const list = (participants[key] ||= []);
          if (!list.includes(msg.senderId)) list.push(msg.senderId);
        }
      }

      // Staff only see the group + their own direct thread with the owner.
      if (membership.role !== 'owner') {
        const aliases = staffAliasesFor(userData.user, staffRows);
        for (const key of Object.keys(threads)) {
          if (key === 'team') continue;
          const own =
            aliases.has(key) || (participants[key] || []).some((p) => aliases.has(p));
          if (!own) {
            delete threads[key];
            delete participants[key];
          }
        }
      }

      return NextResponse.json({ threads, participants, businessId, role: membership.role });
    }

    const key = conversationKey || 'team';
    const cid = conversationId(businessId, key);
    const { data, error } = await supabase
      .from('mo_messages')
      .select('*')
      .eq('business_id', businessId)
      .eq('conversation_id', cid)
      .order('created_at', { ascending: true })
      .limit(400);

    if (error) {
      console.error('[team-chat GET]', error);
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({
      conversationKey: key,
      messages: (data || []).map((r: any) => mapRow(r, viewerId, book)),
      businessId,
    });
  } catch (e: any) {
    console.error('[team-chat GET]', e);
    return NextResponse.json({ error: e?.message || 'Failed' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const authHeader = req.headers.get('authorization') || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : '';
    if (!token) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const supabase = getSupabaseAdmin();
    const { data: userData, error: userErr } = await supabase.auth.getUser(token);
    if (userErr || !userData?.user) {
      return NextResponse.json({ error: 'Invalid session' }, { status: 401 });
    }

    const body = await req.json().catch(() => ({}));
    let businessId = String(body.businessId || '').trim();
    const conversationKey = String(body.conversationKey || 'team').trim() || 'team';
    const text = String(body.text || '').trim();
    const clientSenderName = String(body.senderName || '').trim();

    if (!businessId) {
      businessId = await resolveBusinessId(supabase, userData.user.id);
    }

    if (!businessId) {
      return NextResponse.json({ error: 'businessId required' }, { status: 400 });
    }
    if (!text) {
      return NextResponse.json({ error: 'text required' }, { status: 400 });
    }

    const membership = await assertMember(userData.user, businessId);
    if (!membership.allowed) {
      console.warn('[team-chat POST] forbidden', {
        userId: userData.user.id,
        businessId,
      });
      return NextResponse.json(
        {
          error: 'Forbidden',
          detail: 'You are not allowed to chat for this business. Re-login or check business link.',
        },
        { status: 403 }
      );
    }

    const senderType = membership.role;
    // Staff names come from the server, never the client (old clients sent "Staff").
    const genericName = !clientSenderName || /^(staff|user|you|owner)$/i.test(clientSenderName);
    const senderName =
      senderType === 'owner'
        ? (genericName ? membership.name : clientSenderName) || 'Owner'
        : membership.name && !/^(user|staff)$/i.test(membership.name)
          ? membership.name
          : genericName
            ? 'Staff'
            : clientSenderName;
    const cid = conversationId(businessId, conversationKey);
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const content = encodeContent(text, { id: userData.user.id, name: senderName, type: senderType });

    await ensureTeamConversation(supabase, {
      conversationId: cid,
      businessId,
      userId: userData.user.id,
      conversationKey,
    });

    const base = {
      id,
      conversation_id: cid,
      business_id: businessId,
      role: senderType === 'owner' ? 'assistant' : 'user',
      content,
      created_at: now,
    };
    const attempts: Record<string, unknown>[] = [
      {
        ...base,
        user_id: userData.user.id,
        metadata: { channel: 'team-chat', senderType, senderName, senderId: userData.user.id, conversationKey },
      },
      { ...base, user_id: userData.user.id },
      // Staff logins may not have a public.users row (FK on user_id).
      { ...base, user_id: null },
    ];
    let lastErr: any = null;
    let saved = false;
    for (const row of attempts) {
      const { error } = await supabase.from('mo_messages').insert(row);
      if (!error) {
        saved = true;
        break;
      }
      lastErr = error;
      console.warn('[team-chat POST] insert attempt failed', error.message);
    }
    if (!saved) {
      console.error('[team-chat POST]', lastErr);
      return NextResponse.json(
        { error: 'Could not save message', detail: lastErr?.message || 'insert failed' },
        { status: 500 }
      );
    }

    return NextResponse.json({
      ok: true,
      message: {
        id,
        senderId: userData.user.id,
        senderName,
        senderType,
        text,
        timestamp: Date.parse(now),
        mine: true,
      },
      businessId,
    });
  } catch (e: any) {
    console.error('[team-chat POST]', e);
    return NextResponse.json({ error: e?.message || 'Failed' }, { status: 500 });
  }
}
