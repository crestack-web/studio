'use client';

import React, { useState, useEffect, useRef } from 'react';
import { initializeFirebase } from '@/firebase';
import { getSupabase } from '@/lib/supabase';
import { doc, getDoc, collection, addDoc, serverTimestamp, updateDoc, arrayUnion } from 'firebase/firestore';
import { usePublicLang } from '@/lib/i18n/PublicLang';

interface SupportMessage {
  id: string;
  sender: 'user' | 'support';
  text: string;
  createdAt: string;
}

interface SupportSectionProps {
  onNavigate?: (page: string) => void;
  externalChatOpen?: boolean;
  onExternalChatOpenChange?: (open: boolean) => void;
}

export const SupportSection: React.FC<SupportSectionProps> = ({ onNavigate, externalChatOpen, onExternalChatOpenChange }) => {
  const { t } = usePublicLang();
  const [internalChatOpen, setInternalChatOpen] = useState(false);
  
  // Use external state if provided (for floating button), otherwise use internal state
  const isChatOpen = externalChatOpen !== undefined ? externalChatOpen : internalChatOpen;
  const setIsChatOpen = onExternalChatOpenChange || setInternalChatOpen;
  const [messages, setMessages] = useState<SupportMessage[]>([]);
  const [input, setInput] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [userEmail, setUserEmail] = useState('visitor');
  const [userId, setUserId] = useState<string | null>(null);
  const [businessId, setBusinessId] = useState<string | null>(null);
  const [businessName, setBusinessName] = useState<string | null>(null);
  const [isBotMode, setIsBotMode] = useState(true);
  const [currentConversationId, setCurrentConversationId] = useState<string | null>(null);
  const [isMobile, setIsMobile] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const checkMobile = () => {
      setIsMobile(window.matchMedia('(max-width: 768px)').matches);
    };
    checkMobile();
    window.addEventListener('resize', checkMobile);
    return () => window.removeEventListener('resize', checkMobile);
  }, []);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  useEffect(() => {
    const supabase = getSupabase();
    const { data: { subscription } } = supabase.auth.onAuthStateChange(async (_event, session) => {
      const user = session?.user;
      if (user) {
        setUserEmail(user.email || 'user');
        setUserId(user.id);
        
        // Fetch user's business data
        try {
          const { firestore } = initializeFirebase();
          if (firestore) {
            const firestoreUid = user.user_metadata?.firebase_uid || user.id;
            const userDoc = await getDoc(doc(firestore, 'users', firestoreUid));
            if (userDoc.exists()) {
              const data = userDoc.data();
              setBusinessId(data.businessId || firestoreUid);
              setBusinessName(data.businessName || null);
            } else {
              setBusinessId(user.user_metadata?.businessId || firestoreUid);
            }
          }
        } catch (error) {
          console.error('Error fetching user business data:', error);
        }
      }
    });

    return () => {
      subscription.unsubscribe();
    };
  }, []);

  const saveMessageToFirestore = async (text: string, sender: 'user' | 'support', parentMessageId?: string) => {
    try {
      const { firestore } = initializeFirebase();
      if (!firestore) return;

      if (sender === 'user') {
        const docRef = await addDoc(collection(firestore, 'supportMessages'), {
          userId: userId || userEmail,
          userEmail,
          businessId: businessId || null,
          businessName: businessName || null,
          message: text,
          status: 'unread',
          category: 'general',
          createdAt: serverTimestamp(),
          replies: [],
        });
        setCurrentConversationId(docRef.id);
      } else if (parentMessageId && currentConversationId) {
        const docRef = doc(firestore, 'supportMessages', parentMessageId);
        const docSnap = await getDoc(docRef);
        
        if (docSnap.exists()) {
          const data = docSnap.data();
          const replies = data.replies || [];
          replies.push({
            message: text,
            sender: 'admin',
            createdAt: new Date().toISOString(),
          });
          
          await updateDoc(docRef, {
            replies,
            status: 'open',
          });
        }
      }
    } catch (error) {
      console.error('Error saving message to Firestore:', error);
    }
  };

  const getBotResponse = async (text: string, conversationHistory: any[] = []): Promise<string> => {
    if (!isBotMode) {
      return t("I've requested a human agent. They'll be with you shortly. In the meantime, I can still help with general questions about Busmo.");
    }

    try {
      const res = await fetch('/api/support', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: text,
          userEmail,
          userId,
          businessId,
          businessName,
          conversationHistory,
          requestHumanAgent: false,
        }),
      });

      if (!res.ok) throw new Error('Failed to get MO AI response');

      const data = await res.json();
      return data.reply || t("I'm here to help! Could you tell me more about what you need?");
    } catch (error) {
      console.error('Error getting MO AI response:', error);
      return t("I'm here to help! Could you tell me more about what you need?");
    }
  };

  const handleRequestHumanAgent = async () => {
    setIsBotMode(false);
    
    // Save the human agent request to Firestore and notify admin
    try {
      const { firestore } = initializeFirebase();
      if (firestore && currentConversationId) {
        await updateDoc(doc(firestore, 'supportMessages', currentConversationId), {
          status: 'needs_human',
          'replies': arrayUnion({
            message: "User has requested to speak with a human agent. Please respond to this conversation.",
            sender: 'system',
            createdAt: new Date().toISOString(),
            type: 'human_agent_request',
          }),
        });
      }
    } catch (error) {
      console.error('Error requesting human agent:', error);
    }

    const escalationMsg: SupportMessage = {
      id: `escalation-${Date.now()}`,
      sender: 'support',
      text: t("I've connected you with our support team. A human agent will be with you shortly. In the meantime, I can still help with general questions about Busmo if you need immediate assistance."),
      createdAt: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, escalationMsg]);
  };

  const sendMessage = async () => {
    const text = input.trim();
    if (!text) return;

    const userMsg: SupportMessage = {
      id: Date.now().toString(),
      sender: 'user',
      text,
      createdAt: new Date().toISOString(),
    };

    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setIsSending(true);

    // Build conversation history for context
    const conversationHistory = messages.map((msg) => ({
      role: msg.sender === 'user' ? 'user' : 'assistant',
      content: msg.text,
    }));

    // Save user message to Firestore
    await saveMessageToFirestore(text, 'user');

    let replyText: string;

    if (isBotMode) {
      // Use MO AI for intelligent responses
      replyText = await getBotResponse(text, conversationHistory);
      
      const botMsg: SupportMessage = {
        id: `mo-${Date.now()}`,
        sender: 'support',
        text: replyText,
        createdAt: new Date().toISOString(),
      };
      
      // Save MO AI response to Firestore
      if (currentConversationId) {
        await saveMessageToFirestore(replyText, 'support', currentConversationId);
      }
      
      setMessages((prev) => [...prev, botMsg]);
      setIsSending(false);
    } else {
      // Human agent mode - fallback support
      try {
          // Fallback to old behavior
          const res = await fetch('/api/support', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              message: text,
              userEmail,
              category: 'general',
              userId,
              businessId,
              businessName,
              conversationHistory,
              requestHumanAgent: true,
            }),
          });

          if (!res.ok) throw new Error('Failed to send message');

          const data = await res.json();

          const supportMsg: SupportMessage = {
            id: data.id || `support-${Date.now()}`,
            sender: 'support',
            text: data.reply || t("Thanks for reaching out! Our support team has been notified and will get back to you shortly."),
            createdAt: new Date().toISOString(),
          };

          setMessages((prev) => [...prev, supportMsg]);
      } catch (err) {
        const fallback: SupportMessage = {
          id: `support-${Date.now()}`,
          sender: 'support',
          text: t("Thanks for reaching out! Our support team has been notified and will get back to you shortly."),
          createdAt: new Date().toString(),
        };
        setMessages((prev) => [...prev, fallback]);
      } finally {
        setIsSending(false);
      }
    }
  };

  const openChat = () => {
    if (isMobile) {
      // On mobile, navigate to dedicated help page
      window.location.href = '/welcome/help';
    } else {
      setIsChatOpen(true);
    }
  };

  return (
    <section className="support-section">
      <div className="max-w">
        <div className="section-head center">
          <div className="section-label">{t('Help Center')}</div>
          <h2 className="section-title">{t('How Can We Help?')}</h2>
          <p className="section-sub">{t('Our team is here to help you succeed with Busmo.')}</p>
        </div>
        <div className="support-grid">
          <div className="support-card">
            <div className="support-icon">💬</div>
            <h3 className="support-title">{t('Live Chat')}</h3>
            <p className="support-desc">{t('Chat with our support team in real-time.')}</p>
          </div>
          <div className="support-card">
            <div className="support-icon">📧</div>
            <h3 className="support-title">{t('Email Support')}</h3>
            <p className="support-desc">{t("Send us an email and we'll respond within 24 hours.")}</p>
          </div>
          <div className="support-card">
            <div className="support-icon">📚</div>
            <h3 className="support-title">{t('Help Center')}</h3>
            <p className="support-desc">{t('Browse our documentation and tutorials.')}</p>
          </div>
        </div>

        <div style={{ textAlign: 'center', marginTop: '32px' }}>
          <button
            data-support-chat-trigger
            className="btn-primary"
            onClick={openChat}
            style={{ padding: '12px 32px', fontSize: '1rem' }}
          >
            💬 {t('Chat with Support')}
          </button>
        </div>

        {isChatOpen && (
          <div className="chat-widget-overlay" onClick={() => setIsChatOpen(false)}>
            <div className="chat-widget" onClick={(e) => e.stopPropagation()}>
              <div className="chat-header">
                <div className="chat-header-info">
                  <div className="chat-avatar">{isBotMode ? '🤖' : '👤'}</div>
                  <div>
                    <p className="chat-title">{isBotMode ? t('MO AI Assistant') : t('Human Support Agent')}</p>
                    <p className="chat-status">{isBotMode ? t('Online • AI-Powered') : t('Online • Agent')}</p>
                  </div>
                </div>
                {isBotMode && (
                  <button
                    onClick={handleRequestHumanAgent}
                    style={{
                      padding: '6px 12px',
                      background: 'transparent',
                      border: '1px solid #6B3FE7',
                      color: '#6B3FE7',
                      borderRadius: '6px',
                      fontSize: '0.75rem',
                      fontWeight: '600',
                      cursor: 'pointer',
                      transition: 'all 0.2s',
                    }}
                    title={t('Request human agent')}
                  >
                    👤 Human
                  </button>
                )}
                <button className="chat-close" onClick={() => setIsChatOpen(false)} aria-label={t('Close chat')} style={{ marginLeft: '8px' }}>
                  ✕
                </button>
              </div>

              <div className="chat-messages">
                {messages.length === 0 && (
                  <div style={{ textAlign: 'center', padding: '20px', color: '#8888A0' }}>
                    <p style={{ fontSize: '0.875rem', marginBottom: '8px' }}>👋 Hi there!</p>
                    <p style={{ fontSize: '0.8rem' }}>{t("I'm here to help. Ask me anything about Busmo.")}</p>
                  </div>
                )}
                {messages.map((msg) => (
                  <div
                    key={msg.id}
                    className={`chat-message ${msg.sender === 'user' ? 'user' : 'support'}`}
                  >
                    <div className="chat-bubble">{msg.text}</div>
                  </div>
                ))}
                {isSending && (
                  <div className="chat-message support">
                    <div className="chat-bubble" style={{ opacity: 0.7 }}>
                      {isBotMode ? t('Typing...') : t('Agent is typing...')}
                    </div>
                  </div>
                )}
                <div ref={messagesEndRef} />
              </div>

              {isBotMode && (
                <div style={{ padding: '8px 16px', borderTop: '1px solid #E8E8F0', background: '#FAFAFC' }}>
                  <button
                    onClick={() => setIsBotMode(false)}
                    style={{
                      width: '100%',
                      padding: '8px',
                      background: 'transparent',
                      border: '1px solid #6B3FE7',
                      color: '#6B3FE7',
                      borderRadius: '8px',
                      fontSize: '0.8rem',
                      fontWeight: '600',
                      cursor: 'pointer',
                      transition: 'all 0.2s',
                    }}
                  >
                    👤 {t('Talk to a Human Agent')}
                  </button>
                </div>
              )}

              <form
                className="chat-input-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  sendMessage();
                }}
              >
                <input
                  className="chat-input"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder={isBotMode ? t("Type your message...") : t("Message agent...")}
                  disabled={isSending}
                />
                <button type="submit" className="chat-send" disabled={isSending || !input.trim()}>
                  ➤
                </button>
              </form>
            </div>
          </div>
        )}
      </div>
    </section>
  );
};
