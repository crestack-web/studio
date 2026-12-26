'use client';

import React, { useState, useEffect, useRef, useCallback, useMemo, useLayoutEffect } from 'react';
import styles from './ChatPanel.module.css';
import { useTranslation } from './LangContext';

interface StaffMember {
  id: string;
  name: string;
  role: string;
  avatarColor: string;
  initials: string;
  online: boolean;
  /** Every id that may identify this person in chat threads. */
  aliases?: string[];
}

interface ChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  senderType: 'owner' | 'staff';
  text: string;
  timestamp: number;
  mine?: boolean;
  imageUrl?: string;
  audioUrl?: string;
}

type Thread = { id: string; messages: ChatMessage[]; participants?: string[] };

interface ChatPanelProps {
  staffMembers: StaffMember[];
  conversations: { [key: string]: Thread };
  setConversations: React.Dispatch<React.SetStateAction<{ [key: string]: any }>>;
  initialSelectedChat?: string;
  businessId?: string | null;
  ownerId?: string | null;
  ownerName?: string;
  loaded?: boolean;
  loadError?: string | null;
}

type Pending = { thread: string; msg: ChatMessage; status: 'sending' | 'failed' };

const TEAM = 'team';
const GROUP_GAP_MS = 5 * 60 * 1000;
const NAME_COLORS = ['#7C3AED', '#0D9488', '#2563EB', '#D97706', '#DB2777', '#16A34A', '#DC2626', '#0891B2'];

function colorFor(seed: string) {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return NAME_COLORS[h % NAME_COLORS.length];
}

