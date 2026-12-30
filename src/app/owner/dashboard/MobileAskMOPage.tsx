'use client';

import React, { useState, useRef, useEffect, useCallback } from 'react';
import { useApp } from './AppContext';
import { ReceiptGenerator, type ReceiptData } from './ReceiptGenerator';
import { loadBusinessReceiptSettings, buildSaleReceiptData } from './utils/saleReceipt';
import { useCurrency } from './CurrencyContext';
import { useTranslation } from './LangContext';
import { MoAvatar, MoLoadingRow } from '@/components/MoAvatar';
import { Lightbulb, BarChart, DollarSign, Package, Heart, Plus, Cpu, Settings, Trash2 } from 'lucide-react';
import styles from './MobileAskMOPage.module.css';
import { useAskMO } from './useAskMO';
import { getSupabase } from '@/lib/supabase';
import { CreditPurchaseModal } from '@/components/CreditPurchaseModal';
import { SaleConfirmationCard } from '@/components/SaleConfirmationCard';
import { useIsMobileStrict } from '@/hooks/use-mobile';
import LiveTalkMO, { LiveTalkGlyph, primeLiveTalkAudio } from './live-talk/LiveTalkMO';

interface MOMessage {
  id: string;
  role: 'bot' | 'user';
  content: string;
  timestamp: Date;
  imageUrl?: string;
  audioUrl?: string;
  attachments?: SentAttachment[];
  /** Text MO extracted from attached documents, replayed for follow-up questions. */
  attachmentContext?: string;
  quickActions?: Array<{ label: string; action: string }>;
  metrics?: Array<{ label: string; value: string; trend?: string }>;
  followUpSuggestions?: Array<string>;
  expandableSections?: Array<{ title: string; content: string; id: string }>;
  alerts?: Array<{ type: 'warning' | 'info' | 'success' | 'error'; message: string }>;
  saleCard?: {
    items: Array<{ name: string; quantity: number; price: number; costPrice?: number; imageUrl?: string }>;
    totalRevenue: number;
    totalProfit?: number;
    timestamp: Date;
    mode?: 'pending' | 'recorded';
  };
  productCard?: {
    type: 'product';
    name: string;
    price: number;
    cost: number;
    stock: number;
    sku?: string;
    imageUrl?: string;
    message: string;
  };
  expenseCard?: {
    type: 'expense';
    category: string;
    amount: number;
    date: string;
    message: string;
  };
}

type AttachmentKind = 'image' | 'pdf' | 'word' | 'sheet' | 'slides' | 'text';

interface SentAttachment {
  name: string;
  kind: AttachmentKind;
  mimeType: string;
  size: number;
  previewUrl?: string;
}

interface PendingAttachment extends SentAttachment {
  id: string;
  dataUrl: string;
}

const MAX_ATTACHMENTS = 4;
const MAX_DOC_BYTES = 2.5 * 1024 * 1024;
// Vercel rejects request bodies over 4.5 MB; leave room for chat history.
const MAX_TOTAL_CHARS = 3_500_000;
const ATTACH_ACCEPT_DOCS =
  '.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.csv,.txt,.md,.json,application/pdf,text/plain,text/csv,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.openxmlformats-officedocument.presentationml.presentation';

function attachmentKindOf(file: File): AttachmentKind | null {
  const name = file.name.toLowerCase();
  const ext = name.includes('.') ? name.split('.').pop() || '' : '';
  const type = (file.type || '').toLowerCase();
  if (type.startsWith('image/') || ['jpg', 'jpeg', 'png', 'webp', 'gif', 'heic', 'heif'].includes(ext)) return 'image';
  if (type === 'application/pdf' || ext === 'pdf') return 'pdf';
  if (ext === 'docx' || ext === 'doc' || type.includes('wordprocessingml') || type === 'application/msword') return 'word';
  if (ext === 'xlsx' || ext === 'xls' || type.includes('spreadsheetml') || type.includes('ms-excel')) return 'sheet';
  if (ext === 'pptx' || ext === 'ppt' || type.includes('presentationml')) return 'slides';
  if (['csv', 'txt', 'md', 'json', 'tsv'].includes(ext) || type.startsWith('text/') || type === 'application/json') {
    return ext === 'csv' || ext === 'tsv' || type === 'text/csv' ? 'sheet' : 'text';
  }
  return null;
}

function formatBytes(n: number): string {
  if (!n) return '';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

function readAsDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(reader.error || new Error('read failed'));
    reader.readAsDataURL(file);
  });
}