function initialsOf(name: string) {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '?';
  return ((parts[0][0] || '') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
}

function formatTime(ts: number) {
  try {
    return new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

function dayKey(ts: number) {
  const d = new Date(ts);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

function readKey(businessId: string | null | undefined, thread: string) {
  return `busmo-chat-read:${businessId || 'x'}:${thread}`;
}

function getLastRead(businessId: string | null | undefined, thread: string) {
  try {
    return Number(localStorage.getItem(readKey(businessId, thread)) || 0);
  } catch {
    return 0;
  }
}

export function ChatPanel({
  staffMembers,
  conversations,
  setConversations,
  initialSelectedChat,
  businessId,
  ownerId,
  ownerName = 'Owner',
  loaded = true,
  loadError,
}: ChatPanelProps) {
  const { tx } = useTranslation();
  const [selectedChat, setSelectedChat] = useState(initialSelectedChat || TEAM);
  const [mobileChatOpen, setMobileChatOpen] = useState(!!initialSelectedChat && initialSelectedChat !== TEAM);
  const [messageInput, setMessageInput] = useState('');
  const [listQuery, setListQuery] = useState('');
  const [pending, setPending] = useState<Pending[]>([]);
  const [readTick, setReadTick] = useState(0);
  const [showJump, setShowJump] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const stickRef = useRef(true);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (initialSelectedChat) {
      setSelectedChat(initialSelectedChat);
      if (initialSelectedChat !== TEAM) setMobileChatOpen(true);
    }
  }, [initialSelectedChat]);

  /** All messages for one staff member, merged across every id they may be keyed by. */
  const messagesForMember = useCallback(
    (m: StaffMember): ChatMessage[] => {
      const aliases = new Set([m.id, ...(m.aliases || [])].filter(Boolean));
      const seen = new Set<string>();
      const out: ChatMessage[] = [];
      for (const [key, thread] of Object.entries(conversations)) {
        if (key === TEAM || !thread) continue;
        const match =
          aliases.has(key) || (thread.participants || []).some((p) => aliases.has(p));
        if (!match) continue;
        for (const msg of thread.messages || []) {
          if (seen.has(msg.id)) continue;
          seen.add(msg.id);
          out.push(msg);
        }
      }
      return out.sort((a, b) => a.timestamp - b.timestamp);
    },
    [conversations]
  );

  const threadMessages = useCallback(
    (id: string): ChatMessage[] => {
      if (id === TEAM) return conversations[TEAM]?.messages || [];
      const m = staffMembers.find((s) => s.id === id);
      if (m) return messagesForMember(m);
      return conversations[id]?.messages || [];
    },
    [conversations, staffMembers, messagesForMember]
  );

  const confirmedIds = useMemo(() => {
    const ids = new Set<string>();
    for (const th of Object.values(conversations)) for (const m of th?.messages || []) ids.add(m.id);
    return ids;
  }, [conversations]);

  // Drop pending messages once the server copy has arrived.
  useEffect(() => {
    setPending((prev) => {
      const next = prev.filter((p) => !confirmedIds.has(p.msg.id));
      return next.length === prev.length ? prev : next;
    });
  }, [confirmedIds]);

  const currentMessages = useMemo(() => {
    const base = threadMessages(selectedChat);
    const mine = pending.filter((p) => p.thread === selectedChat && !confirmedIds.has(p.msg.id));
    return [...base, ...mine.map((p) => ({ ...p.msg, _status: p.status }) as ChatMessage & { _status?: string })];
  }, [threadMessages, selectedChat, pending, confirmedIds]);

  const isMine = (msg: ChatMessage) =>
    typeof msg.mine === 'boolean' ? msg.mine : msg.senderType === 'owner' && (!ownerId || msg.senderId === ownerId || msg.senderId === 'owner');

  // Mark the open thread as read.
  useEffect(() => {
    const last = currentMessages[currentMessages.length - 1];
    if (!last) return;
    try {
      if (getLastRead(businessId, selectedChat) < last.timestamp) {
        localStorage.setItem(readKey(businessId, selectedChat), String(last.timestamp));
        setReadTick((n) => n + 1);
      }
    } catch { /* ignore */ }
  }, [currentMessages, selectedChat, businessId]);

  const unreadFor = useCallback(
    (id: string, msgs: ChatMessage[]) => {
      if (id === selectedChat && mobileChatOpen) return 0;
      const lr = getLastRead(businessId, id);
      return msgs.filter((m) => !isMine(m) && m.timestamp > lr).length;
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [businessId, selectedChat, mobileChatOpen, readTick, ownerId]
  );

  // Keep the newest message in view unless the owner scrolled up to read.
  const scrollToBottom = (smooth = false) => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: smooth ? 'smooth' : 'auto' });
  };
  const onScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    const near = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
    stickRef.current = near;
    setShowJump(!near);
  };
  useLayoutEffect(() => {
    stickRef.current = true;
    setShowJump(false);
    scrollToBottom();
  }, [selectedChat, mobileChatOpen]);
  useLayoutEffect(() => {
    if (stickRef.current) scrollToBottom();
  }, [currentMessages.length]);

  // Auto-grow composer.
  useLayoutEffect(() => {
    const ta = textareaRef.current;
    if (!ta) return;
    ta.style.height = 'auto';
    ta.style.height = `${Math.min(ta.scrollHeight, 140)}px`;
  }, [messageInput]);

  const openChat = (id: string) => {
    setSelectedChat(id);
    setMobileChatOpen(true);
  };

  const onlineCount = staffMembers.filter((s) => s.online).length;

  const selectedMeta = useMemo(() => {
    if (selectedChat === TEAM) {
      return {
        name: tx('Team group'),
        sub:
          onlineCount > 0
            ? tx('You + {n} staff · {o} online', { n: staffMembers.length, o: onlineCount })
            : tx('You + {n} staff', { n: staffMembers.length }),
        online: false,
      };
    }
    const m = staffMembers.find((s) => s.id === selectedChat);
    return {
      name: m?.name || tx('Staff'),
      sub: m?.online ? `${m.role || tx('Staff')} · ${tx('Online')}` : m?.role || tx('Staff'),
      online: !!m?.online,
      member: m,
    };
  }, [selectedChat, staffMembers, onlineCount, tx]);

  const q = listQuery.trim().toLowerCase();
  const teamMsgs = conversations[TEAM]?.messages || [];
  const teamLast = teamMsgs[teamMsgs.length - 1];
  const dms = useMemo(() => {
    return staffMembers
      .filter((m) => !q || m.name.toLowerCase().includes(q) || (m.role || '').toLowerCase().includes(q))
      .map((m) => {
        const msgs = messagesForMember(m);
        return { m, msgs, last: msgs[msgs.length - 1] };
      })
      .sort((a, b) => (b.last?.timestamp || 0) - (a.last?.timestamp || 0));
  }, [staffMembers, q, messagesForMember]);

  const deliver = useCallback(
    async (thread: string, msg: ChatMessage) => {
      setPending((prev) => {
        const rest = prev.filter((p) => p.msg.id !== msg.id);
        return [...rest, { thread, msg, status: 'sending' }];
      });
      try {
        const { appendConversationMessage } = await import('@/lib/teamChat');
        const saved = await appendConversationMessage(String(businessId), {
          conversationKey: thread === TEAM ? TEAM : thread,
          message: { ...msg, senderType: 'owner' },
          staffIdForDm: thread === TEAM ? undefined : thread,
        });
        // Show the saved copy right away; the next poll confirms it.
        setConversations((prev) => {
          const key = thread;
          const existing = prev[key] || { id: key, messages: [] };
          if ((existing.messages || []).some((m: ChatMessage) => m.id === saved.id)) return prev;
          return { ...prev, [key]: { ...existing, messages: [...existing.messages, { ...saved, mine: true }] } };
        });
        setPending((prev) => prev.filter((p) => p.msg.id !== msg.id));
      } catch (e) {
        console.error('[ChatPanel] send failed', e);
        setPending((prev) => prev.map((p) => (p.msg.id === msg.id ? { ...p, status: 'failed' } : p)));
      }
    },
    [businessId, setConversations]
  );

  const sendMessage = () => {
    const text = messageInput.trim();
    if (!text || !businessId) return;
    const msg: ChatMessage = {
      id: `tmp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      senderId: ownerId || 'owner',
      senderName: ownerName || 'Owner',
      senderType: 'owner',
      text,
      timestamp: Date.now(),
      mine: true,
    };
    setMessageInput('');
    stickRef.current = true;
    void deliver(selectedChat, msg);
    requestAnimationFrame(() => textareaRef.current?.focus());
  };

  const retry = (id: string) => {
    const p = pending.find((x) => x.msg.id === id);
    if (p) void deliver(p.thread, p.msg);
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !(e.nativeEvent as any).isComposing) {
      e.preventDefault();
      sendMessage();
    }
  };

  const dayLabel = (ts: number) => {
    const today = new Date();
    const yday = new Date();
    yday.setDate(today.getDate() - 1);
    if (dayKey(ts) === dayKey(today.getTime())) return tx('Today');
    if (dayKey(ts) === dayKey(yday.getTime())) return tx('Yesterday');
    return new Date(ts).toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
  };

  const isTeam = selectedChat === TEAM;

  const renderMessages = () => {
    if (!loaded) {
      return (
        <div className={styles.skeletonWrap} aria-busy="true">
          {[62, 40, 74, 52].map((w, i) => (
            <div key={i} className={`${styles.skel} ${i % 2 ? styles.skelMine : ''}`} style={{ width: `${w}%` }} />
          ))}
        </div>
      );
    }
    if (!currentMessages.length) {
      return (
        <div className={styles.emptyThread}>
          <div className={styles.emptyIcon} aria-hidden>
            <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
              {isTeam ? (
                <>
                  <path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2" />
                  <circle cx="9" cy="7" r="4" />
                  <path d="M23 21v-2a4 4 0 00-3-3.87M16 3.13a4 4 0 010 7.75" />
                </>
              ) : (
                <path d="M21 15a2 2 0 01-2 2H7l-4 4V5a2 2 0 012-2h14a2 2 0 012 2z" />
              )}
            </svg>
          </div>
          <p className={styles.emptyTitle}>
            {isTeam ? tx('Start the team conversation') : tx('Message {name}', { name: selectedMeta.name })}
          </p>
          <p className={styles.emptyHint}>
            {isTeam
              ? tx('You and every staff member can talk about the business here.')
              : tx('Only you and this staff member can see these messages.')}
          </p>
        </div>
      );
    }

    const out: React.ReactNode[] = [];
    let lastDay = '';
    currentMessages.forEach((msg: any, i) => {
      const prev: any = currentMessages[i - 1];
      const next: any = currentMessages[i + 1];
      const day = dayKey(msg.timestamp);
      if (day !== lastDay) {
        out.push(
          <div key={`d-${day}`} className={styles.dayChip}>
            <span>{dayLabel(msg.timestamp)}</span>
          </div>
        );
        lastDay = day;
      }
      const mine = isMine(msg);
      const sameAsPrev =
        prev && prev.senderId === msg.senderId && dayKey(prev.timestamp) === day && msg.timestamp - prev.timestamp < GROUP_GAP_MS;
      const sameAsNext =
        next && next.senderId === msg.senderId && dayKey(next.timestamp) === day && next.timestamp - msg.timestamp < GROUP_GAP_MS;
      const nameColor = colorFor(msg.senderId || msg.senderName);
      const status: string | undefined = msg._status;
      out.push(
        <div
          key={msg.id}
          className={`${styles.row} ${mine ? styles.rowMine : styles.rowTheirs} ${sameAsPrev ? styles.rowCont : ''}`}
        >
          {!mine && (
            <div className={styles.avatarSlot}>
              {!sameAsNext && (
                <div className={styles.msgAvatar} style={{ background: nameColor }}>
                  {initialsOf(msg.senderName)}
                </div>
              )}
            </div>
          )}
          <div
            className={`${styles.bubble} ${mine ? styles.bubbleMine : styles.bubbleTheirs} ${
              sameAsNext ? styles.bubbleJoinNext : ''
            } ${status ? styles.bubblePending : ''}`}
          >
            {!mine && !sameAsPrev && isTeam && (
              <div className={styles.bubbleName} style={{ color: nameColor }}>
                {msg.senderName}
                {msg.senderType === 'owner' && <span className={styles.roleTag}>{tx('Owner')}</span>}
              </div>
            )}
            <div className={styles.bubbleText}>{msg.text}</div>
            <div className={styles.bubbleMeta}>
              {status === 'sending' ? tx('Sending…') : status === 'failed' ? '' : formatTime(msg.timestamp)}
            </div>
          </div>
          {status === 'failed' && (
            <button type="button" className={styles.retryBtn} onClick={() => retry(msg.id)}>
              {tx('Not sent · Retry')}
            </button>
          )}
        </div>
      );
    });
    return out;
  };

  const teamPreview = teamLast
    ? `${isMine(teamLast) ? tx('You') : teamLast.senderName.split(' ')[0]}: ${teamLast.text}`
    : tx('Owner and all staff in one group');
  const teamUnread = unreadFor(TEAM, teamMsgs);

  return (
    <div className={styles.shell}>
      <aside className={`${styles.sidebar} ${mobileChatOpen ? styles.sidebarHiddenMobile : ''}`}>
        <div className={styles.sideHeader}>
          <h3 className={styles.sideTitle}>{tx('Team chat')}</h3>
          <div className={styles.searchWrap}>
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
              <circle cx="11" cy="11" r="8" />
              <path d="M21 21l-4.3-4.3" />
            </svg>
            <input
              className={styles.searchInput}
              placeholder={tx('Search staff…')}
              value={listQuery}
              onChange={(e) => setListQuery(e.target.value)}
            />
          </div>
        </div>

        <div className={styles.threadList}>
          <button
            type="button"
            className={`${styles.threadItem} ${styles.groupItem} ${selectedChat === TEAM ? styles.threadActive : ''}`}
            onClick={() => openChat(TEAM)}
          >
            <div className={styles.groupAvatar} aria-hidden>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2" />
                <circle cx="9" cy="7" r="4" />
                <path d="M23 21v-2a4 4 0 00-3-3.87M16 3.13a4 4 0 010 7.75" />
              </svg>
            </div>
            <div className={styles.threadBody}>
              <div className={styles.threadTop}>
                <span className={styles.threadName}>{tx('Team group')}</span>
                {teamLast && <span className={styles.threadTime}>{formatListTime(teamLast.timestamp)}</span>}
              </div>
              <div className={styles.threadBottom}>
                <span className={styles.threadPreview}>{teamPreview}</span>
                {teamUnread > 0 && <span className={styles.unread}>{teamUnread > 99 ? '99+' : teamUnread}</span>}
              </div>
            </div>
          </button>

          <div className={styles.sectionLabel}>{tx('Direct messages')}</div>

          {dms.map(({ m, msgs, last }) => {
            const unread = unreadFor(m.id, msgs);
            return (
              <button
                key={m.id}
                type="button"
                className={`${styles.threadItem} ${selectedChat === m.id ? styles.threadActive : ''}`}
                onClick={() => openChat(m.id)}
              >
                <div className={styles.threadAvatar} style={{ background: colorFor(m.id || m.name) }}>
                  {m.initials || initialsOf(m.name)}
                  {m.online && <span className={styles.onlineDot} />}
                </div>
                <div className={styles.threadBody}>
                  <div className={styles.threadTop}>
                    <span className={styles.threadName}>{m.name}</span>
                    {last && <span className={styles.threadTime}>{formatListTime(last.timestamp)}</span>}
                  </div>
                  <div className={styles.threadBottom}>
                    <span className={styles.threadPreview}>
                      {last ? `${isMine(last) ? `${tx('You')}: ` : ''}${last.text}` : m.role || tx('Staff')}
                    </span>
                    {unread > 0 && <span className={styles.unread}>{unread}</span>}
                  </div>
                </div>
              </button>
            );
          })}
          {staffMembers.length === 0 && (
            <div className={styles.noStaff}>{tx('Add staff to chat with them. They join the team group automatically.')}</div>
          )}
          {staffMembers.length > 0 && dms.length === 0 && (
            <div className={styles.noStaff}>{tx('No staff match your search.')}</div>
          )}
        </div>
      </aside>

      <section className={`${styles.main} ${mobileChatOpen ? styles.mainOpenMobile : ''}`}>
        <header className={styles.chatHeader}>
          <button
            type="button"
            className={styles.backBtn}
            onClick={() => setMobileChatOpen(false)}
            aria-label={tx('Back')}
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <polyline points="15 18 9 12 15 6" />
            </svg>
          </button>
          {isTeam ? (
            <div className={styles.groupAvatar} aria-hidden>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2" />
                <circle cx="9" cy="7" r="4" />
                <path d="M23 21v-2a4 4 0 00-3-3.87M16 3.13a4 4 0 010 7.75" />
              </svg>
            </div>
          ) : (
            <div className={styles.headerAvatar} style={{ background: colorFor(selectedChat) }}>
              {initialsOf(selectedMeta.name)}
              {selectedMeta.online && <span className={styles.onlineDot} />}
            </div>
          )}
          <div className={styles.headerInfo}>
            <p className={styles.headerName}>{selectedMeta.name}</p>
            <p className={styles.headerSub}>{selectedMeta.sub}</p>
          </div>
          {isTeam && staffMembers.length > 0 && (
            <div className={styles.stack} aria-hidden>
              {staffMembers.slice(0, 4).map((m) => (
                <span key={m.id} style={{ background: colorFor(m.id || m.name) }}>
                  {m.initials || initialsOf(m.name)}
                </span>
              ))}
              {staffMembers.length > 4 && <span className={styles.stackMore}>+{staffMembers.length - 4}</span>}
            </div>
          )}
        </header>

        {loadError && (
          <div className={styles.loadError} role="status">
            {tx('Can’t reach chat right now. Retrying…')}
          </div>
        )}

        <div className={styles.messagesWrap}>
          <div className={styles.messages} ref={scrollRef} onScroll={onScroll}>
            {renderMessages()}
          </div>
          {showJump && (
            <button
              type="button"
              className={styles.jumpBtn}
              onClick={() => scrollToBottom(true)}
              aria-label={tx('Jump to latest')}
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                <polyline points="6 9 12 15 18 9" />
              </svg>
            </button>
          )}
        </div>

        <div className={styles.composer}>
          <textarea
            ref={textareaRef}
            className={styles.composerInput}
            placeholder={isTeam ? tx('Message the team…') : tx('Message {name}…', { name: selectedMeta.name.split(' ')[0] })}
            value={messageInput}
            onChange={(e) => setMessageInput(e.target.value)}
            onKeyDown={onKeyDown}
            rows={1}
            disabled={!businessId}
          />
          <button
            type="button"
            className={styles.sendBtn}
            onClick={sendMessage}
            disabled={!messageInput.trim() || !businessId}
            aria-label={tx('Send')}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 19V5M5 12l7-7 7 7" />
            </svg>
          </button>
        </div>
      </section>
    </div>
  );
}

function formatListTime(ts: number) {
  const d = new Date(ts);
  const now = new Date();
  if (dayKey(ts) === dayKey(now.getTime())) return formatTime(ts);
  return d.toLocaleDateString([], { month: 'short', day: 'numeric' });
}