/** Downscale photos so several fit in one request and upload fast on mobile data. */
async function compressImage(file: File, maxSide = 1600, quality = 0.82): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('decode failed'));
      el.src = url;
    });
    const scale = Math.min(1, maxSide / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
    const w = Math.max(1, Math.round((img.naturalWidth || 1) * scale));
    const h = Math.max(1, Math.round((img.naturalHeight || 1) * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('no canvas');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    return canvas.toDataURL('image/jpeg', quality);
  } finally {
    URL.revokeObjectURL(url);
  }
}

function AttachmentIcon({ kind, size = 18 }: { kind: AttachmentKind; size?: number }) {
  const common = { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
  if (kind === 'image') {
    return (<svg {...common}><rect x="3" y="3" width="18" height="18" rx="3" /><circle cx="8.5" cy="8.5" r="1.5" /><path d="M21 15l-5-5L5 21" /></svg>);
  }
  if (kind === 'sheet') {
    return (<svg {...common}><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" /><path d="M14 3v5h5" /><path d="M8 12h8M8 16h8M12 12v6" /></svg>);
  }
  return (<svg {...common}><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" /><path d="M14 3v5h5" /><path d="M9 13h6M9 17h4" /></svg>);
}

const KIND_LABEL: Record<AttachmentKind, string> = {
  image: 'Photo',
  pdf: 'PDF',
  word: 'Word',
  sheet: 'Sheet',
  slides: 'Slides',
  text: 'Text',
};

interface Conversation {
  id: string;
  title: string;
  messages: MOMessage[];
  businessId?: string;
  branchId?: string;
  branchName?: string;
  createdAt: Date;
  updatedAt: Date;
}

export function MobileAskMOPage() {
  const { user, showToast, navigateTo, theme } = useApp();
  const { formatMoney } = useCurrency();
  const { t, tx, lang, langMeta } = useTranslation();

   // Use shared hook for data management
   const {
     messages,
     setMessages,
     creditsUsed,
     creditsRemaining,
     totalCreditsConsumed,
     planLimit,
     conversations,
    conversationsLoaded,
     currentConversationId,
     setCurrentConversationId,
     businessSummary,
     totalConversationsStarted,
     averageConversationTime,
     createConversation,
     saveMessages,
     saveConversation,
     loadConversation,
     deleteConversation,
     renameConversation,
     updateCredits,
     resetToNewChat,
     loadBusinessData,
   } = useAskMO({
     userId: user.id,
     userPlan: user.plan,
     businessId: user.businessId,
   });

  const [input, setInput] = useState('');
  const [isTyping, setIsTyping] = useState(false);
  // One calm loading state (no lock-in escalation): MO thinking loop with
  // honest progress copy that changes as the wait gets longer.
  const [moWaitStage, setMoWaitStage] = useState(0);
  useEffect(() => {
    setMoWaitStage(0);
    if (!isTyping) return;
    const a = window.setTimeout(() => setMoWaitStage(1), 4000);
    const b = window.setTimeout(() => setMoWaitStage(2), 12000);
    return () => {
      window.clearTimeout(a);
      window.clearTimeout(b);
    };
  }, [isTyping]);
  const moStatusText =
    moWaitStage === 0
      ? tx('MO is thinking…')
      : moWaitStage === 1
        ? tx('Checking your business data…')
        : tx('Almost there…');

  // MO mascot: celebrate briefly when a reply finishes
  const [moCelebrating, setMoCelebrating] = useState(false);
  const moWasTyping = useRef(false);
  useEffect(() => {
    if (moWasTyping.current && !isTyping) {
      setMoCelebrating(true);
      const t = setTimeout(() => setMoCelebrating(false), 2600);
      return () => clearTimeout(t);
    }
    moWasTyping.current = isTyping;
  }, [isTyping]);
  const [isStreaming, setIsStreaming] = useState(false);
  const [streamedContent, setStreamedContent] = useState('');
  const [pendingAttachments, setPendingAttachments] = useState<PendingAttachment[]>([]);
  const [isPreparingAttachment, setIsPreparingAttachment] = useState(false);
  const hasAttachments = pendingAttachments.length > 0;
  const [isRecording, setIsRecording] = useState(false);
  const [audioBlob, setAudioBlob] = useState<Blob | null>(null);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [audioBase64, setAudioBase64] = useState<string | null>(null);
  const [recordingTime, setRecordingTime] = useState(0);

  // Convert blob to base64 on stop
  const blobToBase64 = (blob: Blob): Promise<string> => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(reader.result as string);
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  };
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [showAttachmentMenu, setShowAttachmentMenu] = useState(false);
  const [dynamicSuggestions, setDynamicSuggestions] = useState([
    { label: "Analyze my sales", icon: <BarChart size={20} /> },
    { label: "Cash flow summary", icon: <DollarSign size={20} /> },
    { label: "Inventory insights", icon: <Package size={20} /> },
    { label: "Business health check", icon: <Heart size={20} /> },
  ]);
  const [expandedSections, setExpandedSections] = useState<Set<string>>(new Set());
  const [showHistory, setShowHistory] = useState(false);
  const [showLiveTalk, setShowLiveTalk] = useState(false);
  const [historySearchQuery, setHistorySearchQuery] = useState('');
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  // History sheet: Esc closes it; reset transient state whenever it closes
  useEffect(() => {
    if (!showHistory) {
      setPendingDeleteId(null);
      setHistorySearchQuery('');
      return;
    }
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setShowHistory(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [showHistory]);

  // A tapped "Delete?" confirm quietly resets after a few seconds
  useEffect(() => {
    if (!pendingDeleteId) return;
    const id = setTimeout(() => setPendingDeleteId(null), 4000);
    return () => clearTimeout(id);
  }, [pendingDeleteId]);
  const [showCreditPurchase, setShowCreditPurchase] = useState(false);
  const [isSending, setIsSending] = useState(false); // Prevent duplicate requests
  const [pendingAction, setPendingAction] = useState<any>(null);
  const [showSaleReceipt, setShowSaleReceipt] = useState(false);
  const [saleReceiptData, setSaleReceiptData] = useState<ReceiptData | null>(null);
  const [saleReceiptType, setSaleReceiptType] = useState<'supermarket' | 'invoice'>('supermarket');
  const [pendingMessageId, setPendingMessageId] = useState<string | null>(null);
  const [isExecutingAction, setIsExecutingAction] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const messagesRef = useRef<MOMessage[]>([]);
  const messagesContainerRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const docInputRef = useRef<HTMLInputElement>(null);
  const recordingCancelledRef = useRef(false);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const attachMenuRef = useRef<HTMLDivElement>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordingIntervalRef = useRef<NodeJS.Timeout | null>(null);

  // Auto-load the most recent conversation once on mount. Only once, so
  // "New chat" stays a new chat instead of reloading the last one.
  const autoLoadDoneRef = useRef(false);
  const [initialLoading, setInitialLoading] = useState(true);
  useEffect(() => {
    if (!conversationsLoaded || autoLoadDoneRef.current) return;
    autoLoadDoneRef.current = true;
    if (conversations.length > 0 && !currentConversationId && messages.length === 0) {
      const mostRecent = conversations[0];
      void Promise.resolve(loadConversation(mostRecent.id)).finally(() => setInitialLoading(false));
    } else {
      setInitialLoading(false);
    }
  }, [conversationsLoaded, conversations, currentConversationId, messages.length, loadConversation]);
  // Never leave the skeleton up if history fails to load
  useEffect(() => {
    const id = window.setTimeout(() => setInitialLoading(false), 8000);
    return () => window.clearTimeout(id);
  }, []);

  // Daily Check / external prefill
  const moPrefillRef = useRef<{ text: string; autoSend: boolean } | null>(null);
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const prefill = sessionStorage.getItem('busmo_mo_prefill') || '';
      const autoSend = sessionStorage.getItem('busmo_mo_auto_send') === '1';
      sessionStorage.removeItem('busmo_mo_prefill');
      sessionStorage.removeItem('busmo_mo_auto_send');
      sessionStorage.removeItem('busmo_mo_prefill_label');
      if (prefill.trim()) {
        moPrefillRef.current = { text: prefill, autoSend };
        setInput(prefill);
      }
    } catch {
      /* ignore */
    }
  }, []);

  // Execute pending action (sale confirmation)
  const executePendingAction = useCallback(async () => {
    if (!pendingAction || isExecutingAction) return;

    setIsExecutingAction(true);
    try {
      const updatedMessages = [...messagesRef.current];
      
      if (pendingAction.action === 'record_sale') {
        const saleData = pendingAction.data;
        
        // Execute the sale via API
        const response = await fetch('/api/ask-mo', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: pendingAction,
            businessId: user.businessId || undefined,
            userId: user.id,
            userRole: (user.role && !['user',''].includes(String(user.role).toLowerCase())) ? user.role : 'owner',
          }),
        });

        const result = await response.json();

        if (result.success) {
          showToast(`Sale recorded: ${result.message}`);
          
          if (pendingMessageId) {
            const cardIndex = updatedMessages.findIndex(msg => msg.id === pendingMessageId && msg.saleCard);
            const existingCard = cardIndex !== -1 ? updatedMessages[cardIndex].saleCard : undefined;
            const fallbackItems = existingCard?.items || [{
              name: saleData.productName || 'Sale',
              quantity: saleData.quantity || 1,
              price: result.data?.product?.sellingPrice || saleData.price || 0,
              costPrice: result.data?.product?.costPrice || saleData.costPrice,
              imageUrl: undefined,
            }];
            const recordedItems = result.data?.items?.map((item: any, idx: number) => ({
              name: item.name,
              quantity: item.quantity,
              price: item.price,
              costPrice: item.costPrice,
              imageUrl: item.imageUrl || fallbackItems[idx]?.imageUrl || undefined,
            })) || fallbackItems;
            if (cardIndex !== -1 && existingCard) {
              updatedMessages[cardIndex] = {
                ...updatedMessages[cardIndex],
                saleCard: {
                  ...existingCard,
                  items: recordedItems,
                  totalRevenue: result.data.totalRevenue || 0,
                  totalProfit: result.data.profit ?? existingCard.totalProfit,
                  timestamp: new Date(),
                  mode: 'recorded',
                },
              };
            }
          }
          
          // Original Record Sale receipt
          try {
            if (user.businessId) {
              const settings = await loadBusinessReceiptSettings(user.businessId);
              setSaleReceiptType(settings.receiptType);
              const itemsForReceipt = (result.data?.items || saleData.items || []).map((item: any) => ({
                name: item.name || item.productName || 'Item',
                quantity: Number(item.quantity) || 1,
                price: Number(item.price) || 0,
              }));
              setSaleReceiptData(
                buildSaleReceiptData({
                  settings,
                  items: itemsForReceipt,
                  saleId: result.saleId || result.data?.saleId,
                  paymentMethod: saleData.paymentMethod || saleData.paymentType || 'cash',
                  soldBy: user.name || user.shortName || 'Owner',
                })
              );
              setShowSaleReceipt(true);
            }
          } catch (e) {
            console.warn('[MobileAskMO] receipt failed', e);
          }

          // Add success message to chat
          const successMsg: MOMessage = {
            id: `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
            role: 'bot',
            content: `✅ Sale recorded successfully!\n\n${result.message}\n\nItems: ${saleData.items?.length || 1}\nRevenue: ₦${result.data.totalRevenue?.toLocaleString()}\nProfit: ₦${result.data.profit?.toLocaleString()}\n\nReceipt ready — same as Record Sale.`,
            timestamp: new Date(),
          };
          updatedMessages.push(successMsg);
        } else {
          showToast(`Failed to record sale: ${result.message}`);
          
          const errorMsg: MOMessage = {
            id: `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
            role: 'bot',
            content: `❌ Failed to record sale: ${result.message}`,
            timestamp: new Date(),
          };
          updatedMessages.push(errorMsg);
        }
      } else {
        // Generic handler for add_expense, add_product, etc.
        const response = await fetch('/api/ask-mo', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: pendingAction,
            businessId: user.businessId || undefined,
            userId: user.id,
            userRole: (user.role && !['user',''].includes(String(user.role).toLowerCase())) ? user.role : 'owner',
          }),
        });

        const result = await response.json();

        if (result.success) {
          showToast(`Action completed: ${result.message}`);
          const successMsg: MOMessage = {
            id: `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
            role: 'bot',
            content: `✅ ${result.message || 'Action completed successfully.'}`,
            timestamp: new Date(),
            ...(pendingAction.action === 'add_product' && {
              productCard: {
                type: 'product',
                name: pendingAction.data.name || 'Product',
                price: pendingAction.data.price || 0,
                cost: pendingAction.data.costPrice || 0,
                stock: pendingAction.data.stock || 0,
                sku: pendingAction.data.sku,
                imageUrl: pendingAction.data.imageUrl,
                message: `✅ Product "${pendingAction.data.name}" added successfully.`,
              },
            }),
            ...(pendingAction.action === 'add_expense' && {
              expenseCard: {
                type: 'expense',
                category: pendingAction.data.category || 'General',
                amount: pendingAction.data.amount || 0,
                date: pendingAction.data.date || new Date().toISOString().split('T')[0],
                message: `✅ Expense recorded: ${pendingAction.data.category || 'General'}`,
              },
            }),
          };
          updatedMessages.push(successMsg);
        } else {
          showToast(`Failed: ${result.message}`);
          const errorMsg: MOMessage = {
            id: `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
            role: 'bot',
            content: `❌ ${result.message || 'Action failed.'}`,
            timestamp: new Date(),
          };
          updatedMessages.push(errorMsg);
        }
      }

      setMessages(updatedMessages);
      setPendingAction(null);
      setPendingMessageId(null);
      if (currentConversationId) {
        await saveMessages(currentConversationId, updatedMessages);
      }
    } catch (error) {
      console.error('Error executing action:', error);
      showToast(tx('Failed to execute action'));
      setPendingAction(null);
      setPendingMessageId(null);
      
      // Save conversation even on error
      if (currentConversationId) {
        await saveConversation();
      }
    } finally {
      setIsExecutingAction(false);
    }
  }, [pendingAction, isExecutingAction, pendingMessageId, user, showToast, currentConversationId, saveConversation, saveMessages, setMessages]);

  // Check for pre-filled question from other pages
  useEffect(() => {
    const prefilledQuestion = localStorage.getItem('mo-prefilled-question');
    if (prefilledQuestion && !isSending) {
      setInput(prefilledQuestion);
      localStorage.removeItem('mo-prefilled-question');
      // Auto-send the question after a short delay
      setTimeout(() => {
        send(prefilledQuestion);
      }, 500);
    }
  }, []);

  // Keep ref in sync with state
  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  // Auto-scroll: stay pinned to the newest message while the user is at
  // the bottom (new replies, streaming text, images loading, keyboard or
  // composer resizing). If they scroll up to read, leave them there.
  const stickToBottomRef = useRef(true);
  const scrollToBottom = useCallback((smooth = false) => {
    const el = messagesContainerRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: smooth ? 'smooth' : 'auto' });
  }, []);
  useEffect(() => {
    const el = messagesContainerRef.current;
    if (!el) return;
    const onScroll = () => {
      stickToBottomRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 120;
    };
    const follow = () => {
      if (stickToBottomRef.current) el.scrollTop = el.scrollHeight;
    };
    el.addEventListener('scroll', onScroll, { passive: true });
    el.addEventListener('load', follow, true); // images inside messages
    const mo = new MutationObserver(follow);
    mo.observe(el, { childList: true, subtree: true, characterData: true });
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(follow) : null;
    ro?.observe(el);
    return () => {
      el.removeEventListener('scroll', onScroll);
      el.removeEventListener('load', follow, true);
      mo.disconnect();
      ro?.disconnect();
    };
  }, []);
  // Sending a message, MO starting to reply, or opening a conversation
  // always jumps to the newest message.
  const lastMessage = messages[messages.length - 1];
  useEffect(() => {
    if (lastMessage?.role === 'user' || isTyping) {
      stickToBottomRef.current = true;
      requestAnimationFrame(() => scrollToBottom(true));
    }
  }, [lastMessage?.id, lastMessage?.role, isTyping, scrollToBottom]);
  useEffect(() => {
    stickToBottomRef.current = true;
    requestAnimationFrame(() => scrollToBottom(false));
  }, [currentConversationId, scrollToBottom]);

  // Recording timer
  useEffect(() => {
    if (isRecording) {
      recordingIntervalRef.current = setInterval(() => {
        setRecordingTime(prev => prev + 1);
      }, 1000);
    } else {
      if (recordingIntervalRef.current) {
        clearInterval(recordingIntervalRef.current);
      }
    }
    return () => {
      if (recordingIntervalRef.current) {
        clearInterval(recordingIntervalRef.current);
      }
    };
  }, [isRecording]);

  const handleNewChat = useCallback(() => {
    resetToNewChat();
    setInput('');
    setPendingAttachments([]);
    setAudioBlob(null);
    setAudioUrl(null);
    setAudioBase64(null);
    setIsTyping(false);
    setIsStreaming(false);
    if (fileInputRef.current) fileInputRef.current.value = '';
    if (docInputRef.current) docInputRef.current.value = '';
  }, [resetToNewChat]);

  const handleLoadConversation = useCallback(async (conversationId: string) => {
    console.log('📂 [MobileAskMO] Loading conversation:', conversationId);
    try {
      await loadConversation(conversationId);
      console.log('✅ [MobileAskMO] Conversation loaded successfully');
      setShowHistory(false);
      setIsTyping(false);
      setIsStreaming(false);
    } catch (error) {
      console.error('❌ [MobileAskMO] Failed to load conversation:', error);
      showToast(tx('Failed to load conversation. Please try again.'));
    }
  }, [loadConversation, showToast]);

  const handlePurchaseSuccess = () => {
    // Refresh credits after successful purchase
    window.location.reload();
  };

  const addFiles = async (fileList: FileList | null, input?: HTMLInputElement | null) => {
    const files = Array.from(fileList || []);
    if (input) input.value = '';
    if (!files.length) return;
    setShowAttachmentMenu(false);
    setIsPreparingAttachment(true);
    try {
      const next: PendingAttachment[] = [];
      let used = pendingAttachments.reduce((sum, a) => sum + a.dataUrl.length, 0);
      for (const file of files) {
        if (pendingAttachments.length + next.length >= MAX_ATTACHMENTS) {
          showToast(tx('You can attach up to 4 files at a time'));
          break;
        }
        const kind = attachmentKindOf(file);
        if (!kind) {
          showToast(tx('This file type is not supported'));
          continue;
        }
        if (kind !== 'image' && file.size > MAX_DOC_BYTES) {
          showToast(tx('File is too large (max 2.5 MB)'));
          continue;
        }
        let dataUrl = '';
        try {
          dataUrl = kind === 'image' ? await compressImage(file) : await readAsDataUrl(file);
        } catch {
          if (kind === 'image' && file.size <= MAX_DOC_BYTES) {
            dataUrl = await readAsDataUrl(file).catch(() => '');
          }
        }
        if (!dataUrl) {
          showToast(tx('Could not read this file'));
          continue;
        }
        if (used + dataUrl.length > MAX_TOTAL_CHARS) {
          showToast(tx('Attachments are too large together. Remove one and try again.'));
          break;
        }
        used += dataUrl.length;
        next.push({
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          name: file.name || (kind === 'image' ? 'photo.jpg' : 'document'),
          kind,
          mimeType: kind === 'image' ? 'image/jpeg' : file.type || 'application/octet-stream',
          size: kind === 'image' ? Math.round((dataUrl.length * 3) / 4) : file.size,
          previewUrl: kind === 'image' ? dataUrl : undefined,
          dataUrl,
        });
      }
      if (next.length) setPendingAttachments((prev) => [...prev, ...next].slice(0, MAX_ATTACHMENTS));
    } finally {
      setIsPreparingAttachment(false);
      textareaRef.current?.focus();
    }
  };

  const removeAttachment = (id: string) => {
    setPendingAttachments((prev) => prev.filter((a) => a.id !== id));
  };

  // Close the attach menu on outside tap / Escape.
  useEffect(() => {
    if (!showAttachmentMenu) return;
    const onDown = (e: MouseEvent | TouchEvent) => {
      if (attachMenuRef.current && !attachMenuRef.current.contains(e.target as Node)) setShowAttachmentMenu(false);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setShowAttachmentMenu(false); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('touchstart', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('touchstart', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [showAttachmentMenu]);

  const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      
      // Try to use a supported MIME type
      let mimeType = 'audio/webm';
      const supportedTypes = [
        'audio/webm',
        'audio/webm;codecs=opus',
        'audio/mp4',
        'audio/wav'
      ];
      
      for (const type of supportedTypes) {
        if (MediaRecorder.isTypeSupported(type)) {
          mimeType = type;
          break;
        }
      }
      
      mediaRecorderRef.current = new MediaRecorder(stream, { mimeType });
      const chunks: BlobPart[] = [];

      mediaRecorderRef.current.ondataavailable = (e) => {
        chunks.push(e.data);
      };

      recordingCancelledRef.current = false;
      mediaRecorderRef.current.onstop = async () => {
        if (recordingCancelledRef.current) {
          recordingCancelledRef.current = false;
          stream.getTracks().forEach(track => track.stop());
          return;
        }
        stream.getTracks().forEach(track => track.stop());
        const blob = new Blob(chunks, { type: mimeType });
        if (!blob.size) {
          showToast(tx("Couldn't read the voice note. Please record it again."));
          return;
        }
        let base64 = '';
        try {
          base64 = await blobToBase64(blob);
        } catch (error) {
          console.error('Failed to convert audio to base64:', error);
        }
        if (!base64) {
          showToast(tx("Couldn't read the voice note. Please record it again."));
          return;
        }

        // Like other chat apps: turn speech into text in the composer first,
        // so the user can check or edit it before sending.
        setIsTranscribing(true);
        try {
          const res = await fetch('/api/transcribe', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              audioBase64: base64,
              mimeType: blob.type || mimeType,
              language: lang,
              businessId: user?.businessId || undefined,
            }),
          });
          const data = await res.json().catch(() => ({} as any));
          const heard = res.ok && typeof data?.transcription === 'string' ? data.transcription.trim() : '';
          if (!heard) throw new Error(data?.error || `HTTP ${res.status}`);
          setInput(prev => (prev.trim() ? `${prev.trim()} ${heard}` : heard));
          setAudioBlob(null);
          setAudioUrl(null);
          setAudioBase64(null);
          window.setTimeout(() => {
            const el = textareaRef.current;
            if (el) {
              autoResize(el);
              el.focus();
              el.setSelectionRange(el.value.length, el.value.length);
            }
          }, 0);
        } catch (error) {
          console.error('Voice note transcription failed:', error);
          // Keep the recording so it can still be sent as a voice note.
          setAudioBlob(blob);
          setAudioUrl(URL.createObjectURL(blob));
          setAudioBase64(base64);
          showToast(tx("Couldn't turn the voice note into text. You can send it as audio or record again."));
        } finally {
          setIsTranscribing(false);
        }
      };

      mediaRecorderRef.current.start();
      setIsRecording(true);
      setRecordingTime(0);
    } catch (error) {
      console.error('Error starting recording:', error);
      showToast(tx('Could not access microphone. Please check permissions.'));
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && isRecording) {
      mediaRecorderRef.current.stop();
      setIsRecording(false);
    }
  };

  const cancelRecording = () => {
    recordingCancelledRef.current = true;
    stopRecording();
    setAudioBlob(null);
    setAudioUrl(null);
    setAudioBase64(null);
    setRecordingTime(0);
  };

  const send = useCallback(async (text?: string, opts?: { voice?: boolean }): Promise<string> => {
    const requestStartTime = Date.now();
    console.log('🚀 [MobileAskMO] send() called', { 
      hasText: !!text, 
      hasInput: !!input, 
      attachments: pendingAttachments.length, 
      hasAudio: !!audioBlob,
      isSending 
    });

    // Prevent duplicate requests
    if (isSending) {
      console.log('⚠️ [MobileAskMO] Request already in progress, ignoring duplicate');
      return '';
    }
    
    const msg = (text ?? input).trim();
    if (!msg && !pendingAttachments.length && !audioBlob) {
      console.log('⚠️ [MobileAskMO] No content to send');
      return '';
    }
    
    setIsSending(true);
    console.log('✅ [MobileAskMO] Request validation passed', { time: Date.now() - requestStartTime });

    // Check credits: -1 means unlimited (pro plan), 0 or negative means no credits
    if (creditsRemaining !== -1 && creditsRemaining <= 0) {
      console.log('⚠️ [MobileAskMO] Insufficient credits', { creditsRemaining });
      showToast(tx('You have run out of MO Credits. Please purchase more credits to continue.'));
      setIsSending(false);
      return '';
    }

    let finalMessage = msg;
    const sendingAttachments = pendingAttachments;
    const firstImage = sendingAttachments.find((a) => a.kind === 'image');
    let finalImageUrl = firstImage?.dataUrl || undefined;
    let finalAudioUrl = audioUrl || undefined;

    // Voice note: MO's server transcribes it (OpenRouter, Hausa-capable) and
    // answers in one request; the transcript comes back with the reply.
    const sendingAudioBlob = audioBlob;
    let voiceData: string | null = null;
    if (sendingAudioBlob) {
      try {
        voiceData = audioBase64 || (await blobToBase64(sendingAudioBlob));
      } catch {
        voiceData = null;
      }
      if (!voiceData) {
        showToast(tx("Couldn't read the voice note. Please record it again."));
        setIsSending(false);
        return '';
      }
    }

    const userMsg: MOMessage = {
      id: `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
      role: 'user',
      content: finalMessage,
      timestamp: new Date(),
      audioUrl: finalAudioUrl,
      attachments: sendingAttachments.length
        ? sendingAttachments.map(({ name, kind, mimeType, size, previewUrl }) => ({ name, kind, mimeType, size, previewUrl }))
        : undefined,
    };

    console.log('📝 [MobileAskMO] User message created', { 
      messageId: userMsg.id, 
      contentLength: finalMessage.length,
      hasImage: !!finalImageUrl,
      hasAudio: !!finalAudioUrl
    });

    setMessages(prev => [...prev, userMsg]);
    setInput('');
    setPendingAttachments([]);
    setAudioBlob(null);
    setAudioUrl(null);
    setAudioBase64(null);
    setRecordingTime(0);
    setIsTyping(true);
    setIsStreaming(true);
    setStreamedContent('');

    // Track conversation id in a local variable — React state is async and cannot be relied on for save
    let activeConversationId = currentConversationId;
    if (!activeConversationId) {
      console.log('💾 [MobileAskMO] Creating new conversation on first message');
      activeConversationId = await createConversation(userMsg);
      if (activeConversationId) {
        console.log('✅ [MobileAskMO] Conversation created:', activeConversationId);
      }
      console.log('📊 [MobileAskMO] Loading business data on first message');
      await loadBusinessData();
      await new Promise(resolve => setTimeout(resolve, 300));
    }

    try {
      // Create a placeholder bot message for streaming
      const botMsgId = `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
      const botMsg: MOMessage = {
        id: botMsgId,
        role: 'bot',
        content: '',
        timestamp: new Date(),
      };
      setMessages(prev => [...prev, botMsg]);
      console.log('📝 [MobileAskMO] Bot message placeholder created', { botMsgId });

      // Fetch with streaming and timeout
      console.log('📡 [MobileAskMO] Starting API call to /api/ask-mo');
      const apiCallStart = Date.now();
      const controller = new AbortController();
      // Files and voice notes need extra time (reading a PDF + the reply).
      const timeoutMs = sendingAttachments.length || voiceData ? 90000 : 70000;
      const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
      
      // Get business category
      let businessCategory = 'retail';
      if (user.businessId) {
        try {
          const supabase = getSupabase();
          const { data } = await supabase
            .from('businesses')
            .select('category, industry, metadata')
            .eq('id', user.businessId)
            .maybeSingle();
          const meta = (data?.metadata && typeof data.metadata === 'object') ? (data.metadata as any) : {};
          businessCategory =
            data?.category ||
            data?.industry ||
            meta.selectedCategory ||
            meta.category ||
            'retail';
        } catch (error) {
          console.error('Error fetching business category:', error);
        }
      }
      
      const requestBody: any = {
        message: finalMessage,
        attachments: sendingAttachments.length
          ? sendingAttachments.map((a) => ({ name: a.name, mimeType: a.mimeType, size: a.size, data: a.dataUrl }))
          : undefined,
        businessId: user.businessId || undefined,
        userId: user.id,
        conversationHistory: currentConversationId
          ? messages.slice(-10).map(m => ({
              role: m.role === 'bot' ? 'assistant' : 'user',
              content: [
                m.content,
                m.attachments?.length ? `[Attached: ${m.attachments.map(a => a.name).join(', ')}]` : '',
                m.attachmentContext || '',
              ].filter(Boolean).join('\n\n'),
            }))
          : [],
        userPlan: user.plan || planLimit === -1 ? 'pro' : planLimit === 50 ? 'standard' : 'starter',
        language: lang,
        languageName: langMeta.name,
        businessCategory: businessCategory,
        businessSummary: businessSummary,
        timeZone: (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone; } catch { return undefined; } })(),
        userRole: (user.role && !['user',''].includes(String(user.role).toLowerCase())) ? user.role : 'owner',
      };
      if (voiceData) requestBody.audio = voiceData;
      if (opts?.voice) requestBody.channel = 'live_talk';
      
      console.log('📤 [MobileAskMO] Request payload:', {
        messageLength: finalMessage.length,
        hasImage: !!finalImageUrl,
        businessId: requestBody.businessId,
        conversationHistoryLength: requestBody.conversationHistory.length,
      });

      const response = await fetch('/api/ask-mo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify(requestBody),
      });
      
      clearTimeout(timeoutId);
      const apiCallTime = Date.now() - apiCallStart;
      console.log('✅ [MobileAskMO] API call completed', { 
        status: response.status, 
        time: apiCallTime 
      });

      if (!response.ok) {
        const rawError = await response.text().catch(() => '');
        let errorData: any = {};
        try { errorData = rawError ? JSON.parse(rawError) : {}; } catch { errorData = {}; }
        if (response.status === 413 || /PAYLOAD_TOO_LARGE|Entity Too Large/i.test(rawError)) {
          throw Object.assign(new Error(tx('These files are too large to send together. Try fewer or smaller files.')), { friendly: true });
        }
        if (errorData?.error === 'Mo is not available right now' || /not properly configured/i.test(String(errorData?.answer || ''))) {
          throw Object.assign(new Error(tx('MO is not available right now. Please try again shortly.')), { friendly: true });
        }
        if (response.status === 422 && errorData?.error === 'voice_transcription_failed') {
          // Put the voice note back so the user can resend or re-record it.
          setMessages(prev => prev.filter(m => m.id !== userMsg.id && m.id !== botMsgId));
          if (sendingAudioBlob) {
            setAudioBlob(sendingAudioBlob);
            setAudioUrl(finalAudioUrl || URL.createObjectURL(sendingAudioBlob));
            setAudioBase64(voiceData);
          }
          showToast(tx("MO couldn't hear that voice note clearly. Please record it again or type your question."));
          return '';
        }
        console.error('❌ [MobileAskMO] API error response:', errorData);
        throw Object.assign(new Error(errorData.message || errorData.error || `API error: ${response.status}`), { friendly: !!(errorData.message || errorData.error) });
      }

      // Handle non-streaming JSON response
      console.log('📡 [MobileAskMO] Parsing JSON response');
      const data = await response.json();
      if (!userMsg.content && typeof data?.transcript === 'string' && data.transcript.trim()) {
        const heard = data.transcript.trim();
        setMessages(prev => prev.map(m => (m.id === userMsg.id ? { ...m, content: heard } : m)));
      }
      const fullContent = data.answer || data.response || "I'm analysing your business data...";
      console.log('✅ [MobileAskMO] Response received', { 
        responseLength: fullContent.length 
      });

      const rendered = data.rendered;

      const updatedBotMsg: MOMessage = {
        ...botMsg,
        content: fullContent,
        metrics: rendered?.metrics,
        quickActions: rendered?.quickActions,
        followUpSuggestions: rendered?.suggestions,
        alerts: rendered?.alerts,
      };

      // Attach structured cards from rendered response
      if (rendered?.card) {
        if (rendered.card.type === 'sale') {
          updatedBotMsg.saleCard = rendered.card;
        } else if (rendered.card.type === 'product') {
          updatedBotMsg.productCard = rendered.card;
        } else if (rendered.card.type === 'expense') {
          updatedBotMsg.expenseCard = rendered.card;
        }
      }

      // If API returned a pending action (needs confirmation), set it
      if (data.pendingAction) {
        setPendingAction(data.pendingAction);
        setPendingMessageId(botMsgId);
        if (
          data.pendingAction.action === 'record_sale' &&
          !updatedBotMsg.saleCard &&
          data.pendingAction.data?.items?.length
        ) {
          const d = data.pendingAction.data;
          updatedBotMsg.saleCard = {
            items: d.items.map((item: any) => ({
              name: item.productName || item.name,
              quantity: item.quantity || 1,
              price: item.price || 0,
              costPrice: item.costPrice || 0,
              imageUrl: item.imageUrl || '',
            })),
            totalRevenue: d.totalRevenue || 0,
            totalProfit: d.profit || 0,
            timestamp: new Date(),
          };
        }
      }

      // Update the final message
      setMessages(prev => 
        prev.map(msg => 
          msg.id === botMsgId 
            ? updatedBotMsg
            : msg
        )
      );

      // Persist user + assistant messages (use local conversation id, not stale state)
      if (activeConversationId) {
        console.log('💾 [MobileAskMO] Saving messages to conversation', activeConversationId);
        const prior = messagesRef.current.filter((m) => m.id !== botMsgId);
        // Ensure user message is included
        const hasUser = prior.some((m) => m.id === userMsg.id);
        const digest: string | undefined = data?.attachments?.digest || undefined;
        const transcript: string | undefined = !userMsg.content && typeof data?.transcript === 'string' ? data.transcript : undefined;
        const userWithContext = digest || transcript
          ? { ...userMsg, ...(digest ? { attachmentContext: digest } : {}), ...(transcript ? { content: transcript } : {}) }
          : userMsg;
        const priorWithContext = digest || transcript ? prior.map((m) => (m.id === userMsg.id ? userWithContext : m)) : prior;
        const thread = hasUser ? [...priorWithContext, updatedBotMsg] : [...priorWithContext, userWithContext, updatedBotMsg];
        await saveMessages(activeConversationId, thread);
        setMessages(thread);
      } else {
        console.warn('⚠️ [MobileAskMO] No conversation id — assistant reply not persisted');
      }

      // Calculate and consume credits based on response length (simulating token usage)
      // Only consume credits if we received a valid response
      if (fullContent && fullContent.length > 10 && fullContent !== "I'm analysing your business data...") {
        const estimatedTokens = Math.ceil((fullContent.length / 4) * 0.7);
        const creditsConsumed = Math.max(5, Math.min(100, estimatedTokens));
        console.log('💰 [MobileAskMO] Consuming credits', { estimatedTokens, creditsConsumed });
        await updateCredits(creditsConsumed);
      } else {
        console.log('⚠️ [MobileAskMO] Not consuming credits - invalid or empty response');
      }

      const totalTime = Date.now() - requestStartTime;
      console.log('✅ [MobileAskMO] Request completed successfully', {
        totalTime,
        responseLength: fullContent.length,
      });
      // Live Talk speaks this reply, so hand it back to the caller.
      return fullContent;
    } catch (error) {
      const errorTime = Date.now() - requestStartTime;
      console.error('❌ [MobileAskMO] Request failed:', {
        message: error instanceof Error ? error.message : 'Unknown error',
        name: error instanceof Error ? error.name : 'Unknown',
        code: (error as any).code,
        details: (error as any).details,
        stack: error instanceof Error ? error.stack : undefined,
        time: errorTime,
      });
      
      let errorMessage = 'Unknown error occurred';
      
      if (error instanceof Error && (error as any).friendly) {
        errorMessage = error.message;
      } else if (error instanceof Error) {
        if (error.name === 'AbortError') {
          errorMessage = tx('MO took too long to reply. Please check your connection and try again.');
          console.error('❌ [MobileAskMO] Request timeout after 60 seconds');
        } else if (error.message.includes('fetch') || error.message.includes('Network')) {
          errorMessage = 'Network error. Please check your internet connection and try again.';
          console.error('❌ [MobileAskMO] Network error:', error);
        } else if (error.message.includes('Firebase') || error.message.includes('functions')) {
          // Firebase function error
          errorMessage = 'Service temporarily unavailable. Please try again in a moment.';
          console.error('❌ [MobileAskMO] Firebase function error:', {
            code: (error as any).code,
            details: (error as any).details,
          });
        } else if (error.message.includes('Google') || error.message.includes('genai') || error.message.includes('API')) {
          // Filter out Google Gen AI specific errors
          errorMessage = 'I apologize, but I encountered an issue processing your request. Please try again.';
          console.error('❌ [MobileAskMO] Google Gen AI error:', error);
        } else {
          errorMessage = error.message;
        }
      }
      
      const botMsg: MOMessage = {
        id: (Date.now() + 1).toString(),
        role: 'bot',
        content: `⚠️ ${errorMessage}`,
        timestamp: new Date(),
      };
      // Drop the empty reply placeholder, then show the reason.
      setMessages(prev => [...prev.filter(m => !(m.role === 'bot' && !m.content && !m.saleCard)), botMsg]);
      // Give the typed text back so the user can resend without retyping.
      if (msg) setInput(cur => (cur.trim() ? cur : msg));
      showToast(errorMessage);
      return '';
    } finally {
      setIsTyping(false);
      setIsStreaming(false);
      setStreamedContent('');
      setIsSending(false);
    }
    return '';
  }, [input, pendingAttachments, audioBlob, audioUrl, audioBase64, messages, user, planLimit, creditsUsed, showToast, lang, langMeta, currentConversationId, createConversation, saveMessages, updateCredits, messagesRef, creditsRemaining, businessSummary, loadBusinessData, isSending, isTranscribing]);

  // Auto-send Daily Check recommendation after recent conversation is ready
  useEffect(() => {
    const pending = moPrefillRef.current;
    if (!pending?.text?.trim()) return;
    if (!conversationsLoaded) return;
    if (conversations.length > 0 && !currentConversationId) return;

    const shouldSend = pending.autoSend;
    moPrefillRef.current = null;
    setInput(pending.text);
    if (!shouldSend) return;
    const timer = window.setTimeout(() => {
      void send(pending.text);
    }, 400);
    return () => window.clearTimeout(timer);
  }, [send, conversationsLoaded, conversations.length, currentConversationId]);


  const cancelPendingAction = useCallback(async () => {
    const cancelMsg: MOMessage = {
      id: `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
      role: 'bot',
      content: 'Action cancelled.',
      timestamp: new Date(),
    };
    setMessages(prev => [...prev, cancelMsg]);
    setPendingAction(null);
    setPendingMessageId(null);
    
    // Save conversation after cancellation
    if (currentConversationId) {
      await saveConversation();
    }
  }, [currentConversationId, saveConversation, setMessages]);

  function handleKey(e: React.KeyboardEvent) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      send();
    }
  }

  function autoResize(el: HTMLTextAreaElement) {
    el.style.height = 'auto';
    el.style.height = Math.min(el.scrollHeight, 120) + 'px';
  }

  function formatContent(content: string, role: 'user' | 'bot' = 'bot') {
    // Split by newlines first
    const lines = content.split('\n');
    
    // User bubble is a white card (redesign 2026-12-23), so user text
    // uses --text-1 like bot text. (Was white on the old purple bubble,
    // which made user messages invisible on mobile.)
    const textColor = 'var(--text-1)';
    
    return lines.map((line, lineIndex) => {
      // Skip empty lines but preserve spacing
      if (!line.trim()) {
        return <div key={lineIndex} style={{ height: '0.5rem' }} />;
      }
      
      // Check for table row (starts with |)
      if (line.trim().startsWith('|')) {
        const cells = line.split('|').filter(cell => cell.trim() !== '');
        return (
          <div key={lineIndex} style={{ display: 'flex', gap: '8px', marginBottom: '8px', fontSize: '13px', overflowX: 'auto' }}>
            {cells.map((cell, cellIndex) => (
              <div key={cellIndex} style={{
                flex: 1,
                minWidth: '80px',
                padding: '6px 8px',
                background: cellIndex === 0 ? 'var(--bg-3)' : 'var(--bg-2)',
                borderRadius: '4px',
                color: textColor,
                fontWeight: cellIndex === 0 ? 600 : 400,
                fontSize: cellIndex === 0 ? '12px' : '13px'
              }}>
                {cell.trim()}
              </div>
            ))}
          </div>
        );
      }
      
      // Check for list items (starts with - or *)
      if (line.trim().match(/^[-*]\s+/)) {
        const listContent = line.trim().replace(/^[-*]\s+/, '');
        return (
          <div key={lineIndex} style={{ display: 'flex', gap: '8px', marginBottom: '6px', color: textColor }}>
            <span style={{ color: 'var(--primary)', fontWeight: 600 }}>•</span>
            <span style={{ lineHeight: '1.6' }}>{formatInlineMarkdown(listContent, role)}</span>
          </div>
        );
      }
      
      // Check for headers (starts with #)
      if (line.trim().startsWith('#')) {
        const headerContent = line.trim().replace(/^#+\s+/, '');
        const headerLevel = line.match(/^#+/)?.[0].length || 1;
        const fontSize = headerLevel === 1 ? '18px' : headerLevel === 2 ? '16px' : '14px';
        return (
          <div key={lineIndex} style={{
            fontSize,
            fontWeight: 600,
            color: textColor,
            marginBottom: '12px',
            marginTop: '8px'
          }}>
            {formatInlineMarkdown(headerContent, role)}
          </div>
        );
      }
      
      // Regular paragraph with inline markdown
      return (
        <React.Fragment key={lineIndex}>
          <span style={{ lineHeight: '1.7', display: 'block', marginBottom: lineIndex < lines.length - 1 && lines[lineIndex + 1].trim() ? '0.75rem' : '0', color: textColor }}>
            {formatInlineMarkdown(line, role)}
          </span>
        </React.Fragment>
      );
    });
  }
  
  function formatInlineMarkdown(text: string, role: 'user' | 'bot' = 'bot') {
    // Bold with **text**
    let parts = text.split(/\*\*([^*]+)\*\*/g);
    const textColor = 'var(--text-1)';
    const formatted = parts.map((part, index) => {
      if (index % 2 === 1) {
        return <strong key={index} style={{ fontWeight: 600, color: textColor }}>{part}</strong>;
      }
      // Italic with *text*
      const italicParts = part.split(/\*([^*]+)\*/g);
      if (italicParts.length > 1) {
        return italicParts.map((italicPart, i) => {
          if (i % 2 === 1) {
            return <em key={i} style={{ fontStyle: 'italic' }}>{italicPart}</em>;
          }
          return italicPart;
        });
      }
      return part;
    });
    return formatted;
  }

  function formatRecordingTime(seconds: number) {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  }

  function shouldShowActionChips(message: MOMessage): boolean {
    // Only show action chips for bot messages with analytics/data content
    if (message.role !== 'bot') return false;
    
    const content = message.content.toLowerCase();
    const analyticsKeywords = ['sales', 'revenue', 'profit', 'inventory', 'stock', 'forecast', 'report', 'analytics', 'data', 'trend', 'growth', 'performance'];
    
    // Check if content contains analytics-related keywords
    const hasAnalyticsContent = analyticsKeywords.some(keyword => content.includes(keyword));
    
    // Don't show for greetings, confirmations, short answers, or errors
    const isShortResponse = message.content.length < 100;
    const isGreeting = /^(hi|hello|hey|good morning|good afternoon|good evening)/i.test(content);
    const isConfirmation = /^(yes|no|ok|sure|certainly|absolutely|of course|understood|got it)/i.test(content);
    const isError = content.includes('error') || content.includes('sorry') || content.includes('apologize');
    
    return hasAnalyticsContent && !isShortResponse && !isGreeting && !isConfirmation && !isError;
  }

  // Match CSS @media (max-width: 768px). Wait until measured so we never
  // treat a phone as desktop on first paint and bounce the user to home.
  const isMobile = useIsMobileStrict();

  useEffect(() => {
    if (isMobile === false) {
      navigateTo('home');
    }
  }, [isMobile, navigateTo]);

  if (isMobile !== true) {
    return null;
  }

  const filteredConversations = conversations.filter((conv) =>
    (conv.title || '').toLowerCase().includes(historySearchQuery.toLowerCase())
  );

  const toDate = (value: any): Date | null => {
    if (!value) return null;
    const d = value instanceof Date ? value : new Date(value);
    return Number.isNaN(d.getTime()) ? null : d;
  };

  const formatHistoryDate = (value: any) => {
    const d = toDate(value);
    if (!d) return '';
    try {
      const startOfToday = new Date(); startOfToday.setHours(0, 0, 0, 0);
      if (d >= startOfToday) return d.toLocaleTimeString(lang || undefined, { hour: 'numeric', minute: '2-digit' });
      const sameYear = d.getFullYear() === startOfToday.getFullYear();
      return d.toLocaleDateString(lang || undefined, sameYear ? { month: 'short', day: 'numeric' } : { month: 'short', day: 'numeric', year: 'numeric' });
    } catch {
      return d.toLocaleDateString();
    }
  };

  // Group conversations the way chat apps do: Today / Yesterday / 7 days / Earlier
  const historyGroups = (() => {
    const startOfToday = new Date(); startOfToday.setHours(0, 0, 0, 0);
    const day = 24 * 60 * 60 * 1000;
    const buckets: { key: string; label: string; items: typeof filteredConversations }[] = [
      { key: 'today', label: tx('Today'), items: [] },
      { key: 'yesterday', label: tx('Yesterday'), items: [] },
      { key: 'week', label: tx('Previous 7 days'), items: [] },
      { key: 'earlier', label: tx('Earlier'), items: [] },
    ];
    const sorted = [...filteredConversations].sort((a, b) =>
      (toDate(b.updatedAt || b.createdAt)?.getTime() || 0) - (toDate(a.updatedAt || a.createdAt)?.getTime() || 0)
    );
    for (const conv of sorted) {
      const t = toDate(conv.updatedAt || conv.createdAt)?.getTime() || 0;
      const start = startOfToday.getTime();
      const idx = t >= start ? 0 : t >= start - day ? 1 : t >= start - 7 * day ? 2 : 3;
      buckets[idx].items.push(conv);
    }
    return buckets.filter((b) => b.items.length > 0);
  })();

  const handleDeleteConversation = async (convId: string) => {
    if (pendingDeleteId !== convId) {
      setPendingDeleteId(convId);
      return;
    }
    setPendingDeleteId(null);
    setDeletingId(convId);
    try {
      await deleteConversation(convId);
      if (convId === currentConversationId) {
        handleNewChat();
      }
      showToast(tx('Conversation deleted'));
    } catch (err) {
      console.error(err);
      showToast(tx('Failed to delete conversation'));
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className={styles.container} data-theme={theme}>
      {/* Header */}
      <div className={styles.header}>
        <button className={styles.backBtn} onClick={() => navigateTo('home')} title={tx('Back')} type="button">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} style={{ width: 20, height: 20 }}>
            <path d="M19 12H5M12 19l-7-7 7-7"/>
          </svg>
        </button>
        <MoAvatar state={moCelebrating ? 'celebrating' : 'idle'} size={44} loop />
        <div className={styles.headerInfo}>
          <h3 className={styles.headerTitle}>{tx('Ask MO')}</h3>
        </div>
        <div className={styles.headerActions}>
          <div
            className={styles.tokenCounter}
            onClick={() => setShowCreditPurchase(true)}
            style={{ cursor: creditsRemaining !== -1 ? 'pointer' : 'default' }}
            title={creditsRemaining !== -1 ? tx('Click to purchase more credits') : tx('Unlimited credits')}
          >
            <img
              src="https://res.cloudinary.com/dzjoqbg2u/image/upload/q_auto/f_auto/v1781081246/Untitled_design_1_aphwas.png"
              alt={tx('Token')}
              width={14}
              height={14}
              style={{ borderRadius: '50%' }}
            />
            <span>{creditsRemaining === -1 ? tx('Unlimited') : creditsRemaining.toLocaleString()}</span>
            {creditsRemaining !== -1 && (
              <span style={{ marginLeft: '2px', fontSize: '12px', color: 'var(--primary)' }}>+</span>
            )}
          </div>
          <button
            type="button"
            className={styles.liveTalkBtn}
            onClick={() => { primeLiveTalkAudio(); setShowLiveTalk(true); }}
            title={tx('Live talk')}
            aria-label={tx('Live talk')}
          >
            <LiveTalkGlyph size={15} />
            <span>{tx('Live talk')}</span>
          </button>
          <button
            type="button"
            className={styles.historyBtn}
            onClick={() => setShowHistory(true)}
            title={tx('Conversation history')}
            aria-label={tx('Conversation history')}
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} style={{ width: 18, height: 18 }}>
              <path d="M12 8v4l3 3" />
              <circle cx="12" cy="12" r="9" />
            </svg>
          </button>
          <button
            type="button"
            className={styles.newChatBtn}
            onClick={handleNewChat}
            title={tx('New chat')}
            aria-label={tx('New chat')}
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} style={{ width: 16, height: 16 }}>
              <path d="M12 5v14M5 12h14" />
            </svg>
          </button>
        </div>
      </div>

      <CreditPurchaseModal 
        isOpen={showCreditPurchase}
        onClose={() => setShowCreditPurchase(false)}
        onSuccess={handlePurchaseSuccess}
      />

      {/* Messages */}
      <div className={styles.messages} ref={messagesContainerRef}>
        {messages.length === 0 && initialLoading && (
          <div className={styles.chatSkeleton} role="status" aria-live="polite">
            <span className={styles.srOnly}>{tx('Loading your conversation…')}</span>
            <div className={`${styles.skelRow} ${styles.skelUser}`}><span style={{ width: '42%' }} /></div>
            <div className={styles.skelRow}><i /><span style={{ width: '78%' }} /></div>
            <div className={styles.skelRow}><span style={{ width: '64%', marginInlineStart: 36 }} /></div>
            <div className={`${styles.skelRow} ${styles.skelUser}`}><span style={{ width: '30%' }} /></div>
            <div className={styles.skelRow}><i /><span style={{ width: '70%' }} /></div>
          </div>
        )}

        {messages.length === 0 && !initialLoading && (
          <div className={styles.emptyChat}>
            <div className={styles.emptyChatContent}>
              <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 16 }}>
                <MoAvatar state="idle" size={112} loop />
              </div>
              <h3>{tx("Hi, I'm Mo")}</h3>
              <p style={{ marginTop: '12px', fontSize: '14px', color: 'var(--text-2)' }}>{tx('Your AI business assistant. Ask me anything about your business.')}</p>
              
              {dynamicSuggestions.length > 0 && (
                <div className={styles.quickActions}>
                  {dynamicSuggestions.map((suggestion, index) => (
                    <button
                      key={index}
                      className={styles.quickActionChip}
                      onClick={() => {
                        setInput(tx(suggestion.label));
                        textareaRef.current?.focus();
                      }}
                    >
                      {suggestion.icon}
                      <span>{tx(suggestion.label)}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {messages.map(m => (
          <div
            key={m.id}
            className={`${styles.message} ${m.role === 'user' ? styles.user : styles.bot}`}
          >
            {m.role === 'bot' && (
              <div className={styles.botAvatarContainer}>
                <MoAvatar state="idle" size={28} animated={false} />
              </div>
            )}
            <div className={`${styles.bubble} ${m.role === 'user' ? styles.userBubble : styles.botBubble}`}>
              {m.attachments && m.attachments.length > 0 && (
                <div className={styles.msgAttachments}>
                  {m.attachments.some((a) => a.kind === 'image' && a.previewUrl) && (
                    <div className={styles.msgImages} data-count={Math.min(m.attachments.filter((a) => a.kind === 'image' && a.previewUrl).length, 4)}>
                      {m.attachments.filter((a) => a.kind === 'image' && a.previewUrl).map((a, i) => (
                        <img key={i} src={a.previewUrl} alt={a.name} />
                      ))}
                    </div>
                  )}
                  {m.attachments.filter((a) => a.kind !== 'image').map((a, i) => (
                    <div key={i} className={styles.msgFile} data-kind={a.kind}>
                      <span className={styles.attachFileIcon}><AttachmentIcon kind={a.kind} /></span>
                      <span className={styles.attachFileText}>
                        <span className={styles.attachFileName}>{a.name}</span>
                        <span className={styles.attachFileMeta}>{tx(KIND_LABEL[a.kind])}{a.size ? ` · ${formatBytes(a.size)}` : ''}</span>
                      </span>
                    </div>
                  ))}
                </div>
              )}
              {m.imageUrl && (
                <img
                  src={m.imageUrl}
                  alt={tx('Uploaded')}
                  style={{
                    maxWidth: '200px',
                    borderRadius: '8px',
                    marginBottom: '8px',
                    display: 'block',
                  }}
                />
              )}
              {m.audioUrl && (
                <audio
                  src={m.audioUrl}
                  controls
                  style={{
                    width: '100%',
                    maxWidth: '250px',
                    marginBottom: '8px',
                    display: 'block',
                  }}
                />
              )}
              {formatContent(m.content, m.role)}
              {/* Sale Confirmation */}
              {m.role === 'bot' && m.saleCard && (
                <div style={{ marginTop: '12px' }}>
                  <SaleConfirmationCard
                    items={m.saleCard.items}
                    totalRevenue={m.saleCard.totalRevenue}
                    totalProfit={m.saleCard.totalProfit}
                    timestamp={m.saleCard.timestamp}
                    mode={m.saleCard.mode || 'pending'}
                    onConfirm={
                      pendingAction && pendingMessageId === m.id && pendingAction.action === 'record_sale' && !isExecutingAction
                        ? executePendingAction
                        : undefined
                    }
                    onCancel={
                      pendingAction && pendingMessageId === m.id && pendingAction.action === 'record_sale' && !isExecutingAction
                        ? cancelPendingAction
                        : undefined
                    }
                    isExecuting={isExecutingAction}
                  />
                </div>
              )}
              {/* Product Confirmation */}
              {m.role === 'bot' && m.productCard && (
                <div style={{
                  marginTop: '12px',
                  background: pendingAction?.action === 'add_product' ? 'rgba(245,158,11,0.1)' : 'var(--primary-light, rgba(99,102,241,0.1))',
                  border: `1px solid ${pendingAction?.action === 'add_product' ? 'var(--amber, #F59E0B)' : 'var(--primary, #6366F1)'}`,
                  borderRadius: '8px',
                  padding: '16px',
                }}>
                  <h4 style={{ margin: '0 0 8px 0', color: pendingAction?.action === 'add_product' ? 'var(--amber, #F59E0B)' : 'var(--primary, #6366F1)', fontSize: '0.95rem' }}>
                    {pendingAction?.action === 'add_product' ? '📦 Confirm Add Product' : '✅ Product Added'}
                  </h4>
                  <p style={{ margin: '4px 0', fontWeight: 600 }}>{m.productCard.name}</p>
                  {m.productCard.imageUrl && (
                    <img
                      src={m.productCard.imageUrl}
                      alt={m.productCard.name}
                      style={{ width: '64px', height: '64px', objectFit: 'cover', borderRadius: '8px', marginTop: '4px', display: 'block' }}
                      onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }}
                    />
                  )}
                  <p style={{ margin: '4px 0', fontSize: '0.85rem', color: 'var(--text-2, #666)' }}>
                    Stock: {m.productCard.stock} units<br/>
                    Selling: ₦{m.productCard.price.toLocaleString()}<br/>
                    Cost: ₦{m.productCard.cost.toLocaleString()}
                    {m.productCard.sku && <><br/>SKU: {m.productCard.sku}</>}
                  </p>
                  {pendingAction && pendingMessageId === m.id && pendingAction.action === 'add_product' && !isExecutingAction && (
                    <div style={{ display: 'flex', gap: '8px', marginTop: '12px' }}>
                      <button onClick={executePendingAction} style={{ flex: 1, padding: '10px', background: '#16a34a', color: 'white', border: 'none', borderRadius: '8px', fontWeight: 600, cursor: 'pointer' }}>
                        ✓ Confirm
                      </button>
                      <button onClick={cancelPendingAction} style={{ flex: 1, padding: '10px', background: 'var(--bg-2, #f1f5f9)', color: 'var(--text-1, #334155)', border: '1px solid var(--border, #e2e8f0)', borderRadius: '8px', fontWeight: 600, cursor: 'pointer' }}>
                        Cancel
                      </button>
                    </div>
                  )}
                </div>
              )}
              {/* Expense Confirmation */}
              {m.role === 'bot' && m.expenseCard && (
                <div style={{
                  marginTop: '12px',
                  background: pendingAction?.action === 'add_expense' ? 'rgba(245,158,11,0.1)' : 'rgba(245,158,11,0.1)',
                  border: `1px solid ${pendingAction?.action === 'add_expense' ? 'var(--amber, #F59E0B)' : 'var(--amber, #F59E0B)'}`,
                  borderRadius: '8px',
                  padding: '16px',
                }}>
                  <h4 style={{ margin: '0 0 8px 0', color: 'var(--amber, #F59E0B)', fontSize: '0.95rem' }}>
                    {pendingAction?.action === 'add_expense' ? '💰 Confirm Expense' : '✅ Expense Recorded'}
                  </h4>
                  <p style={{ margin: '4px 0', fontWeight: 600 }}>{m.expenseCard.category}</p>
                  <p style={{ margin: '4px 0', fontSize: '0.85rem', color: 'var(--text-2, #666)' }}>
                    Amount: ₦{m.expenseCard.amount.toLocaleString()}<br/>
                    Date: {m.expenseCard.date}
                  </p>
                  {pendingAction && pendingMessageId === m.id && pendingAction.action === 'add_expense' && !isExecutingAction && (
                    <div style={{ display: 'flex', gap: '8px', marginTop: '12px' }}>
                      <button onClick={executePendingAction} style={{ flex: 1, padding: '10px', background: '#16a34a', color: 'white', border: 'none', borderRadius: '8px', fontWeight: 600, cursor: 'pointer' }}>
                        ✓ Confirm
                      </button>
                      <button onClick={cancelPendingAction} style={{ flex: 1, padding: '10px', background: 'var(--bg-2, #f1f5f9)', color: 'var(--text-1, #334155)', border: '1px solid var(--border, #e2e8f0)', borderRadius: '8px', fontWeight: 600, cursor: 'pointer' }}>
                        Cancel
                      </button>
                    </div>
                  )}
                </div>
              )}
              {m.role === 'bot' && m.metrics && m.metrics.length > 0 && (
                <div className={styles.metrics}>
                  {m.metrics.map((metric, idx) => (
                    <div key={idx} className={styles.metric}>
                      <span className={styles.metricLabel}>{metric.label}</span>
                      <span className={styles.metricValue}>{metric.value}</span>
                      {metric.trend && (
                        <span className={`${styles.metricTrend} ${metric.trend.startsWith('+') ? styles.trendUp : styles.trendDown}`}>
                          {metric.trend}
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              )}
              {m.role === 'bot' && shouldShowActionChips(m) && m.quickActions && m.quickActions.length > 0 && (
                <div className={styles.quickActions}>
                  {m.quickActions.map((action, idx) => (
                    <button
                      key={idx}
                      className={styles.quickAction}
                      onClick={() => send(action.action)}
                    >
                      {action.label}
                    </button>
                  ))}
                </div>
              )}
              {m.role === 'bot' && shouldShowActionChips(m) && m.followUpSuggestions && m.followUpSuggestions.length > 0 && (
                <div className={styles.followUpSuggestions}>
                  <span className={styles.followUpLabel}>{tx('Explore:')}</span>
                  {m.followUpSuggestions.map((suggestion, idx) => (
                    <button
                      key={idx}
                      className={styles.followUpSuggestion}
                      onClick={() => send(suggestion)}
                    >
                      {suggestion}
                    </button>
                  ))}
                </div>
              )}
              {m.role === 'bot' && m.expandableSections && m.expandableSections.length > 0 && (
                <div className={styles.expandableSections}>
                  {m.expandableSections.map((section, idx) => {
                    const isExpanded = expandedSections.has(section.id);
                    return (
                      <div key={idx} className={styles.expandableSection}>
                        <button
                          className={styles.expandableHeader}
                          onClick={() => {
                            setExpandedSections(prev => {
                              const newSet = new Set(prev);
                              if (newSet.has(section.id)) {
                                newSet.delete(section.id);
                              } else {
                                newSet.add(section.id);
                              }
                              return newSet;
                            });
                          }}
                        >
                          <span className={styles.expandableTitle}>{section.title}</span>
                          <span className={`${styles.expandableIcon} ${isExpanded ? styles.expanded : ''}`}>
                            ▼
                          </span>
                        </button>
                        {isExpanded && (
                          <div className={styles.expandableContent}>
                            {formatContent(section.content)}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        ))}

        {isTyping && (
          <div className={`${styles.message} ${styles.bot}`}>
            <MoLoadingRow phase="thinking" text={moStatusText} size={40} />
          </div>
        )}
        <div ref={messagesEndRef} />
      </div>


      {/* Input */}
      <div className={styles.inputArea}>
        {(hasAttachments || isPreparingAttachment) && (
          <div className={styles.attachTray} aria-label={tx('Attachments')}>
            {pendingAttachments.map((a) =>
              a.kind === 'image' ? (
                <div key={a.id} className={styles.attachThumb}>
                  <img src={a.previewUrl} alt={a.name} />
                  <button
                    type="button"
                    className={styles.attachRemove}
                    onClick={() => removeAttachment(a.id)}
                    aria-label={tx('Remove attachment')}
                  >
                    <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" strokeWidth={2.6} strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg>
                  </button>
                </div>
              ) : (
                <div key={a.id} className={styles.attachFile} data-kind={a.kind}>
                  <span className={styles.attachFileIcon}><AttachmentIcon kind={a.kind} /></span>
                  <span className={styles.attachFileText}>
                    <span className={styles.attachFileName}>{a.name}</span>
                    <span className={styles.attachFileMeta}>{tx(KIND_LABEL[a.kind])} · {formatBytes(a.size)}</span>
                  </span>
                  <button
                    type="button"
                    className={styles.attachRemove}
                    onClick={() => removeAttachment(a.id)}
                    aria-label={tx('Remove attachment')}
                  >
                    <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" strokeWidth={2.6} strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg>
                  </button>
                </div>
              )
            )}
            {isPreparingAttachment && (
              <div className={`${styles.attachFile} ${styles.attachLoading}`}>
                <span className={styles.attachSpinner} aria-hidden="true" />
                <span className={styles.attachFileMeta}>{tx('Preparing file…')}</span>
              </div>
            )}
          </div>
        )}
        {audioUrl && (
          <div className={styles.audioPreview}>
            <audio src={audioUrl} controls />
            <button
              className={styles.removeAudio}
              onClick={() => {
                setAudioBlob(null);
                setAudioUrl(null);
                setAudioBase64(null);
                setRecordingTime(0);
              }}
            >
              ✕
            </button>
          </div>
        )}
        <div className={styles.inputWrapper}>
          <div className={styles.attachAnchor} ref={attachMenuRef}>
            <button
              type="button"
              className={`${styles.attachBtn} ${showAttachmentMenu ? styles.attachBtnOpen : ''}`}
              onClick={() => setShowAttachmentMenu((v) => !v)}
              aria-label={tx('Add attachment')}
              aria-expanded={showAttachmentMenu}
              disabled={pendingAttachments.length >= MAX_ATTACHMENTS}
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" style={{ width: 20, height: 20 }}>
                <line x1="12" y1="5" x2="12" y2="19"/>
                <line x1="5" y1="12" x2="19" y2="12"/>
              </svg>
            </button>
            {showAttachmentMenu && (
              <div className={styles.attachSheet} role="menu">
                <button type="button" role="menuitem" className={styles.attachOption} onClick={() => cameraInputRef.current?.click()}>
                  <span className={styles.attachOptionIcon}>
                    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round"><path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><circle cx="12" cy="13" r="3.5"/></svg>
                  </span>
                  <span className={styles.attachOptionText}>
                    <span>{tx('Camera')}</span>
                    <small>{tx('Snap a receipt or product')}</small>
                  </span>
                </button>
                <button type="button" role="menuitem" className={styles.attachOption} onClick={() => fileInputRef.current?.click()}>
                  <span className={styles.attachOptionIcon}><AttachmentIcon kind="image" /></span>
                  <span className={styles.attachOptionText}>
                    <span>{tx('Photos')}</span>
                    <small>{tx('Pick from your gallery')}</small>
                  </span>
                </button>
                <button type="button" role="menuitem" className={styles.attachOption} onClick={() => docInputRef.current?.click()}>
                  <span className={styles.attachOptionIcon}><AttachmentIcon kind="pdf" /></span>
                  <span className={styles.attachOptionText}>
                    <span>{tx('Document')}</span>
                    <small>{tx('PDF, Word, Excel, CSV')}</small>
                  </span>
                </button>
              </div>
            )}
          </div>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            multiple
            hidden
            onChange={(e) => addFiles(e.target.files, e.target)}
          />
          <input
            ref={cameraInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            hidden
            onChange={(e) => addFiles(e.target.files, e.target)}
          />
          <input
            ref={docInputRef}
            type="file"
            accept={ATTACH_ACCEPT_DOCS}
            multiple
            hidden
            onChange={(e) => addFiles(e.target.files, e.target)}
          />
          <button
            className={`${styles.micBtn} ${isRecording ? styles.recording : ''}`}
            onClick={isRecording ? stopRecording : startRecording}
            disabled={isTranscribing || isSending}
            title={isRecording ? tx("Stop recording") : tx("Record voice")}
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} style={{ width: 20, height: 20 }}>
              <path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"/>
              <path d="M19 10v2a7 7 0 0 1-14 0v-2"/>
              <line x1="12" y1="19" x2="12" y2="23"/>
              <line x1="8" y1="23" x2="16" y2="23"/>
            </svg>
          </button>
          {isRecording && (
            <span className={styles.recordingTime}>{formatRecordingTime(recordingTime)}</span>
          )}
          <textarea
            ref={textareaRef}
            className={styles.input}
            placeholder={isRecording ? tx("Recording...") : isTranscribing ? tx("Transcribing…") : tx("Ask MO...")}
            value={input}
            onChange={e => {
              setInput(e.target.value);
              if (textareaRef.current) autoResize(textareaRef.current);
            }}
            onKeyDown={handleKey}
            rows={1}
            disabled={isRecording || isTranscribing}
            inputMode="text"
          />
          {isRecording && (
            <button
              className={styles.cancelRecordingBtn}
              onClick={cancelRecording}
              title={tx('Cancel recording')}
            >
              ✕
            </button>
          )}
          <button
            className={`${styles.sendBtn} ${isTyping ? styles.working : ''}`}
            onClick={() => send()}
            aria-label={isTyping ? tx('MO is working') : tx('Send message')}
            disabled={isSending || isTranscribing || isPreparingAttachment || (!input.trim() && !hasAttachments && !audioBlob)}
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
              <line x1="22" y1="2" x2="11" y2="13"/>
              <polygon points="22 2 15 22 11 13 2 9 22 2"/>
            </svg>
          </button>
        </div>
      </div>

      {showLiveTalk && (
        <LiveTalkMO
          lang={lang}
          tx={tx}
          businessId={user.businessId || undefined}
          theme={theme}
          onSend={(text) => send(text, { voice: true })}
          onClose={() => setShowLiveTalk(false)}
        />
      )}

      {/* Conversation history sheet */}
      {showHistory && (
        <>
          <div className={styles.historyBackdrop} onClick={() => setShowHistory(false)} />
          <div className={styles.historyPanel} role="dialog" aria-modal="true" aria-label={tx('Conversation history')}>
            <div className={styles.historyHeader}>
              <h3 className={styles.historyTitle}>
                {tx('Chats')}
                {conversations.length > 0 && <span className={styles.historyCount}>{conversations.length}</span>}
              </h3>
              <button
                type="button"
                className={styles.closeHistoryBtn}
                onClick={() => setShowHistory(false)}
                aria-label={tx('Close history')}
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" width={18} height={18}>
                  <path d="M18 6 6 18M6 6l12 12" />
                </svg>
              </button>
            </div>

            <div className={styles.historyTools}>
              <button
                type="button"
                className={styles.historyNewChatBtn}
                onClick={() => {
                  handleNewChat();
                  setShowHistory(false);
                }}
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" width={16} height={16}>
                  <path d="M12 5v14M5 12h14" />
                </svg>
                {tx('New chat')}
              </button>
              {conversations.length > 0 && (
                <label className={styles.historySearch}>
                  <svg className={styles.historySearchIcon} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" width={16} height={16} aria-hidden="true">
                    <circle cx="11" cy="11" r="7" />
                    <path d="m20 20-3.5-3.5" />
                  </svg>
                  <input
                    className={styles.historySearchInput}
                    type="search"
                    enterKeyHint="search"
                    placeholder={tx('Search conversations...')}
                    aria-label={tx('Search conversations...')}
                    value={historySearchQuery}
                    onChange={(e) => setHistorySearchQuery(e.target.value)}
                  />
                  {historySearchQuery && (
                    <button
                      type="button"
                      className={styles.historySearchClear}
                      onClick={() => setHistorySearchQuery('')}
                      aria-label={tx('Clear search')}
                    >
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" width={12} height={12}>
                        <path d="M18 6 6 18M6 6l12 12" />
                      </svg>
                    </button>
                  )}
                </label>
              )}
            </div>

            <div className={styles.historyList}>
              {!conversationsLoaded && conversations.length === 0 ? (
                <div className={styles.chatSkeleton} aria-hidden="true">
                  {[72, 54, 64, 46].map((w, i) => (
                    <div key={i} className={styles.skelRow}><span style={{ width: `${w}%` }} /></div>
                  ))}
                </div>
              ) : filteredConversations.length === 0 ? (
                <div className={styles.historyEmpty}>
                  <div className={styles.historyEmptyIcon} aria-hidden="true">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" width={22} height={22}>
                      {conversations.length === 0
                        ? <path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12Z" />
                        : <><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></>}
                    </svg>
                  </div>
                  <p className={styles.historyEmptyTitle}>
                    {conversations.length === 0 ? tx('No conversations yet') : tx('No matches for your search')}
                  </p>
                  {conversations.length === 0 && (
                    <p className={styles.historyEmptyText}>{tx('Your chats with MO will show up here')}</p>
                  )}
                </div>
              ) : (
                historyGroups.map((group) => (
                  <section key={group.key} className={styles.historyGroup}>
                    <h4 className={styles.historyGroupLabel}>{group.label}</h4>
                    {group.items.map((conv) => {
                      const active = conv.id === currentConversationId;
                      const confirming = pendingDeleteId === conv.id;
                      return (
                        <div
                          key={conv.id}
                          className={`${styles.historyItem}${active ? ` ${styles.historyItemActive}` : ''}${deletingId === conv.id ? ` ${styles.historyItemDeleting}` : ''}`}
                          onClick={() => handleLoadConversation(conv.id)}
                          role="button"
                          tabIndex={0}
                          aria-current={active ? 'true' : undefined}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              handleLoadConversation(conv.id);
                            }
                          }}
                        >
                          <div className={styles.historyItemBody}>
                            <span className={styles.historyItemTitle}>
                              {conv.title || tx('Untitled conversation')}
                            </span>
                            <span className={styles.historyItemMeta}>
                              {active && <span className={styles.historyItemCurrent}>{tx('Current')}</span>}
                              {formatHistoryDate(conv.updatedAt || conv.createdAt)}
                            </span>
                          </div>
                          <button
                            type="button"
                            className={`${styles.historyItemAction}${confirming ? ` ${styles.historyItemActionConfirm}` : ''}`}
                            title={tx('Delete conversation')}
                            aria-label={confirming ? tx('Tap again to delete') : tx('Delete conversation')}
                            disabled={deletingId === conv.id}
                            onClick={(e) => {
                              e.stopPropagation();
                              handleDeleteConversation(conv.id);
                            }}
                          >
                            {confirming ? (
                              <span>{tx('Delete?')}</span>
                            ) : (
                              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" width={15} height={15}>
                                <path d="M3 6h18" />
                                <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
                                <path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />
                              </svg>
                            )}
                          </button>
                        </div>
                      );
                    })}
                  </section>
                ))
              )}
            </div>
          </div>
        </>
      )}

    
      {showSaleReceipt && saleReceiptData && (
        <ReceiptGenerator
          receiptData={saleReceiptData}
          onClose={() => {
            setShowSaleReceipt(false);
            setSaleReceiptData(null);
          }}
          receiptType={saleReceiptType}
        />
      )}
</div>
  );
}
